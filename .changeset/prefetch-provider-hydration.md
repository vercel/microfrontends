---
'@vercel/microfrontends': patch
---

Fix hydration errors in Safari and Firefox when a descendant of `PrefetchCrossZoneLinksProvider` uses `useId`. The provider now renders the same tree on the server and in every browser.
