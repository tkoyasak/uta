/**
 * Keeps `--view-top` at the top of the part of the page that is in sight. Safari leaves a sticky bar
 * at the top of the page, which the on-screen keyboard can push out of sight.
 */
export function followViewport() {
  const viewport = window.visualViewport;
  if (viewport === null) {
    return undefined;
  }
  const follow = () => {
    document.documentElement.style.setProperty("--view-top", `${viewport.offsetTop}px`);
  };
  viewport.addEventListener("scroll", follow);
  viewport.addEventListener("resize", follow);
  return () => {
    viewport.removeEventListener("scroll", follow);
    viewport.removeEventListener("resize", follow);
  };
}
