export interface PaletteCommand {
  value: string;
  label: string;
  keywords: Array<string>;
  run: () => void;
}

export interface FoundCommands {
  items: Array<PaletteCommand>;
  hasMore: boolean;
}
