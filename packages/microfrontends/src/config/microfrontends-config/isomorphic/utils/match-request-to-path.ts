/*
 * A port of `match_request_to_path` from Vercel's proxy
 * (vercel/proxy, lib/routing/microfrontends_routing.lua at a9aec2a6), which is
 * what decides which microfrontend serves a request in production.
 *
 * The proxy does not use path-to-regexp. Keep this file in sync with the Lua
 * source, branch by branch, quirks included: the point is to give the same
 * answer as production, not a nicer one.
 */

const SPECIAL_CHARACTER_CODE: Record<string, string> = {
  '(': '__OPENING_BRACKET__',
  ')': '__CLOSING_BRACKET__',
  '{': '__OPENING_CURLY_BRACKET__',
  '}': '__CLOSING_CURLY_BRACKET__',
  '[': '__OPENING_SQUARE_BRACKET__',
  ']': '__CLOSING_SQUARE_BRACKET__',
  '*': '__ASTERISK__',
  '+': '__PLUS__',
  '-': '__MINUS__',
  '?': '__QUESTION_MARK__',
  '|': '__PIPE__',
  '.': '__DOT__',
  ':': '__COLON__',
  '\\': '__BACKSLASH__',
  $: '__DOLLAR__',
  '^': '__CARET__',
};

function removeTrailingSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/**
 * Replaces `\X` with a placeholder when X is a special character. Any other
 * escape only loses its backslash, so `\x2f` becomes the literal `x2f`.
 */
function parseEscapedChars(path: string): string {
  return path.replace(
    /\\([\s\S])/g,
    (_, char: string) => SPECIAL_CHARACTER_CODE[char] ?? char,
  );
}

/** Replaces every special character with its placeholder. */
function parseSpecialChars(path: string): string {
  return path.replace(
    /[.+*?^${}()[\]|\\:-]/g,
    (char) => SPECIAL_CHARACTER_CODE[char] ?? char,
  );
}

/**
 * Splits a path on `/`, except inside parentheses, so that
 * `/:path((?!ios/fake-door).*)` stays one segment.
 */
function splitPathRespectingParens(path: string): string[] {
  const segments: string[] = [];
  let segmentStart = 0;
  let parenDepth = 0;
  for (let i = 0; i < path.length; i++) {
    const c = path[i];
    if (c === '(') {
      parenDepth++;
    } else if (c === ')') {
      parenDepth--;
    } else if (c === '/' && parenDepth === 0) {
      segments.push(path.slice(segmentStart, i));
      segmentStart = i + 1;
    }
  }
  segments.push(path.slice(segmentStart));
  return segments;
}

// A negative lookahead with a `/` in it, followed by `.*`: `((?!a|b/c).*)`
const MULTI_SEGMENT_CATCH_ALL = /\(\?![^)]*\/[^)]*\)\.\*\)/;
const MULTI_SEGMENT_CATCH_ALL_SEGMENT = /\(\?![^)]*\/[^)]*\)\.\*\)$/;
// optional-prefix:name(optional-regex)optional-suffix
const DYNAMIC_SEGMENT = /([^:]*)(?::\w+)(\(.*\))*(.*)/;
// The only regex supported: (a|b), (?!a|b) and ((?!a|b).*)
const ALTERNATION = /^\(\(?(\??!?)([^)]+)\)\.?\*?\)?$/;

/**
 * Returns whether Vercel's proxy would route `requestPath` to the application
 * that has `configPath` in its `routing` in `microfrontends.json`.
 *
 * This differs from path-to-regexp:
 * - Matching is case-sensitive.
 * - The request path is compared as is: it is not URL-decoded, and only one
 *   trailing slash is removed.
 * - The only regex supported is alternation, `:name(a|b)` and
 *   `:name((?!a|b).*)`. Each alternative is a literal string, not a regex, and
 *   is compared to the whole path segment: `(?!ai).*` excludes `ai`, not
 *   `ai-workshop`. `$`, `^` and escapes like `\x2f` have no regex meaning.
 * - When an alternative of `(?!a|b/c).*` contains a `/`, the segment can span
 *   several path segments, and each alternative excludes itself and its
 *   subpaths.
 * - Anything else between the parentheses is a literal string too: `:id(\d+)`
 *   only matches the segment `d+`. A regex with a nested group is ignored, and
 *   the segment matches anything.
 */
