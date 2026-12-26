import React from 'react';
import { HUD, FONT, hudStyles, tint } from './hud/theme';
import { View, Text, Image, StyleSheet, Pressable } from 'react-native';
import { HudAssemble } from './hud/Hud';

export interface HorusMediaCardProps {
  title: string;
  subtitle?: string; // Type de média (ex: 'anime', 'movie')
  highlightText?: string; // Text to highlight, ex: episode name
  imageUrl?: string;
  index: number;
  onPress: () => void;
  onLongPress?: () => void;
  watched?: boolean;
  onToggleWatched?: () => void;
  selected?: boolean;
}

const CARD_IMAGE_HEIGHT = 220; // Utilisé pour définir l'amplitude du balayage

export const HorusMediaCard: React.FC<HorusMediaCardProps> = ({ 
  title, 
  subtitle, 
  highlightText,
  imageUrl, 
  index, 
  onPress,
  onLongPress,
  watched = false,
  onToggleWatched,
  selected,
}) => {
  return (
    <HudAssemble style={styles.container} delay={Math.min(index, 12) * 30}>
      <Pressable 
        accessibilityRole={selected === undefined ? 'button' : 'checkbox'}
        accessibilityLabel={selected === undefined ? title : `Sélectionner ${title}`}
        accessibilityState={selected === undefined ? undefined : { checked: selected }}
        onPress={onPress} 
        onLongPress={onLongPress}
        style={({ pressed }) => [
          styles.pressableBlock, 
          pressed && styles.pressedStyle
        ]}
      >
        
        {/* -- Conteneur Visuel (Image + Scanner) -- */}
        <View style={styles.imageContainer}>
          {selected !== undefined && <Text style={styles.selectionMark}>{selected ? '☑' : '☐'}</Text>}
          {imageUrl ? (
            <Image source={{ uri: imageUrl }} style={styles.image} />
          ) : (
            <View style={styles.placeholder}>
               <Text style={styles.placeholderText}>NO DATA</Text>
            </View>
          )}

          {/* Calque Overlay pour accentuer le côté Interface Virtuelle */}
          <View style={styles.screenOverlay} pointerEvents="none" />

        </View>

        {/* -- Méta-données textuelles -- */}
        <View style={styles.infoContainer}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <View style={styles.subtitleRow}>
            {subtitle && (
               <Text style={styles.subtitle} numberOfLines={1}>
                 {subtitle.toUpperCase()}
               </Text>
            )}
            {highlightText && (
               <Text style={[styles.subtitle, styles.highlightText]} numberOfLines={2}>
                 {highlightText.toUpperCase()}
               </Text>
            )}
          </View>
        </View>

        {/* -- Encoches asymétriques Cyberpunk -- */}
        <View style={styles.notchTopRight} pointerEvents="none" />
        <View style={styles.notchBottomLeft} pointerEvents="none" />

      </Pressable>
      {onToggleWatched && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Marquer ${title} comme ${watched ? 'non vu' : 'vu'}`}
          accessibilityState={{ selected: watched }}
          onPress={onToggleWatched}
          style={[styles.watchStatus, watched && styles.watched]}
        >
          <Text style={styles.watchStatusText}>{watched ? '✓ Vu' : 'À voir'}</Text>
        </Pressable>
      )}
    </HudAssemble>
  );
};

const styles = hudStyles(() => ({
  selectionMark: { position: 'absolute', top: 8, left: 8, zIndex: 5, color: HUD.text, backgroundColor: HUD.cyanWash, fontFamily: FONT.mono, fontSize: 25, paddingHorizontal: 5 },
  watchStatus: { minHeight: 44, marginTop: 6, padding: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: HUD.panel, borderWidth: 1, borderColor: HUD.line },
  watched: { borderColor: HUD.cyan, backgroundColor: HUD.cyanWash },
  watchStatusText: { color: HUD.text, fontFamily: FONT.mono, fontSize: 13 },
  container: {
    width: '48%', // Assure l'affichage en 2 colonnes dans la Grid
    marginBottom: 15,
  },
  pressableBlock: {
    backgroundColor: HUD.panel, // Fond un poil plus clair que le fond global (#0B0F19)
    borderColor: HUD.line,
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
    // Aucun border-radius classique !
  },
  pressedStyle: {
    borderColor: HUD.cyan,
    transform: [{ translateX: 2 }],
  },
  imageContainer: {
    height: CARD_IMAGE_HEIGHT,
    width: '100%',
    position: 'relative',
    backgroundColor: HUD.line, 
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
    opacity: 0.85,
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: HUD.line,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderText: {
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 12,
    letterSpacing: 2,
  },
  screenOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: tint(0.03), // Teinte bleutée très subtile omniprésente
  },
  infoContainer: {
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: tint(0.15), // Ligne de séparation interne
    backgroundColor: HUD.panel,
  },
  title: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 13,
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  subtitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  subtitle: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 10,
    letterSpacing: 1.5,
    flex: 1,
  },
  highlightText: {
    color: HUD.cyan,
    textAlign: 'right',
  },
  // --- Encoches Graphiques Accent / Scan ---
  notchTopRight: {
     position: 'absolute',
     top: -1,
     left: -1,
     width: 12,
     height: 12,
     borderTopWidth: 2,
     borderLeftWidth: 2,
     borderColor: HUD.cyan,
     zIndex: 20,
  },
  notchBottomLeft: {
     position: 'absolute',
     bottom: -1,
     right: -1,
     width: 12,
     height: 12,
     borderBottomWidth: 2,
     borderRightWidth: 2,
     borderColor: HUD.cyan,
     zIndex: 20,
  }
}));
