export interface PaletteCommand {
  value: string;
  label: string;
  keywords: Array<string>;
  run: () => void;
}
