/**
 * The longest body that the server stores, in bytes of UTF-8: about 330,000 Japanese characters.
 * D1 stores at most 2 MB in a row, and the row also names up to 1,000 earlier versions.
 */
export const MAX_BODY_BYTES = 1_000_000;

/** Whether the server can store `body`. The page and the Worker count the same way. */
export function fitsInEntry(body: string): boolean {
  // One unit of UTF-16 takes at most 3 bytes of UTF-8, so a short body needs no counting.
  if (body.length * 3 <= MAX_BODY_BYTES) {
    return true;
  }
  let bytes = 0;
  for (let index = 0; index < body.length && bytes <= MAX_BODY_BYTES; index++) {
    const unit = body.charCodeAt(index);
    if (unit < 0x80) {
      bytes += 1;
    } else if (unit < 0x8_00) {
      bytes += 2;
    } else if (unit >= 0xd8_00 && unit < 0xdc_00) {
      // The first half of a pair: the pair is one character of 4 bytes.
      bytes += 4;
      index++;
    } else {
      bytes += 3;
    }
  }
  return bytes <= MAX_BODY_BYTES;
}
