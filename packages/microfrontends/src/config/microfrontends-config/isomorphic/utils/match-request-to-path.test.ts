/* @jest-environment node */

import { pathToRegexp } from 'path-to-regexp';
import { matchRequestToPath } from './match-request-to-path';

type Case = [configPath: string, requestPath: string, expected: boolean];

// The proxy's own test table for `match_request_to_path`, all 218 cases:
// vercel/proxy, test/lua/routing/microfrontends_routing_spec.lua at a9aec2a6.
// Keep the cases and their order as they are there, so the two are easy to diff.
const PROXY_CASES: Case[] = [
  // exact match
  ['/', '/', true],
  ['/', '/foo', false],
  ['/foo', '/', false],
  ['/home', '/home', true],
  ['/home/foo', '/home/foo', true],
  ['/home/foo', '/home/bar', false],
  ['/home', '/home/bar', false],
  // trailing slash
  ['/home', '/home/', true],
  ['/home/foo', '/home/foo/', true],
  // single path segment
  ['/:path', '/foo', true],
  ['/:path', '/', false],
  ['/:path', '/bar', true],
  ['/foo/:path', '/foo/bar', true],
  ['/foo/:path', '/foo', false],
  ['/foo/:path', '/foo/', false],
  ['/foo/:path', '/foo/bar/baz', false],
  ['/foo/bar/:path', '/foo/bar/baz', true],
  ['/foo/bar/:path', '/foo/bar/baz/', true],
  // single path segment with suffix
  ['/:path/foo', '/foo/foo', true],
  ['/:path/foo', '/bar/foo', true],
  ['/:path/foo', '/bar/foo/bar', false],
  ['/bar/:path/foo', '/bar/foo/foo', true],
  ['/bar/:path/foo', '/bar/foo', false],
  ['/bar/:path/foo', '/bar/foo/bar', false],
  ['/bar/:path/foo', '/foo/foo/bar', false],
  ['/:path', '/', false],
  ['/foo/:bar', '/foo/bar', true],
  ['/foo/:bar', '/foo/bar/baz', false],
  ['/foo/bar', '/foo/:bar', false],
  ['/foo/:bar/baz', '/foo/bar/baz', true],
  ['/foo/:bar/baz', '/foo/bar/baz/', true],
  ['/foo/:bar/baz', '/foo/bar/baz/qux', false],
  // path segment with regular expression restrictions
  ['/:lang(en|es|de)/blog', '/en/blog', true],
  ['/:lang(en|es|de)/blog', '/es/blog', true],
  ['/:lang(en|es|de)/blog', '/de/blog', true],
  ['/:lang(en|es|de)/blog', '/fr/blog', false],
  ['/:lang(en|es|de)/blog', '/english/blog', false],
  ['/:lang(en|es|de)/blog', '/en/', false],
  ['/:lang(en|es|de)/blog', '/en/blog/foo', false],
  ['/blog/:lang(en|es|de)', '/blog/en', true],
  ['/blog/:lang(en|es|de)/:path*', '/blog/en', true],
  ['/blog/:lang(en|es|de)/:path+', '/blog/en', false],
  ['/blog/:lang(en|es|de)/:path*', '/blog/en/foo', true],
  ['/:path/:lang(en|es|de)/:path*', '/blog/en/foo', true],
  ['/:path/:lang(en|es|de)/:path*', '/blog/foo/en/foo', false],
  ['/:path/:lang(en~gb|es|de)/:path*', '/blog/en~gb/foo', true],
  ['/:path/:lang(en\\}gb|es|de)/:path*', '/blog/en}gb/foo', true],
  ['/:path/:lang(en\\}gb|es\\+|de)/:path*', '/blog/es+/foo', true],
  ['/:path/hello~world/:path*', '/blog/hello~world/foo', true],
  ['/:path/hello\\~world/:path*', '/blog/hello~world/foo', true],
  ['/:path/:lang(en)/:path*', '/blog/en/foo', true],
  ['/:path/:lang(?!en)/:path*', '/blog/en/foo', false],
  ['/:path/:lang((?!en).*)/:path*', '/blog/en', false],
  ['/:path/:lang((?!en).*)/:path*', '/blog/en/foo', false],
  ['/:path/:lang((?!en).*)/:path*', '/blog/es', true],
  ['/:path/:lang((?!en).*)/:path*', '/blog/es/foo', true],
  ['/:path/:lang((?!en\\-gb).*)', '/blog/en-gb', false],
  ['/:path/:lang((?!en-gb).*)', '/blog/en-gb', false],
  ['/:path/:lang((?!en-gb).*)', '/blog/en-xo', true],
  ['/:path/:lang((?!en~gb).*)', '/blog/en~gb', false],
  ['/:path/:lang(en)/:path*', '/blog/bar/foo', false],
  ['/:path/:lang(\\(en\\)|foo)/:path*', '/blog/(en)/foo', true],
  ['/:path/:lang(\\(en\\)|foo)/:path*', '/blog/foo/foo', true],
  ['/:path/:lang(\\(en\\)|foo)/:path*', '/blog/bar/foo', false],
  ['/:path/:lang(?!\\(en\\)|foo)/:path*', '/blog/(en)/foo', false],
  ['/:path/:lang(?!\\(en\\)|foo)/:path*', '/blog/foo/foo', false],
  ['/:path/:lang(?!\\(en\\)|foo)/:path*', '/blog/bar/foo', true],
  ['/:path/:lang((?!(en)).*)/:path*', '/blog/foo/foo', true],
  ['/:path((?!cat|dog).*)', '/cat', false],
  ['/:path((?!cat|foo).*)', '/cat', false],
  ['/:path((?!cat|foo).*)', '/dog', true],
  ['/:path((?!cat|dog).*)', '/dog', false],
  ['/:path((?!cat|dog).*)', '/foo', true],
  ['/:path((?!cat|dog).*)', '/foo/', true],
  ['/:path((?!cat|dog).*)', '/foo/bar', false],
  ['/:path/:path((?!cat|dog).*)', '/foo/cat', false],
  ['/:path/:path(cat|dog).*)', '/foo/cat', true],
  ['/:path/:path((?!cat|dog).*)/bar', '/foo/cat/bar', false],
  ['/:path/:path((?!cat|dog).*)/bar', '/foo/cat/foo', false],
  ['/:path/:path((?!cat|dog).*)/bar', '/foo/bar/bar/', true],
  ['/app/:path((?!cash).*)', '/app/portfolio', true],
  ['/app/:path((?!cash).*)', '/app/portfolio/bar', false],
  ['/app/:path((?!cash).*)', '/app/cash', false],
  ['/app/:path((?!cash).*)', '/app/cash/bar', false],
  ['/app/:path((?!cash).*)/:path*', '/app/portfolio/subpath', true],
  ['/app/:path((?!cash).*)/:path*', '/app/cash/bar', false],
  ['/:path/\\(\\?\\!cat\\|\\dog\\)/bar', '/foo/(?!cat|dog)/bar', true],
  ['/\\(\\?\\!cat\\|\\dog\\)/bar', '/(?!cat|dog)/bar', true],
  [
    '/:path/\\:path\\(\\?\\!cat\\|\\dog\\)/bar',
    '/foo/:path(?!cat|dog)/bar',
    true,
  ],
  [
    '/:path/\\:path\\(\\?\\!cat\\|\\dog\\)/bar/:path(cat|dog)',
    '/foo/:path(?!cat|dog)/bar/dog',
    true,
  ],
  [
    '/:path/\\:path\\(\\?\\!cat\\|\\dog\\)/bar/:path(cat|dog)',
    '/foo/:path(?!cat|dog)/bar/foo',
    false,
  ],
  ['/\\:path\\(\\?\\!cat\\|\\dog\\)/bar', '/:path(?!cat|dog)/bar', true],
  [
    '/\\:path\\(\\?\\!cat\\|\\dog\\)-:path/bar',
    '/:path(?!cat|dog)-hello/bar',
    true,
  ],
  ['/\\:path\\(\\?\\!cat\\|\\dog\\)-:path/bar', '/:path(?!cat|dog)/bar', false],
  [
    '/\\:path\\(\\?\\!cat\\|\\dog\\)-:path(cat|dog)/bar',
    '/:path(?!cat|dog)-cat/bar',
    true,
  ],
  [
    '/\\:path\\(\\?\\!cat\\|\\dog\\)-:path(cat|dog)/bar',
    '/:path(?!cat|dog)-foo/bar',
    false,
  ],
  ['/\\:path', '/:path', true],
  // mid path
  ['/favicon.ico:path*', '/favicon.ico', true],
  ['/favicon.ico:path*', '/favicon.icon', true],
  ['/favicon.ico:path*', '/favicon.ico/foo', true],
  ['/favicon.ico:path*', '/favicon', false],
  ['/favicon.ico:path*', '/blog/bar/foo', false],
  ['/prefix-:path/foo', '/prefix-foo/foo', true],
  ['/prefix-:path/foo', '/foo/bar/foo', false],
  ['/workbox-:hash.js', '/workbox-1234.js', true],
  ['/workbox-:hash.js', '/workbox', false],
  ['/workbox-:hash.js', '/workbox-.js', false],
  ['/prefix-:path-suffix', '/prefix-hello-suffix', true],
  ['/prefix-:path-suffix', '/prefix-suffix', false],
  ['/prefix-:path(a|b)-suffix', '/prefix-a-suffix', true],
  ['/prefix-:path(a|b)-suffix', '/prefix-z-suffix', false],
  ['/prefix-:path(\\(a\\)|b)-suffix', '/prefix-(a)-suffix', true],
  ['/prefix-:path(\\(a\\)|b)-suffix', '/prefix-a-suffix', false],
  ['/prefix-:path(\\[a\\]|b)-suffix', '/prefix-[a]-suffix', true],
  ['/prefix-:path(\\[a\\\\\\]|b)-suffix', '/prefix-[a\\]-suffix', true],
  ['/prefix-:path(a-b|b)-suffix', '/prefix-a-b-suffix', true],
  // all paths and sub paths, only at the end of the url
  ['/:path*', '/', true],
  ['/:path*', '/foo/bar', true],
  ['/:path*', '/foo/bar/foo', true],
  ['/foo/:path*', '/foo/bar', true],
  ['/foo/:path*', '/foo/bar/foo', true],
  ['/foo/:path*', '/foo', true],
  ['/foo/:path*', '/foo/', true],
  ['/foo/:path*', '/bar/bar', false],
  ['/:path+', '/', false],
  ['/:path+', '/foo', true],
  ['/:path+', '/foo/bar', true],
  ['/:path+', '/foo/bar/foo', true],
  ['/foo/:path+', '/foo/bar/foo', true],
  ['/foo/:path+', '/bar/bar/foo', false],
  ['/foo/:path+', '/foo', false],
  ['/foo/:path+', '/foo/bar', true],
  ['/foo/:path+', '/foo/bar/', true],
  ['/rrv7-spa-mfe/:path*', '/rrv7-spa-mfe/entry.client-RtqKm1w7.js', true],
  // multiple dynamic segments
  ['/:path/foo/:path*', '/foo/foo/', true],
  ['/:path/foo/:path*', '/foo/foo/bar/foo/bar', true],
  ['/:path/foo/:path*', '/foo/bar/bar/foo/bar', false],
  ['/:path/foo/:path+', '/foo/foo/bar/foo/bar', true],
  ['/:path/foo/:path+', '/foo/bar/bar/foo/bar', false],
  ['/:path/foo/:path', '/foo/foo/bar', true],
  ['/:path/foo/:path', '/foo/bar/bar/foo/bar', false],
  ['/:path/foo/:path', '/foo/foo/bar/foo/bar', false],
  ['/:path/:path/:path', '/foo/bar/foo', true],
  ['/:path/:path/:path', '/foo/bar/foo/bar', false],
  ['/:path/:path/:path', '/foo/bar', false],
  ['/:path/:path/:path', '/foo/bar/', false],
  ['/foo/:path/:path/:path', '/foo/bar/', false],
  ['/foo/:path/:path/:path', '/foo/bar/foo/bar', true],
  ['/foo/:path/:path/:path', '/foo/bar/foo/bar/foo', false],
  ['/foo/:path/:path/:path+', '/foo/bar/foo/bar/foo', true],
  // same path segment with different capitalization (case-sensitive check)
  ['/foo', '/Foo', false],
  ['/FOO/bar', '/foo/bar', false],
  // edge cases with special characters
  ['/foo/:foo', '/foo/:foo', true],
  ['/foo/bar$', '/foo/bar$', true],
  ['/foo/bar$', '/foo/bar', false],
  ['/foo/bar&', '/foo/bar&', true],
  ['/foo/bar\\:', '/foo/bar:', true],
  ['/foo/bar\\:', '/foo/bar', false],
  ['/foo/:path+', '/foo/bar$', true],
  ['/english\\(default\\)/:slug', '/english(default)/foo', true],
  ['/english\\(default\\)/:slug', '/english(default)/foo', true],
  ['/\\*/:slug', '/*/foo', true],
  ['/\\?/:slug', '/?/foo', true],
  ['/\\{hello\\}/:slug', '/{hello}/foo', true],
  ['/\\[hello\\]/:slug', '/[hello]/foo', true],
  ['/\\^/:slug', '/^/foo', true],
  ['/\\./:slug', '/./foo', true],
  ['/\\:/:slug', '/:/foo', true],
  ['/\\:', '/:', true],
  ['/\\+/:slug', '/+/foo', true],
  ['/\\-/:slug', '/-/foo', true],
  ['/\\$/:slug', '/$/foo', true],
  ['/\\$', '/$/foo', false],
  ['/\\$', '/$/', true],
  ['/\\?/:slug', '/?/foo', true],
  ['/\\|', '/|', true],
  // multi-segment exclusions
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)',
    '/campaign/ces-2026',
    true,
  ],
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)',
    '/campaign/snowcast/beta/foo',
    false,
  ],
  // exact match on excluded multi-segment path
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)',
    '/campaign/ios/fake-door',
    false,
  ],
  // single-segment exclusion from multi-segment exclusion list
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)',
    '/campaign/index',
    false,
  ],
  // similar prefix but different suffix (should match)
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)',
    '/campaign/ios/real-door',
    true,
  ],
  // three-segment exclusion patterns
  [
    '/app/:path((?!admin/users/settings|api/v1/internal).*)',
    '/app/admin/users/settings',
    false,
  ],
  [
    '/app/:path((?!admin/users/settings|api/v1/internal).*)',
    '/app/admin/users/profile',
    true,
  ],
  // mixed single and multi-segment exclusions
  ['/store/:path((?!checkout|cart/items).*)', '/store/checkout', false],
  ['/store/:path((?!checkout|cart/items).*)', '/store/cart/items', false],
  ['/store/:path((?!checkout|cart/items).*)', '/store/cart/summary', true],
  // multi-segment exclusions at root level
  ['/:path((?!admin/dashboard|api/internal).*)', '/admin/dashboard', false],
  ['/:path((?!admin/dashboard|api/internal).*)', '/admin/settings', true],
  // trailing slash with multi-segment exclusions
  ['/site/:path((?!admin/panel).*)', '/site/admin/panel/', false],
  // partial prefix should not be excluded
  ['/blog/:path((?!drafts/private).*)', '/blog/drafts', true],
  ['/blog/:path((?!drafts/private).*)', '/blog/drafts/private/post', false],
  // pulled from customer examples
  ['/app/:path((?!foo).*)/:path*', '/app/test-page/foo/bar', true],
  ['/app/:path((?!foo).*)/:path*', '/app/foo/bar', false],
  ['/:locale((?!docs|learn).*)/pricing', '/docs/pricing', false],
  ['/:locale((?!docs|learn).*)/pricing', '/learn/pricing', false],
  ['/:locale((?!docs|learn).*)/pricing', '/en-US/pricing', true],
  ['/:locale((?!docs|learn).*)/pricing', '/abcde/pricing', true],
  // multi-segment exclusions with catch-all in middle (suffix after catch-all)
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/hello/foo',
    true,
  ],
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/index/foo',
    false,
  ],
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/ios/fake-door/foo',
    false,
  ],
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/snowcast/beta/foo',
    false,
  ],
  // multi-segment catch-all capturing multiple segments, followed by suffix
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/hello/world/foo',
    true,
  ],
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/some/deep/path/foo',
    true,
  ],
  // excluded multi-segment prefix followed by more segments, then suffix
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/ios/fake-door/more/foo',
    false,
  ],
  // similar prefix but not excluded
  [
    '/campaign/:path((?!index|ios/fake-door|snowcast/beta).*)/foo',
    '/campaign/ios/real-door/foo',
    true,
  ],
  // multiple static segments after catch-all
  ['/app/:path((?!admin/settings).*)/api/v1', '/app/dashboard/api/v1', true],
  [
    '/app/:path((?!admin/settings).*)/api/v1',
    '/app/admin/settings/api/v1',
    false,
  ],
  [
    '/app/:path((?!admin/settings).*)/api/v1',
    '/app/users/profile/data/api/v1',
    true,
  ],
  // dynamic segment after multi-segment catch-all
  ['/store/:path((?!checkout|cart/items).*)/:id', '/store/products/123', true],
  ['/store/:path((?!checkout|cart/items).*)/:id', '/store/checkout/123', false],
  [
    '/store/:path((?!checkout|cart/items).*)/:id',
    '/store/cart/items/123',
    false,
  ],
  [
    '/store/:path((?!checkout|cart/items).*)/:id',
    '/store/cart/summary/456',
    true,
  ],
  // wrong suffix should not match
  [
    '/campaign/:path((?!index|ios/fake-door).*)/foo',
    '/campaign/hello/bar',
    false,
  ],
  // trailing slash with catch-all in middle
  ['/site/:path((?!admin/panel).*)/dashboard', '/site/user/dashboard/', true],
  // case sensitive
  ['/Foo', '/foo', false],
  ['/FOO/BAR', '/foo/bar', false],
  ['/FoO/BaR', '/FOO/BAR', false],
  ['/home/Foo', '/home/foo', false],
];

