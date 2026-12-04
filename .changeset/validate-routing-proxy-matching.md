---
"@vercel/microfrontends": minor
---

`validateRouting` (from `@vercel/microfrontends/next/testing`) now decides which application a path goes to the way Vercel's proxy does in production, instead of with path-to-regexp. The two disagree in a few places, so a test could pass on a config that routes differently once deployed:

- Matching is case-sensitive: `/ship/AI` does not match `/ship/ai`.
- The alternatives of `:name(a|b)` and `:name((?!a|b).*)` are literal strings compared to a whole path segment. `/ship/:path((?!ai).*)` excludes `/ship/ai` and still matches `/ship/ai-workshop`.
- Regex syntax inside an alternative has no meaning: `$`, `^` and escapes like `\x2f` are literal characters, so `(?!ai\x2f|ai$).*` does not exclude `ai`.

A `validateRouting` test that relied on case-insensitive or prefix matching may start failing after this update. Those tests did not describe what production does: fix the expectation, or the config.
