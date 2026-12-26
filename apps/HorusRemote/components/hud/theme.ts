import { StyleSheet } from 'react-native';
import { DEFAULT_ACCENT, accentAlpha, resolveAccent } from '@horus/core';

/**
 * Direction artistique : terminal d'intervention. Same palette as Desktop.
 * `cyan` and its derivatives follow the main colour chosen in the settings
 * (applyAccent); the rest of the palette is fixed.
 */
export const HUD = {
  bg: '#04060a',
  cyan: DEFAULT_ACCENT,
  magenta: '#ff2a6d',
  amber: '#ffb800',
  green: '#3dff9a',
  text: '#bfeef5',
  textDim: 'rgba(191, 238, 245, 0.72)',
  label: '#4f6f7c',
  line: accentAlpha(DEFAULT_ACCENT, 0.26),
  panel: 'rgba(6, 14, 20, 0.94)',
  cyanWash: accentAlpha(DEFAULT_ACCENT, 0.07),
  magentaWash: 'rgba(255, 42, 109, 0.08)',
  backdrop: 'rgba(4, 6, 10, 0.86)',
  halo: accentAlpha(DEFAULT_ACCENT, 0.35),
};

let accentVersion = 0;

/** Switches the main colour. Returns false when nothing changed. */
export function applyAccent(hex: string | undefined | null) {
  const accent = resolveAccent(hex);
  if (accent === HUD.cyan) return false;
  HUD.cyan = accent;
  HUD.line = accentAlpha(accent, 0.26);
  HUD.cyanWash = accentAlpha(accent, 0.07);
  HUD.halo = accentAlpha(accent, 0.35);
  accentVersion++;
  return true;
}

/** The main colour at the given opacity. */
export const tint = (alpha: number) => accentAlpha(HUD.cyan, alpha);

/**
 * A style sheet rebuilt after each change of main colour. Properties are read
 * at render time, so a re-render is enough to pick up the new colour.
 */
type Styles = Parameters<typeof StyleSheet.create>[0];

export function hudStyles<T extends Styles>(make: () => T & Styles): Readonly<T> {
  let sheet: Readonly<T> | undefined;
  let version = -1;
  return new Proxy({} as Readonly<T>, {
    get(_target, key) {
      if (version !== accentVersion || !sheet) {
        sheet = StyleSheet.create(make());
        version = accentVersion;
      }
      return sheet[key as keyof T];
    },
  });
}

/** Families registered by useFonts in App.tsx. */
export const FONT = {
  mono: 'ShareTechMono_400Regular',
  display: 'Orbitron_700Bold',
} as const;

/** Durations of the single assembly animation and its reverse. */
export const MOTION = {
  assemble: 420,
  disassemble: 200,
} as const;
