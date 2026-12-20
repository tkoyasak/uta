use wasm_bindgen::prelude::wasm_bindgen;

/// Formats Markdown with tidy's defaults. Returns `undefined` when the source is already formatted, so JS can keep
/// its own string instead of decoding a copy.
#[wasm_bindgen]
pub fn format(source: &str) -> Option<String> {
  let output = tidy::markdown::format(source, &tidy::markdown::Options::default());
  (output != source).then_some(output)
}
