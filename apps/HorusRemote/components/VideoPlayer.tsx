import React, { useCallback, useState, useEffect, useRef } from 'react';
import { HUD, FONT, hudStyles } from './hud/theme';
import { View, TouchableOpacity, Text, StyleSheet, StatusBar, Platform, ScrollView, AppState } from 'react-native';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { hideAndroidNavigation } from '../services/immersiveNavigation';
import { chooseAudioTrack, Stream, wantedAudioLanguage } from '@horus/core';
import LocalVideoProxy from '../modules/local-video-proxy/src/LocalVideoProxyModule';
import { trackPlaybackHistory } from '../services/playbackHistory';

interface VideoPlayerProps {
  stream: Stream;
  onClose: () => void;
  onError?: () => void;
  errorActionLabel?: string;
  onPlaybackStarted?: () => void;
  resumeAt?: number;
  onPlaybackProgress?: (position: number, duration: number) => void;
}

export default function VideoPlayer({
  stream,
  onClose,
  onError,
  errorActionLabel = 'Essayer un autre serveur',
  onPlaybackStarted,
  resumeAt = 0,
  onPlaybackProgress,
}: VideoPlayerProps) {
  const [hasError, setHasError] = useState(false);
  const [errorDetails, setErrorDetails] = useState('');
  const [areErrorDetailsVisible, setAreErrorDetailsVisible] = useState(false);
  const historyCallbacks = useRef({ onPlaybackStarted, onPlaybackProgress });
  historyCallbacks.current = { onPlaybackStarted, onPlaybackProgress };
  const resumeAtRef = useRef(resumeAt);

  useEffect(() => {
    hideAndroidNavigation();
    // Horus stays immersive after closing a video; do not reveal Android buttons.
    return hideAndroidNavigation;
  }, []);

  const videoSource: VideoSource = {
    uri: stream.url,
    headers: stream.headers,
    contentType: stream.format === 'hls' ? 'hls' : 'progressive',
  };

  const player = useVideoPlayer(videoSource, (p) => {
    p.play();
  });

  useEffect(() => {
    const tracker = trackPlaybackHistory(player, {
      resumeAt: stream.seekable === false ? 0 : resumeAtRef.current,
      started: () => historyCallbacks.current.onPlaybackStarted?.(),
      progress: (position, duration) => historyCallbacks.current.onPlaybackProgress?.(position, duration),
    });
    const appState = AppState.addEventListener('change', state => { if (state !== 'active') tracker.flush(); });
    return () => { appState.remove(); tracker.dispose(); };
  }, [player]);

  // Multi-language HLS often marks English as default: follow the chosen version.
  useEffect(() => {
    const wanted = stream.format === 'hls' ? wantedAudioLanguage(stream.language) : null;
    if (!wanted) return;
    let applied = false;
    const apply = (tracks: typeof player.availableAudioTracks) => {
      if (applied || tracks.length < 2) return;
      const index = chooseAudioTrack(tracks.map(track => track.language), wanted);
      applied = true;
      if (index >= 0 && player.audioTrack?.language !== tracks[index].language) player.audioTrack = tracks[index];
    };
    apply(player.availableAudioTracks);
    const subscription = player.addListener('availableAudioTracksChange', ({ availableAudioTracks }) =>
      apply(availableAudioTracks));
    return () => subscription.remove();
  }, [player, stream.format, stream.language]);

  useEffect(() => {
    const statusSubscription = player.addListener('statusChange', (newStatus) => {
      if (newStatus.status === 'error') {
        void (async () => {
          const message = newStatus.error?.message?.trim() ||
            'Le lecteur natif n’a fourni aucun détail supplémentaire.';
          const proxyError = stream.server.startsWith('Proxy local')
            ? await LocalVideoProxy.getLastError().catch(() => null)
            : null;
          let sourceHost = 'inconnu';
          try {
            sourceHost = new URL(stream.url).hostname;
          } catch {
            // The native error remains useful even if the source URI is malformed.
          }
          // Same prefix as DECOY_PLAYLIST_ERROR in the native proxy: say it first, plainly.
          const decoy = proxyError?.match(/La source a envoyé un faux flux[^(]*/)?.[0].trim();
          const details = [
            decoy || null,
            `Erreur native : ${message}`,
            proxyError ? `Erreur du proxy : ${proxyError}` : null,
            `Serveur : ${stream.server}`,
            `Langue : ${stream.language}`,
            `Format : ${stream.format || 'détection automatique'}`,
            `Hôte : ${sourceHost}`,
          ].filter((detail): detail is string => Boolean(detail)).join('\n');
          console.error('[VideoPlayer] Playback error', {
            server: stream.server,
            language: stream.language,
            format: stream.format,
            sourceHost,
            message,
            proxyError,
          });
          setErrorDetails(details);
          setHasError(true);
        })();
      }
    });
    return () => {
      statusSubscription.remove();
    };
  }, [player, stream.format, stream.language, stream.server]);

  const handleClose = useCallback(() => {
    player.pause();
    onClose();
  }, [player, onClose]);

  const handleTryNext = useCallback(() => {
    player.pause();
    if (onError) onError();
  }, [player, onError]);

  return (
    <View style={styles.container}>
      <StatusBar hidden />

      {/* Video */}
      <VideoView
        player={player}
        style={styles.video}
        fullscreenOptions={{ enable: true }}
        onFullscreenEnter={hideAndroidNavigation}
        onFullscreenExit={hideAndroidNavigation}
        allowsPictureInPicture
        nativeControls
      />

      {/* Overlay Header - Uniquement visible si pas d'erreur */}
      {!hasError && (
        <View style={styles.overlay}>
          <TouchableOpacity onPress={handleClose} style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>✕</Text>
          </TouchableOpacity>
          <View style={styles.streamInfo}>
            <Text style={styles.serverText}>{stream.server}</Text>
            {stream.quality !== 'auto' && stream.quality !== 'unknown' && (
              <View style={styles.qualityBadge}>
                <Text style={styles.qualityText}>{stream.quality}</Text>
              </View>
            )}
          </View>
        </View>
      )}

      {/* Error Overlay */}
      {hasError && (
        <View style={styles.errorOverlay}>
          <Text style={styles.errorEmoji}>⚠️</Text>
          <Text style={styles.errorTitle}>Impossible de lire ce flux</Text>
          <Text style={styles.errorSubtitle}>Le serveur {stream.server} n'a pas répondu correctement.</Text>
          <TouchableOpacity
            onPress={() => setAreErrorDetailsVisible(visible => !visible)}
            style={styles.errorDetailsButton}
          >
            <Text style={styles.errorDetailsButtonText}>
              {areErrorDetailsVisible ? 'Masquer le détail' : 'Voir le détail de l’erreur'}
            </Text>
          </TouchableOpacity>
          {areErrorDetailsVisible && (
            <ScrollView
              style={styles.errorDetailsPanel}
              contentContainerStyle={styles.errorDetailsContent}
            >
              <Text selectable style={styles.errorDetailsText}>
                {errorDetails}
              </Text>
            </ScrollView>
          )}
          <View style={styles.errorButtons}>
            {onError && (
              <TouchableOpacity onPress={handleTryNext} style={styles.tryNextBtn}>
                <Text style={styles.tryNextBtnText}>{errorActionLabel}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={handleClose} style={styles.errorCloseBtn}>
              <Text style={styles.errorCloseBtnText}>Fermer</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = hudStyles(() => ({
  container: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 50,
    paddingHorizontal: 20,
    paddingBottom: 15,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
  },
  closeBtn: {
    width: 40,
    height: 40,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeBtnText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 18,
  },
  streamInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  serverText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontFamily: FONT.mono,
    fontSize: 14,
  },
  qualityBadge: {
    backgroundColor: HUD.cyan,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  qualityText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 12,
  },
  // Error overlay
  errorOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  errorEmoji: {
    fontFamily: FONT.mono,
    fontSize: 48,
    marginBottom: 16,
  },
  errorTitle: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 20,
    textAlign: 'center',
    marginBottom: 8,
  },
  errorSubtitle: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontFamily: FONT.mono,
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 20,
  },
  errorDetailsButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  errorDetailsButtonText: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 14,
    textDecorationLine: 'underline',
  },
  errorDetailsPanel: {
    width: '100%',
    maxHeight: 160,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(167, 139, 250, 0.35)',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
  },
  errorDetailsContent: {
    flexGrow: 1,
  },
  errorDetailsText: {
    color: HUD.text,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: Platform.select({ android: 'monospace' }),
  },
  errorButtons: {
    gap: 12,
    width: '100%',
  },
  tryNextBtn: {
    backgroundColor: HUD.cyan,
    paddingVertical: 14,
    alignItems: 'center',
  },
  tryNextBtnText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
  },
  errorCloseBtn: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingVertical: 14,
    alignItems: 'center',
  },
  errorCloseBtnText: {
    color: 'rgba(255, 255, 255, 0.7)',
    fontFamily: FONT.mono,
    fontSize: 16,
  },
}));
