import React from 'react';
import { View, Text, Image, StyleSheet, Modal, Pressable, TouchableOpacity, ActivityIndicator, ScrollView } from 'react-native';
import { MotiView } from 'moti';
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

const COLOR_OVERLAY = 'rgba(11, 15, 25, 0.85)';
const COLOR_PANEL = '#131A2A';
const COLOR_BORDER = '#1E293B';
const COLOR_ACCENT_CYAN = '#00FFFF';
const COLOR_ACCENT_PURPLE = '#8B5CF6';
const COLOR_TEXT = '#F8FAFC';

export const HorusMediaDetailsOverlay: React.FC<HorusMediaDetailsOverlayProps> = ({
  visible,
  onClose,
  media,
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

  // Sécurité si media est indéfini
  if (!media) return null;

  const isInWishlist = wishlist.some((item) => watchedMediaKey(item) === watchedMediaKey(media));

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="none" // On court-circuite l'animation native
      onRequestClose={onClose}
    >
      {/* 1. L'arrière-plan "Defocus" */}
      <MotiView
        style={styles.overlay}
        from={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ type: 'timing', duration: 150 }}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </MotiView>

      {/* 2. Le Panel de Détails (Focus) */}
      <View style={styles.centerContainer} pointerEvents="box-none">

        {/* 3. Transition rapide et fluide sur le Panel */}
        <MotiView
          style={styles.panel}
          from={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{
            type: 'timing',
            duration: 150,
          }}
        >
          <View style={styles.notchTopLeft} pointerEvents="none" />
          <View style={styles.notchBottomRight} pointerEvents="none" />

          <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
            {media.imageUrl ? (
              <Image source={{ uri: media.imageUrl }} style={styles.image} />
            ) : (
              <View style={styles.imagePlaceholder}>
                <Text style={{ color: '#475569', letterSpacing: 2 }}>NO SIGNAL</Text>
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
                  <ActivityIndicator size="small" color={COLOR_ACCENT_CYAN} />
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
                    <Check color="#10B981" size={23} />
                  ) : (
                    <Download color={COLOR_ACCENT_CYAN} size={23} />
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
                  color={isInWishlist ? COLOR_ACCENT_PURPLE : COLOR_ACCENT_CYAN}
                  fill={isInWishlist ? COLOR_ACCENT_PURPLE : 'transparent'}
                  size={24}
                />
              </TouchableOpacity>
            </View>
          </ScrollView>
        </MotiView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: COLOR_OVERLAY,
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
    backgroundColor: COLOR_PANEL,
    borderWidth: 1,
    borderColor: COLOR_BORDER,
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
    color: '#94A3B8',
    fontSize: 12,
    letterSpacing: 0.5,
    lineHeight: 18,
    borderWidth: 1,
    borderColor: COLOR_BORDER,
    padding: 12,
    marginBottom: 16,
  },
  actionButtonTextDisabled: {
    color: '#64748B',
  },
  notchTopLeft: {
    position: 'absolute',
    top: -1,
    left: -1,
    width: 25,
    height: 25,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderColor: COLOR_ACCENT_CYAN,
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
    borderColor: COLOR_ACCENT_CYAN,
    zIndex: 20,
  },
  image: {
    width: 220,
    height: 330,
    resizeMode: 'cover',
    marginBottom: 20,
    borderColor: COLOR_BORDER,
    borderWidth: 1,
  },
  imagePlaceholder: {
    width: 220,
    height: 330,
    backgroundColor: '#1E293B',
    marginBottom: 20,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLOR_BORDER,
  },
  title: {
    color: COLOR_TEXT,
    fontSize: 22,
    fontWeight: 'bold',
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
    backgroundColor: 'rgba(139, 92, 246, 0.1)',
    borderWidth: 1,
    borderColor: COLOR_ACCENT_PURPLE,
    paddingVertical: 16,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonText: {
    color: COLOR_ACCENT_PURPLE,
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 2,
  },
  wishlistButton: {
    width: 52,
    height: 52,
    borderWidth: 1,
    borderColor: COLOR_ACCENT_CYAN,
    backgroundColor: 'rgba(0, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  downloadButton: {
    width: 52,
    height: 52,
    borderWidth: 1,
    borderColor: COLOR_ACCENT_CYAN,
    backgroundColor: 'rgba(0, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  wishlistButtonActive: {
    borderColor: COLOR_ACCENT_PURPLE,
    backgroundColor: 'rgba(139, 92, 246, 0.1)',
  },
});
