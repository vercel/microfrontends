import { act, useContext, useEffect, useId } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import {
  PrefetchCrossZoneLinksContext,
  PrefetchCrossZoneLinksProvider,
} from './prefetch-cross-zone-links-context';

// The browser build of `react-dom/server` requires `MessageChannel`, which
// jsdom doesn't provide, so use the Node.js build that has the same API.
const { renderToString } =
  require('react-dom/server.node') as typeof import('react-dom/server');

// Required to use `act` from React directly.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15';
const FIREFOX_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0';

const originalUserAgent = window.navigator.userAgent;

function setUserAgent(userAgent: string): void {
  Object.defineProperty(window.navigator, 'userAgent', {
    value: userAgent,
    configurable: true,
  });
}

function UseIdDemo(): JSX.Element {
  const id = useId();
  return (
    <div>
      <label htmlFor={id}>Input</label>
      <input id={id} />
    </div>
  );
}

function Prefetcher({ href }: { href: string }): null {
  const { prefetchHref } = useContext(PrefetchCrossZoneLinksContext);
  useEffect(() => {
    prefetchHref(href);
  }, [href, prefetchHref]);
  return null;
}

describe('PrefetchCrossZoneLinksProvider', () => {
  let root: Root | undefined;
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    root = undefined;
    setUserAgent(originalUserAgent);
    document.head.innerHTML = '';
    document.body.innerHTML = '';
  });

  it.each([
    { browser: 'Safari', userAgent: SAFARI_UA },
    { browser: 'Firefox', userAgent: FIREFOX_UA },
    { browser: 'Chrome', userAgent: CHROME_UA },
  ])('hydrates descendants that use useId without errors in $browser', async ({
    userAgent,
  }) => {
    const app = (
      <PrefetchCrossZoneLinksProvider>
        <UseIdDemo />
      </PrefetchCrossZoneLinksProvider>
    );

    // The server has no `navigator`, so it can't detect Safari or Firefox.
    setUserAgent(CHROME_UA);
    container.innerHTML = renderToString(app);

    setUserAgent(userAgent);
    const onRecoverableError = jest.fn();
    const consoleError = jest
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    try {
      await act(async () => {
        root = hydrateRoot(container, app, { onRecoverableError });
      });
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it.each([
    { browser: 'Safari', userAgent: SAFARI_UA },
    { browser: 'Firefox', userAgent: FIREFOX_UA },
  ])('renders preload links for prefetched hrefs in $browser', async ({
    userAgent,
  }) => {
    setUserAgent(userAgent);
    await act(async () => {
      root = createRoot(container);
      root.render(
        <PrefetchCrossZoneLinksProvider>
          <Prefetcher href="/docs" />
        </PrefetchCrossZoneLinksProvider>,
      );
    });

    const links = document.querySelectorAll('link[rel="preload"]');
    expect(links).toHaveLength(1);
    expect(links[0]?.getAttribute('href')).toBe('/docs');
    expect(links[0]?.getAttribute('as')).toBe('fetch');
  });

  it('does not render preload links in Chrome', async () => {
    setUserAgent(CHROME_UA);
    await act(async () => {
      root = createRoot(container);
      root.render(
        <PrefetchCrossZoneLinksProvider>
          <Prefetcher href="/docs" />
        </PrefetchCrossZoneLinksProvider>,
      );
    });

    expect(document.querySelector('link[rel="preload"]')).toBeNull();
  });
});
