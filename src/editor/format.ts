import init, { format } from "@tkoyasak/bmd/wasm";
import { reportOutdated } from "../diary/transport";

export async function loadFormatter(): Promise<void> {
  try {
    await init();
  } catch (error) {
    // The file of an earlier deploy is gone, and the page answers in its place.
    reportOutdated();
    throw error;
  }
}

// What the text says, without what a formatter may change: white space, table lines, and the case of
// a checked box.
const says = (text: string) =>
  text
    .split(/[\n\r]/)
    .filter((line) => !(line.includes("|") && /^[-|: \t]*$/.test(line)))
    // Not `\s`: the full-width space is something the writer typed.
    .map((line) => line.replaceAll("[X]", "[x]").replaceAll(/[ \t\f|]/g, ""))
    .filter((line) => line !== "")
    .join("\n");

export function formatted(source: string): string {
  // Not the default preset: it renumbers lists and rewrites markers, which in a diary are often words.
  const output = format(source, { preset: "preserve" });
  // Not left to the preset: it still drops an empty quote, closes an open code fence, puts a `>`
  // before a line that goes on from a quote, and takes a text between two dash lines for front
  // matter.
  if (says(source) !== says(output)) {
    throw new Error("Formatting would change what the text says");
  }
  return output;
}
