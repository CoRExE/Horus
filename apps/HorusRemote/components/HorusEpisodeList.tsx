import React, { useEffect, useState } from 'react';
import { HudModal } from './hud/Hud';
import { HUD, FONT, hudStyles, tint } from './hud/theme';
import { View, Text, StyleSheet, Pressable, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { Episode } from '@horus/core';
import { Check, Download } from 'lucide-react-native';

export interface HorusEpisodeListProps {
  visible: boolean;
  onClose: () => void;
  seasonKeys: string[];
  selectedSeason: string;
  onSelectSeason: (season: string) => void;
  episodes: Episode[];
  allEpisodes?: Episode[];
  onDownloadEpisodes?: (episodes: Episode[], language: string) => void;
  isExtracting: boolean;
  onPlayEpisode: (episode: Episode) => void;
  onDownloadEpisode?: (episode: Episode) => void;
  downloadedEpisodeIds?: string[];
  downloadingEpisodeId?: string | null;
  isLoading?: boolean;
}

const COLOR_OVERLAY = 'rgba(11, 15, 25, 0.75)';

export const HorusEpisodeList: React.FC<HorusEpisodeListProps> = ({
  visible,
  onClose,
  seasonKeys,
  selectedSeason,
  onSelectSeason,
  episodes,
  allEpisodes = episodes,
  onDownloadEpisodes,
  isExtracting,
  onPlayEpisode,
  onDownloadEpisode,
  downloadedEpisodeIds = [],
  downloadingEpisodeId,
  isLoading = false,
}) => {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [language, setLanguage] = useState('VF');
  useEffect(() => {
    if (!visible) { setSelecting(false); setSelected([]); }
  }, [visible]);
  const toggleEpisode = (episode: Episode) => setSelected(current => current.includes(episode.id)
    ? current.filter(id => id !== episode.id) : [...current, episode.id]);
  return (
    <HudModal visible={visible} onRequestClose={onClose} align="fill">
      <View style={styles.container}>
        {/* Arrière-plan touchable pour fermer */}
        <Pressable style={styles.overlay} onPress={onClose} />

        {/* Conteneur principal façon BottomSheet cyber */}
        <View style={styles.bottomSheet}>
          {/* Encoches Supérieures */}
          <View style={styles.notchTopLeft} pointerEvents="none" />
          <View style={styles.notchTopRight} pointerEvents="none" />

          {/* Wrapper du contenu principal */}
          <View style={styles.content}>
            <View style={styles.header}>
              <View style={styles.titleWrapper}>
                  <View style={styles.statusDot} />
                  <Text style={styles.title}>DATABANKS / EPISODES</Text>
              </View>
              <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
                <Text style={styles.closeBtnText}>✕</Text>
              </TouchableOpacity>
            </View>

            {/* Sélecteur de Saisons */}
            {seasonKeys.length > 1 && (
              <View style={styles.seasonsContainer}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 20 }}>
                  {seasonKeys.map((season) => {
                    const isActive = season === selectedSeason;
                    return (
                      <TouchableOpacity
                        key={season}
                        style={[styles.seasonTab, isActive && styles.seasonTabActive]}
                        onPress={() => onSelectSeason(season)}
                      >
                        <Text style={[styles.seasonTabText, isActive && styles.seasonTabTextActive]}>
                          {season}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {onDownloadEpisodes && <View style={styles.batchControls}>
              {!selecting ? <TouchableOpacity accessibilityRole="button" disabled={isLoading || isExtracting || !!downloadingEpisodeId}
                onPress={() => setSelecting(true)} style={styles.batchButton}>
                <Text style={styles.batchText}>Télécharger plusieurs épisodes</Text>
              </TouchableOpacity> : <>
                <Text style={styles.batchText}>Langue des téléchargements</Text>
                <View style={styles.batchRow}>{['VF', 'VOSTFR', 'VO'].map(value => <TouchableOpacity key={value}
                  accessibilityRole="radio" accessibilityState={{ selected: language === value }}
                  onPress={() => setLanguage(value)} style={[styles.batchButton, language === value && styles.seasonTabActive]}>
                  <Text style={styles.batchText}>{value}</Text>
                </TouchableOpacity>)}</View>
                <View style={styles.batchRow}>
                  <TouchableOpacity accessibilityRole="button" style={styles.batchButton}
                    onPress={() => setSelected(current => [...new Set([...current, ...episodes.map(episode => episode.id)])])}>
                    <Text style={styles.batchText}>Toute la saison</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" style={styles.batchButton} onPress={() => setSelected([])}>
                    <Text style={styles.batchText}>Tout désélectionner</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.batchRow}>
                  <TouchableOpacity accessibilityRole="button" style={[styles.batchButton, !selected.length && { opacity: 0.4 }]}
                    disabled={!selected.length || !!downloadingEpisodeId || isExtracting}
                    onPress={() => { onDownloadEpisodes(allEpisodes.filter(episode => selected.includes(episode.id)), language); setSelected([]); setSelecting(false); }}>
                    <Text style={styles.batchText}>Télécharger ({selected.length})</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" style={styles.batchButton} onPress={() => { setSelecting(false); setSelected([]); }}>
                    <Text style={styles.batchText}>Annuler</Text>
                  </TouchableOpacity>
                </View>
                <Text style={styles.batchHint}>Dans l’ordre des épisodes. Les épisodes déjà présents dans cette langue sont ignorés ; une langue absente est signalée.</Text>
              </>}
            </View>}

            {/* Liste des Épisodes avec Staggered Animation */}
            <ScrollView style={styles.episodesList} contentContainerStyle={{ paddingBottom: 40, paddingTop: 10 }}>
              {episodes.map((ep, idx) => {
                let displayTitle = ep.title || `Épisode ${ep.number}`;
                if (displayTitle.includes(' - ')) {
                  displayTitle = displayTitle.split(' - ')[1] || displayTitle;
                }

                return (
                  <View
                    key={ep.id + idx}
                  >
                    <View style={styles.episodeCard}>
                      <TouchableOpacity
                        style={styles.episodePlayArea}
                        onPress={() => selecting ? toggleEpisode(ep) : onPlayEpisode(ep)}
                        accessibilityRole={selecting ? "checkbox" : "button"}
                        accessibilityState={selecting ? { checked: selected.includes(ep.id) } : undefined}
                        accessibilityLabel={displayTitle}
                        disabled={isExtracting}
                        activeOpacity={0.7}
                      >
                        <View style={styles.episodeIndexBox}>
                          <Text style={styles.episodeIndexText}>
                            EP.{String(idx + 1).padStart(2, '0')}
                          </Text>
                        </View>
                        <View style={styles.episodeInfo}>
                          <Text style={styles.episodeTitle} numberOfLines={2}>
                            {displayTitle}
                          </Text>
                        </View>
                        <View style={styles.playAction}>
                          {selecting ? (
                            <Text style={styles.playIconText}>{selected.includes(ep.id) ? '☑' : '☐'}</Text>
                          ) : isExtracting ? (
                            <ActivityIndicator size="small" color={HUD.cyan} />
                          ) : (
                            <Text style={styles.playIconText}>▶</Text>
                          )}
                        </View>
                      </TouchableOpacity>
                      {onDownloadEpisode && !selecting && (
                        <TouchableOpacity
                          style={styles.downloadAction}
                          onPress={() => onDownloadEpisode(ep)}
                          disabled={Boolean(downloadingEpisodeId) || downloadedEpisodeIds.includes(ep.id)}
                        >
                          {downloadingEpisodeId === ep.id ? (
                            <ActivityIndicator size="small" color={HUD.cyan} />
                          ) : downloadedEpisodeIds.includes(ep.id) ? (
                            <Check color={HUD.green} size={20} />
                          ) : (
                            <Download color={HUD.cyan} size={20} />
                          )}
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })}

              {isLoading && (
                <View style={styles.emptyContainer}>
                  <ActivityIndicator size="large" color={HUD.cyan} />
                  <Text style={styles.emptyText}>LOADING DATABANK…</Text>
                </View>
              )}

              {!isLoading && episodes.length === 0 && (
                <View style={styles.emptyContainer}>
                  <Text style={styles.emptyText}>NO DATA FOUND IN THIS BANK</Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </View>
    </HudModal>
  );
};

const styles = hudStyles(() => ({
  batchControls: { gap: 6, marginBottom: 8 },
  batchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  batchButton: { borderWidth: 1, borderColor: HUD.label, paddingHorizontal: 12, paddingVertical: 8 },
  batchText: { color: HUD.text, fontFamily: FONT.mono, fontSize: 13 },
  batchHint: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 11 },
  container: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
  },
  bottomSheet: {
    height: '75%',
    backgroundColor: HUD.panel,
    borderTopWidth: 2,
    borderColor: HUD.cyan,
    position: 'relative',
    shadowColor: HUD.cyan,
    shadowOffset: { width: 0, height: -5 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  // --- Encoches Graphiques Supérieures ---
  notchTopLeft: {
     position: 'absolute',
     top: -2,
     left: -2,
     width: 15,
     height: 15,
     borderTopWidth: 3,
     borderLeftWidth: 3,
     borderColor: HUD.cyan,
     zIndex: 20,
  },
  notchTopRight: {
     position: 'absolute',
     top: -2,
     right: -2,
     width: 15,
     height: 15,
     borderTopWidth: 3,
     borderRightWidth: 3,
     borderColor: HUD.cyan,
     zIndex: 20,
  },
  // --- Header ---
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  titleWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
  },
  statusDot: {
      width: 8,
      height: 8,
      backgroundColor: HUD.cyan,
      marginRight: 10,
      shadowColor: HUD.cyan,
      shadowOpacity: 0.8,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 0 },
  },
  title: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 18,
    letterSpacing: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderWidth: 1,
    borderColor: HUD.line,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: HUD.bg,
  },
  closeBtnText: {
    color: HUD.textDim,
    fontFamily: FONT.mono,
    fontSize: 16,
  },
  // --- Saisons ---
  seasonsContainer: {
    marginBottom: 15,
  },
  seasonTab: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: HUD.bg,
    borderWidth: 1,
    borderColor: HUD.line,
    marginRight: 12,
  },
  seasonTabActive: {
    borderColor: HUD.cyan,
    backgroundColor: tint(0.05),
  },
  seasonTabText: {
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 12,
    letterSpacing: 1,
  },
  seasonTabTextActive: {
    color: HUD.cyan,
  },
  // --- Episodes ---
  episodesList: {
    flex: 1,
  },
  episodeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: HUD.bg,
    borderLeftWidth: 2,
    borderColor: HUD.cyan,
    marginBottom: 12,
    padding: 8,
  },
  episodePlayArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
  },
  episodeIndexBox: {
    backgroundColor: tint(0.1),
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginRight: 12,
  },
  episodeIndexText: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 10,
    letterSpacing: 1,
  },
  episodeInfo: {
    flex: 1,
    paddingRight: 10,
  },
  episodeTitle: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 14,
  },
  playAction: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playIconText: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 14,
  },
  downloadAction: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderLeftWidth: 1,
    borderLeftColor: HUD.line,
  },
  emptyContainer: {
    marginTop: 40,
    alignItems: 'center',
  },
  emptyText: {
    color: HUD.label,
    letterSpacing: 2,
    fontFamily: FONT.mono,
  }
}));
