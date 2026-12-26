import React, { useState } from 'react';
import { HUD, FONT, hudStyles } from './hud/theme';
import { View, StyleSheet, TextInput, TextInputProps, TouchableOpacity, Text, Platform } from 'react-native';
import { HudLogo } from './hud/Hud';
import { HorusKeyboard } from './HorusKeyboard';
import { Search, Cast, Power, Settings } from 'lucide-react-native';

interface HorusHeaderProps extends TextInputProps {
  title?: string;
  hideSearch?: boolean;
  onPressCast?: () => void;
  onPressExit?: () => void;
  onPressSettings?: () => void;
  isCasting?: boolean;
  onSearch?: () => void;
}

export const HorusHeader: React.FC<HorusHeaderProps> = ({
  title = "HORUS",
  hideSearch = false,
  onPressCast,
  onPressExit,
  onPressSettings,
  isCasting = false,
  onSearch,
  ...inputProps
}) => {
  const [isFocused, setIsFocused] = useState(false);

  // --- Palette de Couleurs Strictes ---
  const COLOR_BG = HUD.bg;
  const COLOR_ACCENT = HUD.cyan; // Bordures cyber et focus
  const COLOR_FOCUS = HUD.cyan;  // Surlignage (utilisé pour la couleur du curseur / selection)
  const COLOR_TEXT_MAIN = HUD.text;
  const COLOR_TEXT_DIM = HUD.label; // Placeholder

  // La couleur active change en fonction du state
  const currentBorderColor = isFocused ? COLOR_ACCENT : COLOR_TEXT_DIM;

  return (
    <View style={styles.container}>
      
      {/* 1. Titre Glitch et Statut Système */}
      <View style={styles.titleContainer}>
        
        <View>
          <HudLogo text={title} size={26} />
          <Text style={styles.subtitle}>TÉLÉCOMMANDE DE VISIONNAGE</Text>
        </View>

        {/* Actions à droite (Cast + Statut Système) */}
        <View style={styles.rightActions}>
          <View style={styles.actionRow}>
            {onPressSettings && <TouchableOpacity style={styles.iconButton} onPress={onPressSettings} accessibilityRole="button" accessibilityLabel="Paramètres">
              <Settings color={COLOR_ACCENT} size={23} />
            </TouchableOpacity>}
            <TouchableOpacity
              style={styles.iconButton}
              onPress={onPressCast}
              accessibilityRole="button"
              accessibilityLabel="Diffuser sur une télévision"
            >
              <Cast color={COLOR_ACCENT} size={24} fill={isCasting ? COLOR_ACCENT : 'transparent'} />
            </TouchableOpacity>
            {onPressExit && (
              <TouchableOpacity
                style={styles.iconButton}
                onPress={onPressExit}
                accessibilityRole="button"
                accessibilityLabel="Quitter Horus proprement"
              >
                <Power color={HUD.magenta} size={23} />
              </TouchableOpacity>
            )}
          </View>
          <View style={styles.systemStatus}>
            <View style={[styles.statusDot, isCasting && { backgroundColor: HUD.green }]} />
            <Text style={[styles.statusText, isCasting && { color: HUD.green }]}>
              {isCasting ? 'DIFFUSION ACTIVE' : 'SYSTÈME OPÉRATIONNEL'}
            </Text>
          </View>
        </View>
      </View>

      {/* 2. Barre de Recherche "Cyber" */}
      {!hideSearch && (
        <View 
          style={[
            styles.searchContainer, 
            { 
              borderColor: isFocused ? HUD.cyan : HUD.line,
              // Applique un très léger fond tinté si actif
              backgroundColor: isFocused ? HUD.cyanWash : 'rgba(6, 14, 20, 0.7)'
            }
          ]}
        >
          <Search color={currentBorderColor} size={20} style={styles.searchIcon} />
          
          {Platform.OS === 'android' ? <>
            <TouchableOpacity style={[styles.input, { justifyContent: 'center' }]} accessibilityRole="button"
              accessibilityLabel={`Recherche${inputProps.value ? ` : ${inputProps.value}` : ''}`}
              onPress={() => setIsFocused(true)}>
              <Text style={{ color: inputProps.value ? COLOR_TEXT_MAIN : COLOR_TEXT_DIM, fontFamily: FONT.mono, fontSize: 16 }} numberOfLines={1}>
                {inputProps.value || 'Rechercher un titre…'}
              </Text>
            </TouchableOpacity>
            <HorusKeyboard visible={isFocused && !hideSearch} value={inputProps.value || ''}
              onChange={value => inputProps.onChangeText?.(value)} onClose={() => setIsFocused(false)}
              onSubmit={() => onSearch?.()} />
          </> : <TextInput
            style={styles.input}
            placeholder="Rechercher un titre…"
            placeholderTextColor={COLOR_TEXT_DIM}
            selectionColor={COLOR_FOCUS} // Couleur de surlignage/curseur native
            onFocus={(e) => {
               setIsFocused(true);
               if (inputProps.onFocus) inputProps.onFocus(e);
            }}
            onBlur={(e) => {
               setIsFocused(false);
               if (inputProps.onBlur) inputProps.onBlur(e);
            }}
            {...inputProps}
          />}

          {/* Détails fragmentés : Les encoches Cyber aux extrémités non-bordées */}
          <View style={[styles.notchTopRight, { backgroundColor: currentBorderColor }]} />
          <View style={[styles.notchBottomRight, { backgroundColor: currentBorderColor }]} />
          <View style={[styles.notchTopLeft, { backgroundColor: currentBorderColor }]} />
        </View>
      )}

    </View>
  );
};

const styles = hudStyles(() => ({
  container: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 25,
    backgroundColor: HUD.bg,
  },
  // --- TITRE ---
  titleContainer: {
    marginBottom: 20,
    position: 'relative',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end', // Aligner le texte SYS.ONLINE avec le bas du titre
  },
  subtitle: {
    marginTop: 6,
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 9,
    letterSpacing: 2.4,
  },
  rightActions: {
    alignItems: 'flex-end',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 8,
  },
  iconButton: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  systemStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8, 
  },
  statusDot: {
    width: 6,
    height: 6,
    backgroundColor: HUD.cyan,
    marginRight: 6,
  },
  statusText: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 10,
    letterSpacing: 2,
    opacity: 0.8,
  },
  // --- RECHERCHE ---
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    height: 52,
    paddingHorizontal: 15,
    position: 'relative',
    // Aucun border radius classique, pour l'aspect angulaire "Tech"
  },
  searchIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
    height: '100%',
    letterSpacing: 0.5,
  },
  // --- ENCOCHES (Détails Asymétriques) ---
  notchTopRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 20,
    height: 2,
  },
  notchBottomRight: {
     position: 'absolute',
     bottom: -2, // Recouvre la ligne du bas pour simuler un bord de cadre terminal
     right: 0,
     width: 2,
     height: 12,
  },
  notchTopLeft: {
     position: 'absolute',
     top: 0,
     left: -2, 
     width: 2,
     height: 12,
  }
}));
