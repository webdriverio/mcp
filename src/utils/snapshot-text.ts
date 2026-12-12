/** longest snapshot text a tool or resource returns; `find` or `scope` narrow larger pages */
export const SNAPSHOT_MAX_CHARS = 12000;

const SNAPSHOT_NEXT = 'snapshot find:"<text>" to locate it, then snapshot selectors:true scope:"<ref or css>" for its selector.';

const truncationNote = (kept: number, total: number, next: string) =>
  `\n… truncated: showing ${kept} of ${total} chars; the rest is NOT in this output and there is no paging, so do not call again. Next: ${next}`;

export function truncateSnapshot(text: string, next = SNAPSHOT_NEXT): string {
  if (text.length <= SNAPSHOT_MAX_CHARS) return text;
  // kept never exceeds the cap, so the note sized for the cap's digits always fits
  const reserve = truncationNote(SNAPSHOT_MAX_CHARS, text.length, next).length;
  const head = text.slice(0, SNAPSHOT_MAX_CHARS - reserve);
  const lineEnd = head.lastIndexOf('\n');
  const kept = head.slice(0, lineEnd === -1 ? head.length : lineEnd);
  return kept + truncationNote(kept.length, text.length, next);
}
