/** The browser still writes to the page for a moment after a conversion ends. */
const SETTLE = 100;

/**
 * Holds changes back while the user converts Japanese input, so that they never touch the text being converted.
 *
 * It asks CodeMirror instead of listening for compositionend: Safari sometimes leaves that event out, and with the
 * EditContext API it does not reach the page. CodeMirror handles both.
 */
export class Conversion {
  private readonly isConverting: () => boolean;
  private lastSeen = -Infinity;
  private timer: ReturnType<typeof setInterval> | undefined;
  private waiting: Array<() => void> = [];

  constructor(isConverting: () => boolean) {
    this.isConverting = isConverting;
  }

  /** Call when the editor changed. */
  look = (): void => {
    if (this.isConverting()) {
      this.lastSeen = Date.now();
    }
  };

  whenIdle = (apply: () => void): void => {
    this.waiting.push(apply);
    this.check();
  };

  end(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    for (const apply of this.waiting.splice(0)) {
      apply();
    }
  }

  private check(): void {
    this.look();
    if (Date.now() - this.lastSeen >= SETTLE) {
      this.end();
    } else {
      this.timer ??= setInterval(() => this.check(), SETTLE / 2);
    }
  }
}
