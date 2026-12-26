import React, { useRef } from 'react';
import { HudModal } from './hud/Hud';
import { HUD, FONT, hudStyles, tint } from './hud/theme';
import { View, Text, Image, StyleSheet, Pressable, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { Bookmark, Check, Download } from 'lucide-react-native';
import { useUserStore, MediaItem } from '../store/useUserStore';
import { watchedMediaKey, type CatalogState } from '@horus/core';
import { CatalogSection } from './CatalogSection';

export interface HorusMediaDetailsOverlayProps {
  visible: boolean;
  onClose: () => void;
  media: MediaItem | null;
  onInitStream: () => void;
  onDownload?: () => void;
  isDownloading?: boolean;
  isDownloaded?: boolean;
  isLoading?: boolean;
  catalog?: CatalogState;
  playbackUnavailable?: boolean;
}


export const HorusMediaDetailsOverlay: React.FC<HorusMediaDetailsOverlayProps> = ({
  visible,
  onClose,
  media: currentMedia,
  onInitStream,
  onDownload,
  isDownloading = false,
  isDownloaded = false,
  isLoading = false,
  catalog = { status: 'none' },
  playbackUnavailable = false,
}) => {
  const toggleWishlist = useUserStore((state) => state.toggleWishlist);
  const wishlist = useUserStore((state) => state.wishlist);

  // App clears the media when closing: the last one stays on screen while
  // the panel disassembles.
  const lastMedia = useRef(currentMedia);
  if (currentMedia) lastMedia.current = currentMedia;
  const media = currentMedia ?? lastMedia.current;
  if (!media) return null;

  const isInWishlist = wishlist.some((item) => watchedMediaKey(item) === watchedMediaKey(media));

  return (
    <HudModal visible={visible} onRequestClose={onClose} align="fill">
      {/* 1. L'arrière-plan "Defocus" */}
      <View
        style={styles.overlay}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </View>

      {/* 2. Le Panel de Détails (Focus) */}
      <View style={styles.centerContainer} pointerEvents="box-none">

        {/* 3. Le panneau ; HudModal assure l’assemblage. */}
        <View
          style={styles.panel}
        >
          <View style={styles.notchTopLeft} pointerEvents="none" />
          <View style={styles.notchBottomRight} pointerEvents="none" />

          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            {media.imageUrl ? (
              <Image source={{ uri: media.imageUrl }} style={styles.image} />
            ) : (
              <View style={styles.imagePlaceholder}>
                <Text style={{ color: HUD.label, letterSpacing: 2 }}>NO SIGNAL</Text>
              </View>
            )}

            <Text style={styles.title} numberOfLines={2}>
              {media.title}
            </Text>

            <CatalogSection catalog={catalog} />

            {playbackUnavailable && (
              <Text style={styles.unavailable}>
                LECTURE INDISPONIBLE · Moviez ne propose plus ce titre pour le moment.
              </Text>
            )}

            <View style={styles.actionsContainer}>
              <TouchableOpacity
                style={styles.actionButton}
                activeOpacity={0.7}
                onPress={onInitStream}
                disabled={isLoading || playbackUnavailable}
              >
                {isLoading ? (
                  <ActivityIndicator size="small" color={HUD.cyan} />
                ) : (
                  <Text style={[styles.actionButtonText, playbackUnavailable && styles.actionButtonTextDisabled]}>
                    {playbackUnavailable ? 'NO SIGNAL' : 'INITIALIZE STREAM'}
                  </Text>
                )}
              </TouchableOpacity>

              {onDownload && (
                <TouchableOpacity
                  style={styles.downloadButton}
                  activeOpacity={0.7}
                  onPress={onDownload}
                  disabled={isLoading || isDownloading || isDownloaded}
                >
                  {isDownloaded ? (
                    <Check color={HUD.green} size={23} />
                  ) : (
                    <Download color={HUD.cyan} size={23} />
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[
                  styles.wishlistButton,
                  isInWishlist && styles.wishlistButtonActive
                ]}
                activeOpacity={0.7}
                onPress={() => toggleWishlist(media)}
              >
                <Bookmark
                  color={isInWishlist ? HUD.cyan : HUD.cyan}
                  fill={isInWishlist ? HUD.cyan : 'transparent'}
                  size={24}
                />
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </HudModal>
  );
};

const styles = hudStyles(() => ({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'transparent',
  },
  centerContainer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    zIndex: 10,
  },
  panel: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '92%',
    backgroundColor: HUD.panel,
    borderWidth: 1,
    borderColor: HUD.line,
    position: 'relative',
  },
  scroll: {
    flexGrow: 0,
  },
  content: {
    padding: 25,
    alignItems: 'center',
  },
  unavailable: {
    alignSelf: 'stretch',
    color: HUD.textDim,
    fontFamily: FONT.mono,
    fontSize: 12,
    letterSpacing: 0.5,
    lineHeight: 18,
    borderWidth: 1,
    borderColor: HUD.line,
    padding: 12,
    marginBottom: 16,
  },
  actionButtonTextDisabled: {
    color: HUD.label,
  },
  notchTopLeft: {
    position: 'absolute',
    top: -1,
    left: -1,
    width: 25,
    height: 25,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderColor: HUD.cyan,
    zIndex: 20,
  },
  notchBottomRight: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 25,
    height: 25,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderColor: HUD.cyan,
    zIndex: 20,
  },
  image: {
    width: 220,
    height: 330,
    resizeMode: 'cover',
    marginBottom: 20,
    borderColor: HUD.line,
    borderWidth: 1,
  },
  imagePlaceholder: {
    width: 220,
    height: 330,
    backgroundColor: HUD.line,
    marginBottom: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: HUD.line,
  },
  title: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 22,
    textAlign: 'center',
    letterSpacing: 0.5,
    marginBottom: 20,
  },
  actionsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    backgroundColor: tint(0.1),
    borderWidth: 1,
    borderColor: HUD.cyan,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 14,
    letterSpacing: 2,
  },
  wishlistButton: {
    width: 52,
    height: 52,
    borderWidth: 1,
    borderColor: HUD.cyan,
    backgroundColor: tint(0.05),
    justifyContent: 'center',
    alignItems: 'center',
  },
  downloadButton: {
    width: 52,
    height: 52,
    borderWidth: 1,
    borderColor: HUD.cyan,
    backgroundColor: tint(0.05),
    justifyContent: 'center',
    alignItems: 'center',
  },
  wishlistButtonActive: {
    borderColor: HUD.cyan,
    backgroundColor: tint(0.1),
  },
}));
