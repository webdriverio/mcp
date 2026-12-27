import type { AgentSession } from '@wdio/session/agent';
import { withTimeout } from '../utils/with-timeout';

export const SETTLE_POLL_MS = 150;
export const SETTLE_MAX_MS = 1500;
export const SCREEN_MAX_LINES = 60;
export const FIRST_SCREEN_MAX_LINES = 120;
export const SCREEN_READ_TIMEOUT_MS = 8000;
const NAMED_REFS_MAX = 3;

export class ScreenSuperseded extends Error {}

const lastScreens = new WeakMap<AgentSession, string[]>();
// kept apart from lastScreens: a snapshot forgets the baseline, but its refs still name elements
const namedLines = new WeakMap<AgentSession, string[]>();
const reads = new WeakMap<AgentSession, number>();

const pause = () => new Promise((resolve) => setTimeout(resolve, SETTLE_POLL_MS));

async function settle(browser: WebdriverIO.Browser): Promise<void> {
  const deadline = Date.now() + SETTLE_MAX_MS;
  let previous: string | undefined;
  try {
    while (Date.now() < deadline) {
      const source = await browser.getPageSource();
      if (source === previous) return;
      previous = source;
      await pause();
    }
  } catch {
    // the snapshot that follows reports a session that stopped answering
  }
}

const countLines = (lines: string[]) => lines.reduce((counts, line) => counts.set(line, (counts.get(line) ?? 0) + 1), new Map<string, number>());

// the lines of `lines` that `others` does not account for, duplicates counted
function unmatched(lines: string[], others: string[]): string[] {
  const spare = countLines(others);
  return lines.filter((line) => {
    const count = spare.get(line) ?? 0;
    spare.set(line, Math.max(0, count - 1));
    return count === 0;
  });
}

const indentOf = (line: string) => line.match(/^ */)?.[0].length ?? 0;

const CONTAINER_LINE = /^- (group|view|list|scrollview|document)$/;
const SNAPSHOT_INDENT = 2;

// children of a dropped container move up with it, so they do not read as nested under its previous sibling
function withoutWrappers(lines: string[]): string[] {
  const wrappers: number[] = [];
  return lines.flatMap((line) => {
    const indent = indentOf(line);
    if (line.trim()) while (wrappers.length && indent <= wrappers[wrappers.length - 1]) wrappers.pop();
    if (CONTAINER_LINE.test(line.trim())) {
      wrappers.push(indent);
      return [];
    }
    return [' '.repeat(Math.max(0, indent - SNAPSHOT_INDENT * wrappers.length)) + line.trimStart()];
  });
}

function formatScreen(lines: string[]): string[] {
  const indents = lines.filter((line) => line.trim()).map(indentOf);
  const shared = indents.length ? Math.min(...indents) : 0;
  return lines.map((line) => ' '.repeat(Math.floor(Math.max(0, indentOf(line) - shared) / SNAPSHOT_INDENT)) + line.trimStart());
}

function capped(lines: string[], max: number): string[] {
  const shown = lines.slice(0, max);
  const more = lines.length - shown.length;
  return more ? [...shown, `… ${more} more lines, call snapshot for the full tree`] : shown;
}

/**
 * Waits for the app screen to settle, then reports it: the whole screen (capped) when there is no earlier
 * observation of this session, otherwise the lines added and removed since then, or the whole screen when
 * those are at least as many as its lines.
 */
export function observeScreen(agent: AgentSession, action: string): Promise<string> {
  const read = (reads.get(agent) ?? 0) + 1;
  reads.set(agent, read);
  return withTimeout(readScreen(agent, action, read), SCREEN_READ_TIMEOUT_MS, () => {
    if (reads.get(agent) === read) forgetScreen(agent);
    return new Error('timed out');
  });
}

// a read that timed out, or was overtaken by forgetScreen or a newer read, must not become the baseline
export function forgetScreen(agent: AgentSession, text?: string): void {
  lastScreens.delete(agent);
  if (text === undefined) namedLines.delete(agent);
  else namedLines.set(agent, text.split('\n'));
  reads.set(agent, (reads.get(agent) ?? 0) + 1);
}

/** Ref lines of the last screen whose quoted name equals `name`, ignoring case. */
export function refsNamed(agent: AgentSession, name: string): string[] {
  const wanted = name.toLowerCase();
  return (namedLines.get(agent) ?? [])
    .flatMap((line) => {
      const match = line.match(/^\s*- (\S+) ("(?:[^"\\]|\\.)*") \[ref=(e\d+)\]/);
      // role, name and ref only: the rest of the line can hold typed values
      return match && (JSON.parse(match[2]) as string).toLowerCase() === wanted ? [`${match[1]} ${match[2]} [ref=${match[3]}]`] : [];
    })
    .slice(0, NAMED_REFS_MAX);
}

async function snapshotLines(agent: AgentSession): Promise<string[]> {
  const { text } = await agent.snapshot({ interactive: false });
  return text.split('\n');
}

function changesBetween(before: string[], lines: string[]): { removed: string[]; added: string[] } {
  const trimmed = lines.map((line) => line.trimStart());
  const previous = before.map((line) => line.trimStart());
  return { removed: unmatched(previous, trimmed), added: unmatched(trimmed, previous) };
}

async function readScreen(agent: AgentSession, action: string, read: number): Promise<string> {
  const started = Date.now();
  await settle(agent.browser);
  if (reads.get(agent) !== read) throw new ScreenSuperseded();
  let lines = await snapshotLines(agent);
  const before = lastScreens.get(agent);
  const screenMax = namedLines.has(agent) ? SCREEN_MAX_LINES : FIRST_SCREEN_MAX_LINES;
  let { removed, added } = changesBetween(before ?? [], lines);
  while (before && !removed.length && !added.length && Date.now() - started < SETTLE_MAX_MS) {
    await pause();
    if (reads.get(agent) !== read) throw new ScreenSuperseded();
    lines = await snapshotLines(agent);
    ({ removed, added } = changesBetween(before, lines));
  }
  if (reads.get(agent) === read) {
    lastScreens.set(agent, lines);
    namedLines.set(agent, lines);
  }
  if (!before) return ['Screen:', ...capped(formatScreen(withoutWrappers(lines)), screenMax)].join('\n');
  if (!removed.length && !added.length) return `Screen unchanged after ${action}.`;
  if (removed.length + added.length >= lines.length) return [`Screen after ${action}:`, ...capped(formatScreen(withoutWrappers(lines)), SCREEN_MAX_LINES)].join('\n');
  const changed = [...removed.map((line) => `- ${line}`), ...added.map((line) => `+ ${line}`)];
  return [`Changes after ${action}:`, ...capped(changed, SCREEN_MAX_LINES)].join('\n');
}
