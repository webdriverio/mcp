import type { ResourceDefinition } from '../types/resource';
import { getBrowser } from '../session/state';
import { getSnapshot } from '@wdio/elements';
import { truncateSnapshot } from '../utils/snapshot-text';
import { isMobilecliSession } from '../session/agent';

const ELEMENTS_URI = 'wdio://session/current/elements';

export const elementsResource: ResourceDefinition = {
  name: 'session-current-elements',
  uri: ELEMENTS_URI,
  description: 'Accessibility tree of the current page or screen (viewport only, except with driver mobilecli) with an eN ref and a ready-to-use selector on each actionable line. Prefer this over screenshot — faster, and far fewer tokens. Only use screenshot for visual verification or debugging.',
  handler: async () => {
    try {
      const browser = getBrowser();
      const mobilecli = isMobilecliSession();
      const { text } = await getSnapshot(browser, { inViewportOnly: !mobilecli });
      const note = 'all elements (viewport filtering not supported with driver mobilecli)';
      return { contents: [{ uri: ELEMENTS_URI, mimeType: 'text/plain', text: truncateSnapshot(mobilecli ? `${note}\n${text}` : text) }] };
    } catch (e) {
      return {
        contents: [{
          uri: ELEMENTS_URI,
          mimeType: 'text/plain',
          text: `Error getting elements: ${e}`
        }]
      };
    }
  },
};
