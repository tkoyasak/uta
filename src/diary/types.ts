// What the server holds for a date. A date that was never saved has an empty body and no version.
export interface StoredEntry {
  body: string;
  version: string | null;
}

export interface LoadedEntry extends StoredEntry {
  date: string;
  today: string;
}

export interface SaveInput {
  date: string;
  body: string;
  // Chosen by the page, so that a save whose reply was lost can be sent again.
  version: string;
  // Every version that the text is built on. Not only the last one seen: when a reply is lost, the
  // page would conflict with its own save.
  replaces: Array<string>;
}

export interface Refusal {
  body: string;
  version: string;
  // The refused save had arrived before, and the text at hand was written on top of it.
  builtUpon: boolean;
}

export type SaveOutcome = { saved: true } | { saved: false; refusal: Refusal };

export interface Match {
  date: string;
  snippet: string;
}
