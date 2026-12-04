import type React from 'react';
import {
  createContext,
  startTransition,
  useCallback,
  useMemo,
  useState,
} from 'react';

export interface PrefetchCrossZoneLinksContext {
  prefetchHref: (href: string) => void;
}

export const PrefetchCrossZoneLinksContext =
  createContext<PrefetchCrossZoneLinksContext>({
    prefetchHref: () => {},
  });

function isSafariOrFirefox(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    (navigator.userAgent.includes('Firefox') ||
      (navigator.userAgent.includes('Safari') &&
        !navigator.userAgent.includes('Chrome')))
  );
}

export function PrefetchCrossZoneLinksProvider({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element | null {
  const [seenHrefs, setSeenHrefs] = useState(new Set<string>());

  // This useCallback must not have any dependencies because if it changes
  // its value, every component that uses this context will rerender.
  const prefetchHref = useCallback((href: string): void => {
    // Only Safari and Firefox need `<link rel="preload">` elements, other
    // browsers prefetch cross-zone links with speculation rules.
    if (!isSafariOrFirefox()) return;

    // It's not critical that we render the new preload `<link>` elements
    // immediately. We want to batch together `prefetchHref` calls that
    // occur in one synchronous pass and only render once after they've all
    // called this callback.
    startTransition(() => {
      setSeenHrefs((prevHrefs) => {
        if (prevHrefs.has(href)) return prevHrefs;
        return new Set(prevHrefs).add(href);
      });
    });
  }, []);

  const value = useMemo(() => ({ prefetchHref }), [prefetchHref]);

  // The rendered tree must not depend on the browser: the server can't detect
  // it, and a different tree on the client changes the `useId` values of
  // descendants, which causes hydration errors.
  return (
    <PrefetchCrossZoneLinksContext.Provider value={value}>
      {children}
      {[...seenHrefs].map((href) => (
        <link as="fetch" href={href} key={href} rel="preload" />
      ))}
    </PrefetchCrossZoneLinksContext.Provider>
  );
}
