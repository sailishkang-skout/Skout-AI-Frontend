/** Lets any button open the global command palette (the palette owns its own open state). */
export const OPEN_COMMAND_PALETTE_EVENT = "skout:open-command-palette";

export function openCommandPalette() {
  window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT));
}
