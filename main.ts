// node:fs is loaded at the bottom of this file (see the note there).

// Fastest log secret redactor.
//
// The input is valid UTF-8 and every character the three patterns name is
// ASCII, so the whole job can run on the raw bytes viewed as latin1: each
// byte becomes one code unit, non-ASCII bytes (>= 0x80) are never part of a
// match and pass through untouched when the result is written back as
// latin1. That keeps the string one-byte (faster regex/scanning, no UTF-8
// decode/encode cost) and preserves CRLF, a missing final newline and every
// other byte exactly.
//
// Pass order is the brief's order: keys, then emails on the key-redacted
// text, then cards on the email-redacted text.
//
// Keys and cards use the brief's own regular expressions with a global
// replace, which V8 executes very fast. The email pattern is the slow one
// as a regex (its local-part class makes the engine try a match at almost
// every word character), so emails are found with an equivalent scanner
// driven by indexOf('@'):
//   * A match's '@' is the first '@' at or after its start (the local part
//     cannot contain '@'), and matches are leftmost and non-overlapping, so
//     scanning '@' positions in order and taking the first that completes
//     gives the same match the regex would take. After a match, scanning
//     resumes right after it, exactly like a global replace.
//   * For a given '@', the regex's greedy local part reaches back over the
//     whole run of local-part characters ending at the '@' (bounded below
//     by where the previous match ended); a shorter local part could only
//     start later, so the leftmost match for this '@' uses that full run.
//     If the run is empty there is no match at this '@'.
//   * The domain part [A-Za-z0-9.-]+ is greedy and then gives characters
//     back until a '.' followed by at least two letters can end the match,
//     so it ends at the rightmost '.' inside the maximal domain-character
//     run that has two letters after it (and at least one domain character
//     before it), followed by the maximal run of letters. If no such '.'
//     exists there is no match at this '@'.
// That is exactly the leftmost-longest behaviour of
// /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, including cases like
// a@b.co1 -> [EMAIL]1 and a@b.com.x@y.org -> [EMAIL][EMAIL].

// Character classes for the email scanner, indexed by latin1 code unit.
const LOCAL = new Uint8Array(256); // [A-Za-z0-9._%+-]
const DOMAIN = new Uint8Array(256); // [A-Za-z0-9.-]
const LETTER = new Uint8Array(256); // [A-Za-z]
for (let c = 0; c < 256; c++) {
  const letter = (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
  const alnum = letter || (c >= 48 && c <= 57);
  LETTER[c] = letter ? 1 : 0;
  LOCAL[c] = alnum || c === 46 || c === 95 || c === 37 || c === 43 || c === 45 ? 1 : 0;
  DOMAIN[c] = alnum || c === 46 || c === 45 ? 1 : 0;
}

function redactEmails(s: string): string {
  const n = s.length;
  let parts: string[] | null = null;
  let last = 0; // start of the not-yet-copied span
  let pos = 0; // search resumes here (end of the previous match)
  for (;;) {
    const at = s.indexOf('@', pos);
    if (at < 0) break;
    // Local part: maximal run of local characters ending at the '@'.
    let start = at;
    while (start > pos && LOCAL[s.charCodeAt(start - 1)]) start--;
    if (start === at) {
      pos = at + 1;
      continue;
    }
    // Domain run: maximal run of domain characters after the '@'.
    let runEnd = at + 1;
    while (runEnd < n && DOMAIN[s.charCodeAt(runEnd)]) runEnd++;
    // Rightmost '.' in the run with >= 1 domain char before it and
    // >= 2 letters after it; the match then takes all following letters.
    let end = -1;
    for (let dot = runEnd - 1; dot >= at + 2; dot--) {
      if (
        s.charCodeAt(dot) === 46 &&
        dot + 2 < n &&
        LETTER[s.charCodeAt(dot + 1)] &&
        LETTER[s.charCodeAt(dot + 2)]
      ) {
        end = dot + 3;
        while (end < n && LETTER[s.charCodeAt(end)]) end++;
        break;
      }
    }
    if (end < 0) {
      pos = at + 1;
      continue;
    }
    if (parts === null) parts = [];
    parts.push(s.slice(last, start), '[EMAIL]');
    last = end;
    pos = end;
  }
  if (parts === null) return s;
  parts.push(s.slice(last));
  return parts.join('');
}

function run(fs: any): void {
  const inputDir = process.env.MAKEFUN_INPUT_DIR || '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
  const name = fs.readdirSync(inputDir).find((f: string) => f.endsWith('.in')) as string;
  const text = fs.readFileSync(inputDir + '/' + name, 'latin1');
  const redacted = redactEmails(
    text.replace(/(sk|pk|mfk)_[A-Za-z0-9_-]{12,}/g, '[KEY]'),
  ).replace(/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[CARD]');
  fs.writeFileSync(outputDir + '/' + name.slice(0, -3) + '.out', redacted, 'latin1');
}

// Load node:fs through require when it is available: a main.ts with an
// import declaration and no package.json "type" is first parsed as
// CommonJS, fails, and is reparsed as an ES module, which costs measurable
// CPU on every run (and prints a warning). This file has no import/export
// declarations, so Node loads it directly as CommonJS and require works.
// The dynamic-import fallback keeps the same file correct if it is ever
// loaded as an ES module, where require does not exist.
if (typeof require === 'function') {
  run(require('node:fs'));
} else {
  import('node:fs').then(run);
}