export function matchRequestToPath(
  configPath: string,
  requestPath: string,
): boolean {
  const request = parseSpecialChars(removeTrailingSlash(requestPath));
  const config = parseEscapedChars(configPath);

  // Static path
  if (!config.includes(':')) {
    return parseSpecialChars(config) === request;
  }

  const configSegments = config.includes('(')
    ? splitPathRespectingParens(config)
    : config.split('/');
  const requestSegments = request.split('/');
  const configLen = configSegments.length;
  const requestLen = requestSegments.length;

  const hasMultiSegmentCatchAll = MULTI_SEGMENT_CATCH_ALL.test(config);

  if (configLen !== requestLen) {
    if (config.endsWith('+')) {
      if (requestLen < configLen) {
        return false;
      }
    } else if (config.endsWith('*') || hasMultiSegmentCatchAll) {
      if (requestLen < configLen - 1) {
        return false;
      }
    } else {
      return false;
    }
  }

  // Request segments already consumed by a multi-segment catch-all
  let requestSegmentOffset = 0;

  for (let index = 0; index < configLen; index++) {
    const configSegment = configSegments[index] ?? '';
    const requestIndex = index + requestSegmentOffset;
    let requestSegment = requestSegments[requestIndex] ?? '';

    // Static segment
    if (!configSegment.includes(':')) {
      if (requestSegment !== parseSpecialChars(configSegment)) {
        return false;
      }
      continue;
    }

    const dynamicSegment = DYNAMIC_SEGMENT.exec(configSegment);
    if (!dynamicSegment) {
      // A `:` without a name. The proxy raises an error here; config
      // validation rejects such paths before they reach it.
      return false;
    }
    const prefix = parseSpecialChars(dynamicSegment[1] ?? '');
    const regex = dynamicSegment[2];
    const suffix = parseSpecialChars(dynamicSegment[3] ?? '');

    if (!requestSegment.startsWith(prefix)) {
      return false;
    }
    requestSegment = requestSegment.slice(prefix.length);

    // Catch-all segment (/:path*, /:path+, /prefix:path*): the rest of the
    // request path matches, and a regex on the segment is ignored.
    if (configSegment.endsWith('+')) {
      return requestSegment !== '' && requestLen - (requestIndex + 1) >= 0;
    }
    if (configSegment.endsWith('*')) {
      return requestLen - (requestIndex + 1) >= -1;
    }

    if (!requestSegment.endsWith(suffix)) {
      return false;
    }
    requestSegment = requestSegment.slice(
      0,
      requestSegment.length - suffix.length,
    );

    if (regex) {
      const alternation = ALTERNATION.exec(regex);
      if (!alternation) {
        // Unsupported regex: the segment matches anything, even nothing.
        continue;
      }
      const allowed = alternation[1] !== '?!';
      const paths = (alternation[2] ?? '').split('|');

      if (
        regex.endsWith('.*)') &&
        hasMultiSegmentCatchAll &&
        MULTI_SEGMENT_CATCH_ALL_SEGMENT.test(configSegment)
      ) {
        // The segment takes every request segment that the rest of the config
        // path doesn't need.
        const segmentsToConsume = requestLen - configLen + 1;
        const capturedPath = requestSegments
          .slice(requestIndex, requestIndex + segmentsToConsume)
          .join('/');

        // An exclusion matches itself and its subpaths: `index` matches
        // `index` and `index/foo`, not `indexer`.
        for (const path of paths) {
          if (path !== '') {
            const exclusion = parseSpecialChars(path);
            if (
              capturedPath === exclusion ||
              capturedPath.startsWith(`${exclusion}/`)
            ) {
              return allowed;
            }
          }
        }

        if (!allowed) {
          requestSegmentOffset += segmentsToConsume - 1;
          continue;
        }
        return false;
      }

      let matchedPath = false;
      for (const path of paths) {
        if (path !== '' && parseSpecialChars(path) === requestSegment) {
          matchedPath = true;
          break;
        }
      }
      if (matchedPath) {
        if (allowed) {
          continue;
        }
        return false;
      }
      if (allowed) {
        return false;
      }
    }

    // Single dynamic segment
    if (requestSegment === '') {
      return false;
    }
  }

  return true;
}
