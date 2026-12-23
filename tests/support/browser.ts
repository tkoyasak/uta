import { chromium } from "playwright-core";
import type { BrowserContext, Page, Route } from "playwright-core";
import { PREFIX } from "../../src/entities/entries/device";
import { ORIGIN } from "./worker";

/** Always headless: a visible window takes the keys that the owner types elsewhere. */
export const launch = () => chromium.launch({ headless: true });

export const pause = (milliseconds: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });

/** A device: tabs that share storage and a connection that can be cut. */
export async function openDevice(context: BrowserContext) {
  const errors: Array<string> = [];
  let online = true;
  let answers = Promise.resolve();
  let broken = "";
  await context.route("**/api/**", async (route: Route) => {
    await answers;
    if (broken !== "" && route.request().url().endsWith(broken)) {
      await route.fulfill({ status: 500 });
    } else {
      await (online ? route.continue() : route.abort());
    }
  });
  const visit = async (path: string) => {
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(ORIGIN + path);
    return page;
  };
  return {
    errors,
    /** Cut like a server that does not answer: the browser still believes that it is online. */
    connect: (value: boolean) => {
      online = value;
    },
    /** Lets every request wait, like a server that hangs, until the returned function is called. */
    hang: () => {
      const gate = Promise.withResolvers<void>();
      answers = gate.promise;
      return gate.resolve;
    },
    /** Answers requests for this date with an error. */
    breakDate: (date: string) => {
      broken = date;
    },
    /** How many unsent texts the device keeps. */
    stored: async (page: Page) =>
      page.evaluate(
        (prefix) => Object.keys(localStorage).filter((key) => key.startsWith(prefix)).length,
        PREFIX,
      ),
    open: async (path: string) => {
      const page = await visit(path);
      await ready(page);
      return page;
    },
    visit,
  };
}

export const editor = (page: Page) => page.getByRole("textbox", { name: "Entry" });

/** The editor takes typing once it is no longer read-only. */
export const ready = (page: Page) =>
  page.waitForSelector('.cm-content[contenteditable="true"]:not([aria-readonly="true"])');

export const textOf = (page: Page) =>
  editor(page).evaluate((content) =>
    [...content.querySelectorAll(".cm-line")]
      .map((line) => {
        const hint = line.querySelector(".cm-placeholder")?.textContent ?? "";
        return line.textContent.replace(hint, "");
      })
      .join("\n"),
  );

/** Types like a Japanese input method. */
export async function inputMethod(page: Page) {
  const session = await page.context().newCDPSession(page);
  return {
    convert: (text: string) =>
      session.send("Input.imeSetComposition", {
        text,
        selectionStart: text.length,
        selectionEnd: text.length,
      }),
    commit: (text: string) => session.send("Input.insertText", { text }),
  };
}
