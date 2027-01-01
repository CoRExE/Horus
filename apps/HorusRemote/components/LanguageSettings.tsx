import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { STREAM_LANGUAGE_CHOICES, type PreferredStreamLanguage } from '@horus/core';
import { useUserStore } from '../store/useUserStore';
import { FONT, HUD, hudStyles } from './hud/theme';

const DESCRIPTIONS: Record<PreferredStreamLanguage, string> = {
  VF: 'Audio français',
  VOSTFR: 'Audio original, sous-titres français',
  VO: 'Audio original',
};

/** Settings section: version preselected when a title offers several. */
export function LanguageSettings() {
  const preferred = useUserStore(state => state.preferredLanguage);
  const setPreferred = useUserStore(state => state.setPreferredLanguage);
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.title}>▍ LANGUE PRÉFÉRÉE</Text>
    <Text style={styles.hint}>Version cochée d’office au moment de lire. Si elle manque, la plus proche est proposée.</Text>
    <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel="Langue préférée">
      {STREAM_LANGUAGE_CHOICES.map(language => {
        const selected = language === preferred;
        return <TouchableOpacity key={language} accessibilityRole="radio" accessibilityLabel={`${language}, ${DESCRIPTIONS[language]}`}
          accessibilityState={{ checked: selected }} onPress={() => setPreferred(language)}
          style={[styles.choice, selected && styles.choiceSelected]}>
          <Text style={[styles.name, selected && styles.nameSelected]}>{selected ? '◉' : '○'} {language}</Text>
          <Text style={styles.description}>{DESCRIPTIONS[language]}</Text>
        </TouchableOpacity>;
      })}
    </View>
  </View>;
}

const styles = hudStyles(() => ({
  section: { borderBottomWidth: 1, borderBottomColor: HUD.line, paddingBottom: 20, marginBottom: 12, gap: 10 },
  title: { color: HUD.label, fontFamily: FONT.mono, fontSize: 12, letterSpacing: 2.6 },
  hint: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 13, lineHeight: 19 },
  choices: { gap: 8 },
  choice: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44,
    paddingHorizontal: 12, borderWidth: 1, borderColor: HUD.line,
  },
  choiceSelected: { borderColor: HUD.cyan, backgroundColor: HUD.cyanWash },
  name: { color: HUD.text, fontFamily: FONT.mono, fontSize: 12, letterSpacing: 1.6, minWidth: 84 },
  nameSelected: { color: HUD.cyan },
  description: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 12, flexShrink: 1 },
}));
