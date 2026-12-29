interface Part {
  text: string;
  isMatch: boolean;
}

export function emphasize(snippet: string, searched: string): Array<Part> {
  // The server gives each run of white space as one space.
  const text = searched.replaceAll(/\s+/g, " ");
  if (text === "") {
    return [{ text: snippet, isMatch: false }];
  }
  const escaped = text.replaceAll(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`);
  // The group keeps the matches: they are every second part.
  return snippet
    .split(new RegExp(`(${escaped})`, "i"))
    .map((part, index) => ({ text: part, isMatch: index % 2 === 1 }))
    .filter((part) => part.text !== "");
}
