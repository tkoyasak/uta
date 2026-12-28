export interface Segment {
  text: string;
  match: boolean;
}

export function emphasize(snippet: string, searched: string): Array<Segment> {
  const needle = lower(searched.replaceAll(/\s+/g, " "));
  const haystack = lower(snippet);
  const segments: Array<Segment> = [];
  const add = (from: number, to: number, match: boolean) => {
    if (to > from) {
      segments.push({ text: snippet.slice(from, to), match });
    }
  };
  let done = 0;
  while (needle !== "") {
    const at = haystack.indexOf(needle, done);
    if (at === -1) {
      break;
    }
    add(done, at, false);
    done = at + needle.length;
    add(at, done, true);
  }
  add(done, snippet.length, false);
  return segments;
}

// Not toLowerCase() on the whole text: it matches more than D1 does, and can change the length.
const lower = (text: string) => text.replaceAll(/[A-Z]+/g, (letters) => letters.toLowerCase());
