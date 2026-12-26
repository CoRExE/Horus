/** Main colour of the interface, chosen by the user in the settings. */
export const DEFAULT_ACCENT = '#19f3ff';

/** Magenta is left out: it stays reserved for dangerous actions. */
export const ACCENT_PRESETS = [
  { name: 'Cyan', value: '#19f3ff' },
  { name: 'Vert', value: '#3dff9a' },
  { name: 'Ambre', value: '#ffb800' },
  { name: 'Bleu', value: '#4da6ff' },
  { name: 'Violet', value: '#b98cff' },
  { name: 'Blanc', value: '#e6f1f5' },
] as const;

const HEX = /^#[0-9a-f]{6}$/i;

export function accentRgb(hex: string): [number, number, number] {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Relative luminance (WCAG) of a #rrggbb colour. */
function luminance(hex: string) {
  const [r, g, b] = accentRgb(hex).map(channel => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Accepts a #rrggbb colour light enough to stay readable on the near-black
 * background (contrast ≥ 7:1), so text, borders and fills keep working.
 */
export function isReadableAccent(hex: string) {
  if (!HEX.test(hex)) return false;
  return (luminance(hex) + 0.05) / (luminance('#04060a') + 0.05) >= 7;
}

/** The stored accent if it is still valid, otherwise the default. */
export function resolveAccent(hex: string | undefined | null) {
  return hex && isReadableAccent(hex) ? hex.toLowerCase() : DEFAULT_ACCENT;
}

/** rgba() string of the accent at the given opacity. */
export function accentAlpha(hex: string, alpha: number) {
  const [r, g, b] = accentRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
