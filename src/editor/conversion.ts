import { EditorView } from "@codemirror/view";

// Not less: CodeMirror itself waits this long for the last changes of a conversion.
const END = 60;

// Follows the conversions of an input method to their real end.
export function watchConversions(report: (active: boolean) => void) {
  let active = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waiting: Array<() => void> = [];

  function end() {
    clearTimeout(timer);
    if (active) {
      active = false;
      report(false);
    }
    for (const resume of waiting.splice(0)) {
      resume();
    }
  }

  function endSoon(view: EditorView) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!view.compositionStarted) {
        end();
      }
    }, END);
  }

  const extension = EditorView.domEventHandlers({
    compositionstart() {
      clearTimeout(timer);
      if (!active) {
        active = true;
        report(true);
      }
    },
    compositionend: (_, view) => endSoon(view),
    // Not only `compositionend`: Safari can leave it out.
    input(event, view) {
      if (active && !event.isComposing) {
        endSoon(view);
      }
    },
    // Not left to WebKit: it sends no `compositionend` if the page moves the focus, and CodeMirror
    // waits for one. Not if only the window has lost the focus either: the conversion may go on.
    blur(_, { compositionStarted, contentDOM }) {
      if (compositionStarted && document.activeElement !== contentDOM) {
        contentDOM.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
      }
    },
  });

  return {
    extension,
    isActive: () => active,
    whenEnded: () =>
      new Promise<void>((resolve) => {
        if (active) {
          waiting.push(resolve);
        } else {
          resolve();
        }
      }),
    stop: end,
  };
}
