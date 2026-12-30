export interface Match {
  date: string;
  snippet: string;
}

export interface Matches {
  matches: Array<Match>;
  more: boolean;
}
