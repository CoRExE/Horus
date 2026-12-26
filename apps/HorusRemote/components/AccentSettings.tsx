import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { ACCENT_PRESETS, resolveAccent } from '@horus/core';
import { useUserStore } from '../store/useUserStore';
import { FONT, HUD, hudStyles } from './hud/theme';

/** Settings section: main colour of the interface. */
export function AccentSettings() {
  const accent = useUserStore(state => resolveAccent(state.accent));
  const setAccent = useUserStore(state => state.setAccent);
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.title}>▍ APPARENCE</Text>
    <Text style={styles.hint}>Couleur principale de l’interface. Le magenta reste réservé aux actions risquées.</Text>
    <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Couleur principale">
      {ACCENT_PRESETS.map(preset => {
        const selected = preset.value === accent;
        return <TouchableOpacity key={preset.value} accessibilityRole="radio" accessibilityLabel={preset.name}
          accessibilityState={{ checked: selected }} onPress={() => setAccent(preset.value)}
          style={[styles.swatch, selected && { borderColor: preset.value, backgroundColor: HUD.cyanWash }]}>
          <View style={[styles.chip, { backgroundColor: preset.value }]} />
          <Text style={[styles.name, selected && { color: preset.value }]}>{preset.name.toUpperCase()}</Text>
        </TouchableOpacity>;
      })}
    </View>
  </View>;
}

const styles = hudStyles(() => ({
  section: { borderBottomWidth: 1, borderBottomColor: HUD.line, paddingBottom: 20, marginBottom: 12, gap: 10 },
  title: { color: HUD.label, fontFamily: FONT.mono, fontSize: 12, letterSpacing: 2.6 },
  hint: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 13, lineHeight: 19 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  swatch: {
    flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44,
    paddingHorizontal: 12, borderWidth: 1, borderColor: HUD.line,
  },
  chip: { width: 12, height: 12 },
  name: { color: HUD.text, fontFamily: FONT.mono, fontSize: 12, letterSpacing: 1.6 },
}));
