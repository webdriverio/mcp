/** enough of a browser for the real @wdio/session engine to run `exec` code that does not touch the page */
export const stubBrowser = (): WebdriverIO.Browser => new Proxy({
  options: {}, capabilities: { browserName: 'chrome' }, sessionId: 'stub', isBidi: false, isMobile: false,
  getUrl: async () => 'about:blank', getTitle: async () => '', execute: async () => undefined, getWindowHandles: async () => ['main'],
} as Record<string, unknown>, {
  get: (target, key) => key in target ? target[key as string] : typeof key === 'string' && key !== 'then' ? async () => undefined : undefined,
}) as unknown as WebdriverIO.Browser;
