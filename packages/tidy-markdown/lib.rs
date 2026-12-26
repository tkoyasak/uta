use tidy::markdown::{Options, Preset};
use wasm_bindgen::prelude::{JsError, wasm_bindgen};

/// Formats Markdown. Returns `undefined` when the source is already formatted, so JS can keep its own string instead
/// of decoding a copy, and throws when the result would not say what the source says.
#[wasm_bindgen]
pub fn format(source: &str) -> Result<Option<String>, JsError> {
  // Not the default preset: it renumbers lists and rewrites markers, which in a diary are often words.
  let output = tidy::markdown::format(source, &Options::from(Preset::Preserve));
  // No option keeps every sign: an empty quote is dropped, an open code fence is closed, a line that goes on from a
  // quote gets a `>`, and a text between two dash lines is taken for front matter and broken apart.
  if !says(source).eq(says(&output)) {
    return Err(JsError::new("Formatting would change what the text says"));
  }
  Ok((output != source).then_some(output))
}

/// Each line that says something, without what formatting is free to change: ASCII white space, the case of a checked
/// box, and the pipes and delimiter rows of tables.
fn says(text: &str) -> impl Iterator<Item = String> {
  text
    .split(['\n', '\r'])
    .filter(|line| !(line.contains('|') && line.chars().all(|c| "|-: \t".contains(c))))
    .map(|line| {
      // Not `char::is_whitespace`: the full-width space is something the writer typed.
      line.replace("[X]", "[x]").chars().filter(|c| !c.is_ascii_whitespace() && *c != '|').collect::<String>()
    })
    .filter(|line| !line.is_empty())
}