// The proxy next to path-to-regexp, which is what the SDK used before and what
// the regex syntax suggests.
const PATH_TO_REGEXP_CASES: [
  configPath: string,
  requestPath: string,
  proxy: boolean,
  pathToRegexp: boolean,
][] = [
  // case-sensitive
  ['/ship/ai', '/ship/AI', false, true],
  ['/ship/ai/:path*', '/ship/Ai/schedule', false, true],
  ['/:lang(en|es)/blog', '/EN/blog', false, true],
  ['/ship/:path((?!ai).*)', '/ship/AI', true, false],

  // the request path is not URL-decoded
  ['/ship/ai', '/ship/%61i', false, false],
  ['/ship/:path((?!ai).*)', '/ship/a%69', true, true],

  // alternatives are compared to the whole segment, not as a prefix
  ['/ship/:path((?!ai|2024|2025).*)', '/ship/ai', false, false],
  ['/ship/:path((?!ai|2024|2025).*)', '/ship/ai-workshop', true, false],
  ['/ship/:path((?!ai|2024|2025).*)', '/ship/2025-recap', true, false],
  [
    '/ship/:path((?!ai|2024).*)/:path*',
    '/ship/ai-workshop/videos',
    true,
    false,
  ],
  ['/ship/:path((?!ai|2024).*)/:path*', '/ship/ai/schedule', false, false],

  // alternatives are literal strings: `\x2f` is `x2f`, `$` is a dollar sign
  ['/ship/:segment((?!ai\\x2f|ai$).*)', '/ship/ai', true, false],
  [
    '/ship/:segment((?!ai\\x2f|ai$).*)/:path*',
    '/ship/ai/schedule',
    true,
    false,
  ],
  ['/ship/:segment((?!ai\\x2f|ai$).*)', '/ship/aix2f', false, true],
  ['/ship/:segment((?!ai\\x2f|ai$).*)', '/ship/ai$', false, true],
  ['/:path(a.c|b)', '/abc', false, true],
  ['/:path(a.c|b)', '/a.c', true, true],
  ['/:id(\\d+)', '/123', false, true],
  ['/:id(\\d+)', '/d+', true, false],

  // a regex with a nested group is ignored
  ['/:id((?:a|b)c)', '/ac', true, true],
  ['/:id((?:a|b)c)', '/zzz', true, false],
];

describe('matchRequestToPath', () => {
  test.each(
    PROXY_CASES,
  )('proxy case: %s with %s is %s', (configPath, requestPath, expected) => {
    expect(matchRequestToPath(configPath, requestPath)).toBe(expected);
  });

  test.each(
    PATH_TO_REGEXP_CASES,
  )('%s with %s is %s (path-to-regexp: %s)', (configPath, requestPath, proxy, pathToRegexpResult) => {
    expect(matchRequestToPath(configPath, requestPath)).toBe(proxy);
    expect(pathToRegexp(configPath).test(requestPath)).toBe(pathToRegexpResult);
  });
});
