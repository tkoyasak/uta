/** One row of the palette. Features contribute rows through `CommandPalette`'s `commands` prop. */
export interface PaletteCommand {
  value: string;
  label: string;
  keywords?: Array<string>;
  run: () => void;
}
