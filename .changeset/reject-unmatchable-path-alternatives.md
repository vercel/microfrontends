---
"@vercel/microfrontends": patch
---

Reject regular expression syntax in the alternatives of path wildcards such as `/:path(a|b)` and `/:path((?!a|b).*)`. Vercel's proxy compares each alternative to the request path as literal text, so unescaped special characters (`ai$`) and escapes of letters or digits (`\x2f`, `\d`) never matched in production, while the config still passed validation. A config using them now fails validation with an error naming the unsupported syntax: list plain values instead (e.g. `(?!ai|2024).*`), and escape special characters with a backslash (e.g. `\.`).
