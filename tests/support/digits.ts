/** `length` digits without a pattern. Another `seed` gives others, with nothing in common. */
export function digits(seed: number, length: number): string {
  let made = "";
  for (let at = 0; made.length < length; at++) {
    made += `${Math.sin(seed * 100_000 + at)}`.slice(-4);
  }
  return made.slice(0, length);
}
