/**
 * Keeps `--view-top` at the top of the part of the page that is in sight. Safari before 27.3 does not
 * know `interactive-widget` in index.html: its keyboard can push a sticky bar out of sight. The bar
 * comes back a moment late there, and moves while the page scrolls.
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
