export interface Piece {
  text: string;
  isMatch: boolean;
}

export function emphasize(snippet: string, searched: string): Array<Piece> {
  // The server gives each run of white space as one space.
  const text = searched.replaceAll(/\s+/g, " ");
  if (text === "") {
    return [{ text: snippet, isMatch: false }];
  }
  const escaped = text.replaceAll(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);
  // The group keeps the matches: they are every second piece.
  return snippet
    .split(new RegExp(`(${escaped})`, "i"))
    .map((piece, index) => ({ text: piece, isMatch: index % 2 === 1 }))
    .filter((piece) => piece.text !== "");
}
