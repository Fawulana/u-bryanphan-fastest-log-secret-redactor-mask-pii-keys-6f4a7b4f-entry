[![make.fun competition](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f.svg)](https://make.fun/c/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![rank](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/Fawulana/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f-entry/rank.svg)](https://make.fun/c/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)
[![reward](https://make.fun/badge/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f/Fawulana/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f-entry/reward.svg)](https://make.fun/c/u-bryanphan-fastest-log-secret-redactor-mask-pii-keys-6f4a7b4f)

# Fastest Log Secret Redactor: Mask PII & Keys

`main.ts` (Node 22, standard library only) reads the single `<id>.in` file
from the input directory (`MAKEFUN_INPUT_DIR`, fallback `/input`) and writes
the sanitized bytes to `<id>.out` in the output directory
(`MAKEFUN_OUTPUT_DIR`, fallback `/output`). It replaces, in the brief's exact
order: API keys `(sk|pk|mfk)_[A-Za-z0-9_-]{12,}` with `[KEY]`, email
addresses with `[EMAIL]`, and 16-digit card sequences with `[CARD]`, leaving
every other byte untouched.

## Approach

- **Bytes as latin1.** The input is valid UTF-8 and every character the
  patterns name is ASCII, so the file is read and written as latin1: each
  byte is one code unit, non-ASCII bytes can never join a match and pass
  through byte-identical (CRLF and a missing final newline included). This
  keeps the string one-byte and skips UTF-8 decode/encode entirely.
- **Keys and cards** use the brief's own global regex replaces, which V8
  runs very fast for those two patterns.
- **Emails** are the expensive pattern as a regex — the local-part class
  makes the engine attempt a match at almost every word character — so they
  are found by an equivalent scanner driven by `indexOf('@')`. For each `@`
  in order, the local part is the maximal run of local-part characters
  ending at the `@`, and the domain ends at the rightmost `.` inside the
  maximal domain-character run that has at least one domain character
  before it and at least two letters after it, followed by the maximal
  letter run. That reproduces the regex's leftmost, greedy-with-backtracking
  behaviour exactly (including `a@b.co1` -> `[EMAIL]1` and
  `a@b.com.x@y.org` -> `[EMAIL][EMAIL]`), while only ever examining the
  neighbourhood of an `@`.
- **Startup.** `node:fs` is loaded via `require` when available, avoiding
  the CommonJS-to-ESM reparse (and warning) an `import` declaration triggers
  in a typeless `main.ts`; a dynamic-`import` fallback keeps the file
  correct if it is loaded as an ES module.

Verified byte-for-byte against all four public examples, and fuzzed against
the naive three-regex UTF-8 reference on over a million generated and
exhaustive small cases (char/token soup, structured logs, non-ASCII, CRLF)
with no mismatches.
