---
'@vercel/microfrontends': patch
---

Rewrite `/<assetPrefix>/.well-known/flags/manifest.json` to `/.well-known/flags/manifest.json` in child applications, like `/.well-known/vercel/flags`. The Flags SDK serves the manifest of the flags of each application at the same path in `next dev`, so behind the local proxy, a child application needs its own path under its asset prefix.
