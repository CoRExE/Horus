import { StatusBar } from 'expo-status-bar';
import { HudModal } from './components/hud/Hud';
import { useFonts } from 'expo-font';
import { ShareTechMono_400Regular } from '@expo-google-fonts/share-tech-mono/400Regular';
import { Orbitron_700Bold } from '@expo-google-fonts/orbitron/700Bold';
import { HUD, FONT, hudStyles, tint, applyAccent } from './components/hud/theme';
import { StyleSheet, Text, View, ScrollView, Image, TouchableOpacity, Platform, PermissionsAndroid, ActivityIndicator, Modal, Linking, Alert, AppState } from 'react-native';
import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useImmersiveNavigation } from './services/immersiveNavigation';
import { runDownloadBatch } from './services/downloadBatch';
import { isEpisodeOffline, offlineItemFromTvCache } from './services/tvOfflineKeep';
import { historyMediaKey, historyResumeAt, resumeHistoryOnRemote } from './services/history';
import { HorusHistory } from './components/HorusHistory';

// Imports de notre librairie locale @horus/core
import { AnimeSamaProvider, MoviezProvider, SearchResult, CatalogState, catalogTmdbId, fetchCatalogDetails, Episode, Stream, ProviderId, HorusProvider, formatRemoteMediaTitle, groupLibraryMedia, watchedMediaKey, groupStreamsByLanguage, inferStreamFormat, isVidzyEpisodeForMedia, normalizeStreamLanguage, pickStreamLanguage, selectPlaybackDuration, sortStreamLanguages, sortStreamsForRemotePlayback } from '@horus/core';

import VideoPlayer from './components/VideoPlayer';
import { HorusBootSequence } from './components/HorusBootSequence';
import { HorusHeader } from './components/HorusHeader';
import { HorusMediaCard } from './components/HorusMediaCard';
import { HorusMediaDetailsOverlay } from './components/HorusMediaDetailsOverlay';
import { HorusEpisodeList } from './components/HorusEpisodeList';
import { MediaItem, OfflineMediaItem, useUserStore } from './store/useUserStore';
import {
  CastContext,
  MediaPlayerIdleReason,
  MediaPlayerState,
  RemoteMediaClient,
  useCastSession,
} from 'react-native-google-cast';
import { CastController } from './components/CastController';
import { RemoteCacheQuality, RemoteDeliveryMode, UnifiedCastModal } from './components/UnifiedCastModal';
import { DisconnectModal } from './components/DisconnectModal';
import { useReleaseUpdates } from './hooks/useReleaseUpdates';
import { ReleaseSettings, ReleaseUpdateBanner } from './components/ReleaseUpdates';
import { DlnaDevice } from './hooks/useDlnaDiscovery';
import { dlnaController } from './services/dlnaController';
import { createDlnaPositionFilter } from './services/dlnaPosition';
import LocalVideoProxy from './modules/local-video-proxy/src/LocalVideoProxyModule';
import { CacheProgressEvent } from './modules/local-video-proxy/src/LocalVideoProxy.types';

// Instanciation des providers de Scraping
const animeSama = new AnimeSamaProvider();
const REMOTE_CACHE_CANCELLED = 'REMOTE_CACHE_CANCELLED';
const CAST_START_TIMEOUT_MS = 20_000;

type MediaSection = 'anime' | 'film_series' | 'wishlist' | 'history' | 'downloads';

const waitForChromecastPlayback = (
  client: RemoteMediaClient,
  contentUrl: string,
  loadMedia: () => Promise<void>
) => new Promise<void>((resolve, reject) => {
  let settled = false;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let subscription: { remove: () => void } | undefined;

  const finish = (error?: Error) => {
    if (settled) return;
    settled = true;
    if (timeout) clearTimeout(timeout);
    subscription?.remove();
    if (error) reject(error);
    else resolve();
  };

  subscription = client.onMediaStatusUpdated(status => {
    if (status?.mediaInfo?.contentUrl !== contentUrl) return;
    if (status.playerState === MediaPlayerState.PLAYING) {
      finish();
    } else if (
      status.playerState === MediaPlayerState.IDLE &&
      status.idleReason === MediaPlayerIdleReason.ERROR
    ) {
      finish(new Error('Chromecast could not start this stream'));
    }
  });

  timeout = setTimeout(
    () => finish(new Error('Chromecast playback start timed out')),
    CAST_START_TIMEOUT_MS
  );

  void loadMedia()
    .then(() => client.requestStatus())
    .catch(error => finish(error instanceof Error ? error : new Error(String(error))));
});

const formatByteCount = (bytes: number) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 Mo';
  const megabytes = bytes / (1024 * 1024);
  if (megabytes < 1024) return `${megabytes.toFixed(megabytes < 10 ? 1 : 0)} Mo`;
  return `${(megabytes / 1024).toFixed(1)} Go`;
};

const isRemoteCacheCancellation = (error: unknown) =>
  error instanceof Error && error.message === REMOTE_CACHE_CANCELLED;

const verifyOfflineTvStream = async (url: string) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5_000);
  try {
    const response = await fetch(url, {
      headers: { Range: 'bytes=0-4095' },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`Le serveur hors ligne a répondu HTTP ${response.status}`);
    }
    const firstBytes = await response.arrayBuffer();
    if (firstBytes.byteLength === 0) {
      throw new Error('Le serveur hors ligne a renvoyé un fichier vide');
    }
  } finally {
    clearTimeout(timeout);
  }
};

const requestTvStreamingNotificationPermission = async () => {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;

  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return;

  await PermissionsAndroid.request(permission, {
    title: 'Notification de diffusion TV',
    message:
      'Horus affiche une notification pendant la diffusion afin qu’Android maintienne le serveur vidéo actif lorsque le téléphone est verrouillé.',
    buttonPositive: 'Autoriser',
    buttonNegative: 'Pas maintenant',
  });
};

const inferProviderId = (media: {
  id: string | number;
  type: SearchResult['type'];
  providerId?: ProviderId;
}): ProviderId => {
  if (media.providerId) return media.providerId;

  const id = String(media.id);
  if (id.includes('catalogue')) return 'anime-sama';
  if (media.type !== 'anime' && /^\d+$/.test(id)) return 'french-stream';
  return 'all-anime';
};

const toSearchResult = (media: MediaItem): SearchResult => ({
  id: String(media.id),
  title: media.title,
  coverUrl: media.imageUrl,
  type: media.type,
  providerId: inferProviderId(media),
});

interface PlaybackContext {
  media: SearchResult;
  episode: Episode;
  episodeQueue: Episode[];
  title: string;
  imageUrl: string;
  offlineMediaId?: string;
}

interface RemotePlaybackSession extends PlaybackContext {
  language: string;
  canSeek: boolean;
  usesCachedMedia: boolean;
  durationSeconds?: number;
  playbackNotice?: string;
}

export default function App() {
  const updates = useReleaseUpdates();
  const apiUrl = useUserStore(state => state.apiUrl);
  // The TMDB catalogue keeps its historical "vidzy" id; Moviez now plays it.
  const vidzy = useMemo(() => new MoviezProvider({ catalogApiUrl: apiUrl }), [apiUrl]);
  const [settingsVisible, setSettingsVisible] = useState(false);
  const [isBooting, setIsBooting] = useState(true);
  const [fontsLoaded, fontError] = useFonts({ ShareTechMono_400Regular, Orbitron_700Bold });
  const finishBoot = useCallback(() => setIsBooting(false), []);
  const [storeReady, setStoreReady] = useState(() => useUserStore.persist.hasHydrated());
  useEffect(() => {
    if (useUserStore.persist.hasHydrated()) setStoreReady(true);
    return useUserStore.persist.onFinishHydration(() => setStoreReady(true));
  }, []);
  // The chosen main colour is applied before the children render; the main
  // tree is remounted under its key so every screen picks it up.
  const accent = useUserStore(state => state.accent);
  applyAccent(accent);
  const [mediaType, setMediaType] = useState<MediaSection>('anime');
  const [search, setSearch] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);

  const wishlist = useUserStore(state => state.wishlist);
  const watchedMedia = useUserStore(state => state.watchedMedia);
  const toggleWatched = useUserStore(state => state.toggleWatched);
  const history = useUserStore(state => state.history);
  const offlineMedia = useUserStore(state => state.offlineMedia);
  const addToHistory = useUserStore(state => state.addToHistory);
  const updateHistoryProgress = useUserStore(state => state.updateHistoryProgress);
  const removeFromHistory = useUserStore(state => state.removeFromHistory);
  const addOfflineMedia = useUserStore(state => state.addOfflineMedia);
  const removeOfflineMediaFromStore = useUserStore(state => state.removeOfflineMedia);
  const setPendingOfflineDownload = useUserStore(state => state.setPendingOfflineDownload);

  // Modal State pour voir les épisodes d'un média cliqué
  const [selectedMedia, setSelectedMedia] = useState<SearchResult | null>(null);
  const [catalog, setCatalog] = useState<CatalogState>({ status: 'none' });
  // Moviez, the only film/series source, can vanish: its failures then mean
  // "no playback" while the TMDB page stays available.
  const [playbackUnavailable, setPlaybackUnavailable] = useState(false);
  const [episodes, setEpisodes] = useState<Episode[]>([]);
  const [isLoadingEpisodes, setIsLoadingEpisodes] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<string>('');
  const [isEpisodeListVisible, setIsEpisodeListVisible] = useState(false);

  // Video Player State
  const [allStreams, setAllStreams] = useState<Stream[]>([]);
  const [currentStreamIndex, setCurrentStreamIndex] = useState(0);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isLangModalVisible, setIsLangModalVisible] = useState(false);
  // Version checked in the language sheet; the preferred one when it opens.
  const [checkedLanguage, setCheckedLanguage] = useState<string>();
  const preferredLanguage = useUserStore(state => state.preferredLanguage);
  const [availableLanguages, setAvailableLanguages] = useState<Record<string, Stream[]>>({});
  useEffect(() => {
    if (isLangModalVisible) setCheckedLanguage(pickStreamLanguage(Object.keys(availableLanguages), preferredLanguage));
  }, [isLangModalVisible, availableLanguages, preferredLanguage]);

  // Cast State
  const castSession = useCastSession();
  const [isCastRemoteVisible, setIsCastRemoteVisible] = useState(false);
  const [pendingCastInfo, setPendingCastInfo] = useState<{title: string, imageUrl: string} | null>(null);
  const [pendingPlayback, setPendingPlayback] = useState<PlaybackContext | null>(null);
  const [localPlayback, setLocalPlayback] = useState<PlaybackContext | null>(null);
  const [remotePlayback, setRemotePlayback] = useState<RemotePlaybackSession | null>(null);
  const [isChangingRemoteEpisode, setIsChangingRemoteEpisode] = useState(false);

  // Unified Cast Modal State
  const [isUnifiedCastModalVisible, setIsUnifiedCastModalVisible] = useState(false);
  const [isDisconnectModalVisible, setIsDisconnectModalVisible] = useState(false);
  const [activeDlnaDevice, setActiveDlnaDevice] = useState<DlnaDevice | null>(null);
  const [isTvModeEnabled, setIsTvModeEnabled] = useState(false);
  const [remoteDeliveryMode, setRemoteDeliveryMode] = useState<RemoteDeliveryMode>('direct');
  const [remoteCacheQuality, setRemoteCacheQuality] = useState<RemoteCacheQuality>(720);
  const [isCachingMedia, setIsCachingMedia] = useState(false);
  const [downloadingEpisodeId, setDownloadingEpisodeId] = useState<string | null>(null);
  const [cacheProgress, setCacheProgress] = useState<CacheProgressEvent>({
    bytesDownloaded: 0,
  });
  const [offlineBatch, setOfflineBatch] = useState<{ title: string; index: number; total: number; language: string } | null>(null);
  const offlineBatchRef = useRef<{ cancelled: boolean } | null>(null);
  const offlineMountedRef = useRef(true);
  useEffect(() => {
    offlineMountedRef.current = true;
    return () => {
      offlineMountedRef.current = false;
      if (offlineBatchRef.current) offlineBatchRef.current.cancelled = true;
    };
  }, []);
  const cacheCancelledRef = useRef(false);
  const lastCacheProgressAtRef = useRef(0);
  const notificationCommandInFlightRef = useRef(false);
  const searchRequestIdRef = useRef(0);
  const mediaRequestIdRef = useRef(0);
  const localPlaybackUsesProxyRef = useRef(false);
  const cacheOperationRef = useRef<string | null>(null);
  const remoteCleanupInFlightRef = useRef(false);
  const isExitingRef = useRef(false);

  const recordPlaybackInHistory = (context: PlaybackContext) => {
    const historyEpisode = { lastEpisode: context.episode };
    addToHistory({
      id: context.media.id,
      title: context.media.title,
      imageUrl: context.media.coverUrl || '',
      type: context.media.type,
      providerId: context.media.providerId,
    }, historyEpisode);
  };

  const stopProxyAndClearCache = async (cancelActiveCache = false) => {
    if (cancelActiveCache) {
      await LocalVideoProxy.cancelCache().catch(console.error);
    }
    await LocalVideoProxy.stopServer().catch(console.error);
    await LocalVideoProxy.clearCache().catch(console.error);
  };

  const claimCacheOperation = (kind: 'tv' | 'offline') => {
    if (cacheOperationRef.current) return null;
    const id = `${kind}:${Date.now()}:${Math.random()}`;
    cacheOperationRef.current = id;
    return id;
  };

  const prepareStreamsForLocalPlayback = async (streams: Stream[]) => {
    const preparedStreams: Stream[] = [];
    let usesProxy = false;

    try {
      for (const stream of streams) {
        if (inferStreamFormat(stream) !== 'hls' || !stream.headers) {
          preparedStreams.push(stream);
          continue;
        }

        const prepared = await dlnaController.prepareRemoteStream(stream, {
          preserveHls: Platform.OS === 'android',
          keepAlive: false,
        });
        usesProxy = true;
        preparedStreams.push({
          ...stream,
          url: prepared.url,
          format: prepared.contentType === 'application/vnd.apple.mpegurl'
            ? 'hls'
            : 'file',
          contentType: prepared.contentType,
          headers: undefined,
          server: `Proxy local • ${stream.server}`,
        });
      }
    } catch (error) {
      if (usesProxy) {
        await LocalVideoProxy.stopServer().catch(console.error);
      }
      throw error;
    }

    if (localPlaybackUsesProxyRef.current && !usesProxy) {
      await stopProxyAndClearCache();
    }
    localPlaybackUsesProxyRef.current = usesProxy;
    return preparedStreams;
  };

  const startLocalPlayback = async (streams: Stream[], context = pendingPlayback) => {
    const preparedStreams = await prepareStreamsForLocalPlayback(streams);
    setLocalPlayback(context);
    setAllStreams(preparedStreams);
    setCurrentStreamIndex(0);
  };

  const loadOnChromecast = async (stream: Stream, title: string, imageUrl: string) => {
    if (!castSession) return;

    const preparedStream = await dlnaController.prepareRemoteStream(stream, { bridgeHls: false });
    const client = castSession.client;
    await waitForChromecastPlayback(
      client,
      preparedStream.url,
      () => client.loadMedia({
        autoplay: true,
        mediaInfo: {
          contentUrl: preparedStream.url,
          contentType: preparedStream.contentType,
          metadata: {
            type: 'generic',
            title,
            images: [{ url: imageUrl }]
          }
        }
      })
    );
  };

  const resumeOnRemote = (context: PlaybackContext, canSeek: boolean) =>
    resumeHistoryOnRemote(useUserStore.getState().history, context.media, context.episode, canSeek, async position => {
      if (castSession) await castSession.client.seek({ position });
      else if (activeDlnaDevice) await dlnaController.seek(activeDlnaDevice.controlUrl, position);
    });

  /**
   * Moves media cached for the TV into the offline library, so a failed or
   * stopped cast does not throw away a complete download. Skipped when this
   * episode is already offline: replacing it would orphan the previous file.
   */
  const keepCachedForOffline = async (
    cacheId: string,
    context: PlaybackContext,
    language: string,
    stream: Stream,
  ) => {
    if (Platform.OS !== 'android') return false;
    const target = {
      media: context.media,
      episode: context.episode,
      title: formatRemoteMediaTitle(context.media, context.episode),
    };
    // Replacing an existing entry would orphan its file: keep the cache temporary.
    if (isEpisodeOffline(useUserStore.getState().offlineMedia, target, inferProviderId)) return false;
    try {
      await LocalVideoProxy.persistCachedMedia(cacheId);
    } catch (error) {
      console.warn('[Offline] Could not keep the TV download:', error);
      return false;
    }
    addOfflineMedia(offlineItemFromTvCache(cacheId, target, language, stream));
    return true;
  };

  const playOnSelectedRemote = async (
    streams: Stream[],
    language: string,
    context: PlaybackContext
  ) => {
    if (streams.length === 0) {
      throw new Error('No stream candidate available');
    }

    const orderedStreams = sortStreamsForRemotePlayback(streams);
    let selectedStream: Stream | null = null;
    let selectedFallbackReason: string | undefined;
    let lastError: unknown;

    if (!isTvModeEnabled || (!castSession && !activeDlnaDevice)) {
      return false;
    }

    await requestTvStreamingNotificationPermission();

    const shouldCache = remoteDeliveryMode === 'cache';
    const operationId = shouldCache ? claimCacheOperation('tv') : null;
    if (shouldCache && !operationId) {
      throw new Error('Un autre téléchargement est déjà en cours');
    }
    cacheCancelledRef.current = false;
    if (shouldCache) {
      setCacheProgress({ bytesDownloaded: 0, phase: 'downloading' });
      setIsCachingMedia(true);
    }

    try {
      for (const stream of orderedStreams) {
        let candidate = stream;
        let cacheId: string | undefined;
        let keptOffline = false;
        let startedRemotely = false;
        let fallbackReason: string | undefined;
        try {
          if (shouldCache) {
            const cached = await dlnaController.cacheStream(stream, remoteCacheQuality, {
              title: context.title,
              imageUrl: context.imageUrl,
            }, !castSession ? activeDlnaDevice?.controlUrl : undefined);
            candidate = cached.stream;
            cacheId = cached.cacheId;
            startedRemotely = cached.startedRemotely;
            fallbackReason = cached.fallbackReason;
            if (cached.remoteStartError) {
              console.warn('[DLNA] Native start failed; retrying from JavaScript:', cached.remoteStartError);
            }
            if (cacheCancelledRef.current) throw new Error(REMOTE_CACHE_CANCELLED);
            // The proxy keeps serving it from the offline library under the same id.
            keptOffline = await keepCachedForOffline(cacheId, context, language, candidate);
          }

          if (castSession) {
            await loadOnChromecast(candidate, context.title, context.imageUrl);
          } else if (activeDlnaDevice && !startedRemotely) {
            console.log(`[DLNA] Trying server ${stream.server} (${language})`);
            await dlnaController.castVideo(
              activeDlnaDevice.controlUrl,
              candidate,
              context.title
            );
          }
          selectedStream = candidate;
          selectedFallbackReason = fallbackReason;
          break;
        } catch (error) {
          lastError = error;
          if (cacheId && !keptOffline) {
            await dlnaController.removeCachedMedia(cacheId).catch(console.error);
          }
          if (cacheCancelledRef.current) {
            await stopProxyAndClearCache(true);
            throw new Error(REMOTE_CACHE_CANCELLED);
          }
          const protocol = castSession ? 'Cast' : 'DLNA';
          console.warn(`[${protocol}] Server ${stream.server} failed, trying the next one.`);
        }
      }
    } finally {
      if (shouldCache) {
        setIsCachingMedia(false);
        if (cacheOperationRef.current === operationId) {
          cacheOperationRef.current = null;
        }
      }
    }

    if (!selectedStream) {
      if (shouldCache && Platform.OS === 'android') {
        LocalVideoProxy.setTvNotificationMode(
          'direct',
          undefined,
          undefined,
          false
        ).catch(console.error);
      }
      await stopProxyAndClearCache();
      throw lastError instanceof Error
        ? lastError
        : new Error('No remote stream could be started');
    }

    setPendingCastInfo({ title: context.title, imageUrl: context.imageUrl });
    const selectedContentType = selectedStream.contentType?.toLowerCase() || '';
    const isMpegTsFallback = selectedContentType.includes('mp2t');
    const canSeekSelectedStream = selectedStream.seekable ?? (
      !isMpegTsFallback && (
        Boolean(castSession) || inferStreamFormat(selectedStream) === 'file'
      )
    );
    const resumeNotice = await resumeOnRemote(context, canSeekSelectedStream);
    setRemotePlayback({
      ...context,
      language,
      canSeek: canSeekSelectedStream,
      usesCachedMedia: shouldCache,
      durationSeconds: selectedStream.durationSeconds,
      playbackNotice: isMpegTsFallback
        ? selectedFallbackReason || 'La conversion MP4 a échoué. Lecture MPEG-TS sans déplacement temporel.'
        : resumeNotice,
    });
    recordPlaybackInHistory(context);
    setIsCastRemoteVisible(true);
    return true;
  };

  useImmersiveNavigation();

  useEffect(() => {
    if (mediaType === 'film_series') {
      // Ignore responses from a catalogue that was replaced while a request was running.
      searchRequestIdRef.current++;
      setIsSearching(false);
      setResults([]);
    }
  }, [apiUrl]);

  const handleSearch = async () => {
    const query = search.trim();
    if (!query) return;
    const requestId = ++searchRequestIdRef.current;
    const requestedMediaType = mediaType;
    setIsSearching(true);
    setResults([]);
    try {
      if (requestedMediaType === 'anime') {
        // AllAnime's public API currently requires a Cloudflare browser
        // challenge, so only the working AnimeSama provider is queried.
        const providerResults = await Promise.allSettled([animeSama.search(query)]);
        if (requestId !== searchRequestIdRef.current) return;
        setResults(providerResults.flatMap(result =>
          result.status === 'fulfilled' ? result.value : []
        ));
      } else {
        if (!apiUrl && !/^\d+$/.test(query)) {
          setSettingsVisible(true);
          return;
        }
        const res = await vidzy.search(query);
        if (requestId !== searchRequestIdRef.current) return;
        setResults(res);
      }
    } catch (e) {
      if (requestId === searchRequestIdRef.current) {
        console.error(e);
        Alert.alert('Recherche impossible', e instanceof Error ? e.message : 'Le catalogue ne répond pas. Vérifiez son adresse dans les paramètres.');
      }
    } finally {
      if (requestId === searchRequestIdRef.current) setIsSearching(false);
    }
  };

  const selectMediaType = (nextMediaType: MediaSection) => {
    if (nextMediaType === mediaType) return;
    searchRequestIdRef.current += 1;
    mediaRequestIdRef.current += 1;
    setMediaType(nextMediaType);
    setIsSearching(false);
    setResults([]);
    setSelectedMedia(null);
    setEpisodes([]);
    setIsEpisodeListVisible(false);
  };

  const getProviderForMedia = (media: SearchResult): HorusProvider => {
    switch (inferProviderId(media)) {
      case 'french-stream':
        throw new Error('Cette entrée utilise une source legacy indisponible');
      case 'vidzy':
        return vidzy;
      case 'anime-sama':
        return animeSama;
      case 'all-anime':
        throw new Error('AllAnime est temporairement indisponible');
    }
  };

  const openMedia = async (media: SearchResult) => {
    const requestId = ++mediaRequestIdRef.current;
    setSelectedMedia(media);
    setIsEpisodeListVisible(false);
    setIsLoadingEpisodes(true);
    setEpisodes([]);
    setSelectedSeason('');
    setPlaybackUnavailable(false);
    const catalogue = media.providerId === 'vidzy';
    if (!catalogTmdbId(media)) {
      setCatalog({ status: 'none' });
    } else if (!apiUrl) {
      setCatalog({ status: 'error', message: "l'adresse de l'API Horus n'est pas configurée." });
    } else {
      setCatalog({ status: 'loading' });
      fetchCatalogDetails(apiUrl, media).then(details => {
        if (requestId === mediaRequestIdRef.current) {
          setCatalog(details ? { status: 'ready', details } : { status: 'missing' });
        }
      }, error => {
        if (requestId === mediaRequestIdRef.current) {
          setCatalog({ status: 'error', message: error instanceof Error ? error.message : String(error) });
        }
      });
    }
    try {
      const provider = getProviderForMedia(media);
      const eps = await provider.getEpisodes(media.id, media);
      if (requestId === mediaRequestIdRef.current) {
        setEpisodes(eps);
        if (catalogue && !eps.length) setPlaybackUnavailable(true);
      }
    } catch (e) {
      if (requestId === mediaRequestIdRef.current) {
        console.error(e);
        if (catalogue) setPlaybackUnavailable(true);
        else alert(e instanceof Error ? e.message : "Impossible de charger ce média");
      }
    } finally {
      if (requestId === mediaRequestIdRef.current) setIsLoadingEpisodes(false);
    }
  };

  // The open sheet shows the notice; playback started from history needs an alert.
  const reportVidzyUnavailable = (media: SearchResult) => {
    if (selectedMedia && historyMediaKey(selectedMedia) === historyMediaKey(media)) {
      setPlaybackUnavailable(true);
    } else {
      alert('Lecture indisponible : Moviez ne propose plus ce titre pour le moment.');
    }
  };

  const extractStreamsAndCast = async (
    episode: Episode,
    overrideMedia?: SearchResult,
    options: {
      preferredLanguage?: string;
      episodeQueue?: Episode[];
    } = {}
  ) => {
    const targetMedia = overrideMedia || selectedMedia;
    if (!targetMedia) return;

    setIsExtracting(true);
    try {
      const provider = getProviderForMedia(targetMedia);
      const currentEpisodeQueue =
        selectedMedia && historyMediaKey(selectedMedia) === historyMediaKey(targetMedia) ? episodes : [];
      const shouldLoadQueue =
        !options.episodeQueue &&
        currentEpisodeQueue.length === 0 &&
        targetMedia.type !== 'movie';
      const queuePromise = shouldLoadQueue
        ? provider.getEpisodes(targetMedia.id, targetMedia).catch(() => [episode])
        : Promise.resolve(options.episodeQueue || currentEpisodeQueue);
      const streamsPromise = inferProviderId(targetMedia) === 'anime-sama'
        ? queuePromise.then(queue => {
            // Enrich old history entries without changing their identity or saved position.
            episode = queue.find(item => item.id === episode.id) || episode;
            return provider.getStreams(episode.id, episode, targetMedia);
          })
        : provider.getStreams(episode.id, episode, targetMedia);
      const [streams, loadedQueue] = await Promise.all([streamsPromise, queuePromise]);

      if (streams.length > 0) {
        const grouped = groupStreamsByLanguage(streams);
        const langs = sortStreamLanguages(Object.keys(grouped));
        setAvailableLanguages(grouped);

        const castTitle = formatRemoteMediaTitle(targetMedia, episode);
        const castImage = targetMedia.coverUrl || '';
        const context: PlaybackContext = {
          media: targetMedia,
          episode,
          episodeQueue: loadedQueue.length > 0 ? loadedQueue : [episode],
          title: castTitle,
          imageUrl: castImage,
        };
        setPendingCastInfo({ title: castTitle, imageUrl: castImage });
        setPendingPlayback(context);

        if (options.preferredLanguage) {
          const preferredLanguage = normalizeStreamLanguage(options.preferredLanguage);
          const preferredStreams = grouped[preferredLanguage];
          if (!preferredStreams) {
            setIsLangModalVisible(true);
            return;
          }
          const didPlayRemotely = await playOnSelectedRemote(
            preferredStreams,
            preferredLanguage,
            context
          );
          if (!didPlayRemotely) {
            await startLocalPlayback(preferredStreams, context);
          }
          return;
        }

        if (langs.length === 1 && langs[0] === 'VF') {
          const streamList = grouped[langs[0]];
          const didPlayRemotely = await playOnSelectedRemote(
            streamList,
            langs[0],
            context
          );
          if (!didPlayRemotely) {
            await startLocalPlayback(streamList, context);
          }
        } else if (langs.length >= 1) {
          setIsLangModalVisible(true);
        }
      } else if (targetMedia.providerId === 'vidzy') {
        reportVidzyUnavailable(targetMedia);
      } else {
        alert("Aucun lien de streaming trouvé pour cet épisode.");
      }
    } catch (e) {
      if (isRemoteCacheCancellation(e)) return;
      console.error(e);
      if (targetMedia.providerId === 'vidzy') reportVidzyUnavailable(targetMedia);
      else alert("Erreur lors de l'extraction de la vidéo");
    } finally {
      setIsExtracting(false);
    }
  };

  const downloadEpisodeForOffline = async (
    episode: Episode,
    overrideMedia?: SearchResult,
    isRecovery = false,
    cacheQuality: RemoteCacheQuality = remoteCacheQuality,
    options: { language?: string; silent?: boolean } = {},
  ): Promise<string | undefined> => {
    const targetMedia = overrideMedia || selectedMedia;
    if (!targetMedia) return "Média indisponible.";

    if (Platform.OS !== 'android') {
      if (!options.silent) Alert.alert(
        'Téléchargement indisponible',
        'La bibliothèque hors ligne est pour le moment disponible uniquement sur Android.'
      );
      return 'Téléchargement indisponible sur cette plateforme.';
    }
    if (cacheOperationRef.current || allStreams.length > 0 || remotePlayback) {
      if (!options.silent) Alert.alert(
        'Lecture en cours',
        'Arrête la lecture ou la diffusion actuelle avant de télécharger un autre média.'
      );
      return 'Arrête la lecture ou la diffusion avant le téléchargement.';
    }
    if (useUserStore.getState().offlineMedia.some(item =>
      inferProviderId(item.media) === inferProviderId(targetMedia) && item.media.id === targetMedia.id && item.episode.id === episode.id &&
      (!options.language || normalizeStreamLanguage(item.language) === options.language)
    )) {
      if (!options.silent) Alert.alert('Déjà téléchargé', 'Ce média est déjà présent dans la bibliothèque hors ligne.');
      return;
    }

    const operationId = claimCacheOperation('offline');
    if (!operationId) return 'Une autre opération est en cours.';

    cacheCancelledRef.current = false;
    setDownloadingEpisodeId(episode.id);
    setCacheProgress({ bytesDownloaded: 0, phase: 'downloading' });
    setIsCachingMedia(true);
    let persistedId: string | undefined;

    if (!isRecovery) {
      setPendingOfflineDownload({
        media: {
          id: targetMedia.id,
          title: targetMedia.title,
          imageUrl: targetMedia.coverUrl || '',
          type: targetMedia.type,
          providerId: targetMedia.providerId,
        },
        episode,
        quality: cacheQuality,
        language: options.language,
        requestedAt: Date.now(),
      });
    }

    try {
      await requestTvStreamingNotificationPermission();
      const provider = getProviderForMedia(targetMedia);
      const streams = await provider.getStreams(episode.id, episode, targetMedia);
      if (cacheCancelledRef.current) {
        throw new Error(REMOTE_CACHE_CANCELLED);
      }
      const grouped = groupStreamsByLanguage(streams);
      const languages = sortStreamLanguages(Object.keys(grouped));
      const language = options.language || (grouped.VF ? 'VF' : languages[0]);
      const candidates = language
        ? sortStreamsForRemotePlayback(grouped[language] || [])
        : [];
      if (candidates.length === 0) {
        throw new Error(options.language ? `Aucun flux téléchargeable en ${options.language}.` : 'Aucun flux téléchargeable trouvé pour ce média.');
      }

      let downloadedItem: OfflineMediaItem | undefined;
      let lastError: unknown;
      for (const stream of candidates) {
        let cacheId: string | undefined;
        try {
          const cached = await dlnaController.cacheStream(
            stream,
            cacheQuality,
            {
              title: `Téléchargement • ${formatRemoteMediaTitle(targetMedia, episode)}`,
              imageUrl: targetMedia.coverUrl || '',
            }
          );
          cacheId = cached.cacheId;
          if (cacheCancelledRef.current) throw new Error(REMOTE_CACHE_CANCELLED);
          await LocalVideoProxy.persistCachedMedia(cacheId);
          persistedId = cacheId;
          if (cacheCancelledRef.current) throw new Error(REMOTE_CACHE_CANCELLED);
          downloadedItem = {
            id: cacheId,
            media: {
              id: targetMedia.id,
              title: targetMedia.title,
              imageUrl: targetMedia.coverUrl || '',
              type: targetMedia.type,
              providerId: targetMedia.providerId,
            },
            episode,
            title: formatRemoteMediaTitle(targetMedia, episode),
            language,
            contentType: cached.stream.contentType || 'video/mp4',
            sizeBytes: cached.stream.sizeBytes || 0,
            durationSeconds: cached.stream.durationSeconds,
            seekable: cached.stream.seekable ?? false,
            downloadedAt: Date.now(),
          };
          break;
        } catch (error) {
          lastError = error;
          if (cacheId && cacheId !== persistedId) {
            await dlnaController.removeCachedMedia(cacheId).catch(console.error);
          }
          if (cacheCancelledRef.current) {
            throw new Error(REMOTE_CACHE_CANCELLED);
          }
          console.warn(`[Offline] Server ${stream.server} failed, trying the next one.`);
        }
      }

      if (!downloadedItem) {
        throw lastError instanceof Error
          ? lastError
          : new Error('Aucun serveur n’a permis de télécharger ce média.');
      }

      addOfflineMedia(downloadedItem);
      setPendingOfflineDownload(null);
      if (!options.silent) Alert.alert(
        'Téléchargement terminé',
        `${downloadedItem.title} est disponible hors ligne (${formatByteCount(downloadedItem.sizeBytes)}).`
      );
    } catch (error) {
      setPendingOfflineDownload(null);
      if (persistedId) {
        await LocalVideoProxy.removeOfflineMedia(persistedId).catch(console.error);
      }
      if (!isRemoteCacheCancellation(error)) {
        console.error('[Offline] Download failed', error);
        if (!options.silent) Alert.alert(
          'Échec du téléchargement',
          error instanceof Error ? error.message : 'Impossible de télécharger ce média.'
        );
      }
      return error instanceof Error ? error.message : 'Téléchargement impossible.';
    } finally {
      if (cacheOperationRef.current === operationId) {
        await stopProxyAndClearCache();
        cacheOperationRef.current = null;
        setIsCachingMedia(false);
        setDownloadingEpisodeId(null);
      }
    }
  };

  const downloadSelectedEpisodes = async (selection: Episode[], language: string) => {
    if (!selectedMedia || !selection.length || offlineBatchRef.current) return;
    if (cacheOperationRef.current || allStreams.length || remotePlayback) {
      Alert.alert('Lecture en cours', 'Arrête la lecture ou la diffusion avant de télécharger.');
      return;
    }
    const media = selectedMedia;
    const unique = selection.filter((episode, index) => selection.findIndex(item => item.id === episode.id) === index);
    const remaining = unique.filter(episode => !useUserStore.getState().offlineMedia.some(item =>
      inferProviderId(item.media) === inferProviderId(media) && item.media.id === media.id &&
      item.episode.id === episode.id && normalizeStreamLanguage(item.language) === language));
    if (!remaining.length) {
      Alert.alert('Déjà téléchargés', 'Ces épisodes sont déjà disponibles dans cette langue.');
      return;
    }
    const batch = { cancelled: false };
    offlineBatchRef.current = batch;
    setIsEpisodeListVisible(false);
    try {
      const result = await runDownloadBatch(remaining,
        episode => downloadEpisodeForOffline(episode, media, false, remoteCacheQuality, { language, silent: true }),
        () => batch.cancelled || !offlineMountedRef.current || isExitingRef.current,
        (episode, index, total) => setOfflineBatch({ title: formatRemoteMediaTitle(media, episode), index, total, language }),
      );
      if (offlineMountedRef.current && !isExitingRef.current) {
        const errors = result.failures.map(failure => `${failure.item.title || `Épisode ${failure.item.number}`} : ${failure.error}`);
        Alert.alert(result.cancelled ? 'Téléchargements arrêtés' : 'Téléchargements terminés',
          `${result.completed} épisode(s) terminé(s).${result.cancelled ? ' Les épisodes restants ont été retirés.' : ''}${errors.length ? `\n${errors.join('\n')}` : ''}`);
      }
    } finally {
      offlineBatchRef.current = null;
      if (offlineMountedRef.current) setOfflineBatch(null);
    }
  };

  const playOfflineMedia = async (item: OfflineMediaItem) => {
    if (Platform.OS !== 'android') return;

    let startedOfflineServer = false;
    try {
      const context: PlaybackContext = {
        media: toSearchResult(item.media),
        episode: item.episode,
        episodeQueue: [item.episode],
        title: item.title,
        imageUrl: item.media.imageUrl,
        offlineMediaId: item.id,
      };
      const shouldPlayOnTv = isTvModeEnabled && Boolean(castSession || activeDlnaDevice);
      let streamUrl: string;

      if (shouldPlayOnTv) {
        const { ip, port, token } = await LocalVideoProxy.startServer(8080, true);
        startedOfflineServer = true;
        const query = new URLSearchParams({
          token,
          id: item.id,
          contentType: item.contentType,
        });
        streamUrl = `http://${ip}:${port}/offline?${query.toString()}`;
        await verifyOfflineTvStream(streamUrl);
      } else {
        streamUrl = await LocalVideoProxy.getOfflineMediaUri(item.id);
      }

      const stream: Stream = {
        url: streamUrl,
        language: item.language,
        quality: 'offline',
        server: 'Bibliothèque hors ligne',
        format: 'file',
        contentType: item.contentType,
        durationSeconds: item.durationSeconds,
        sizeBytes: item.sizeBytes,
        seekable: item.seekable,
      };

      setPendingPlayback(context);
      setPendingCastInfo({ title: context.title, imageUrl: context.imageUrl });
      setAvailableLanguages({ [item.language]: [stream] });

      if (shouldPlayOnTv) {
        await requestTvStreamingNotificationPermission();
        if (castSession) {
          await loadOnChromecast(stream, context.title, context.imageUrl);
        } else if (activeDlnaDevice) {
          await dlnaController.castVideo(activeDlnaDevice.controlUrl, stream, context.title);
        }
        const resumeNotice = await resumeOnRemote(context, item.seekable);
        setRemotePlayback({
          ...context,
          language: item.language,
          canSeek: item.seekable,
          usesCachedMedia: true,
          durationSeconds: item.durationSeconds,
          playbackNotice: item.seekable
            ? resumeNotice
            : 'Ce téléchargement utilise un format de compatibilité sans déplacement temporel.',
        });
        recordPlaybackInHistory(context);
        setIsCastRemoteVisible(true);
      } else {
        localPlaybackUsesProxyRef.current = false;
        setLocalPlayback(context);
        setAllStreams([stream]);
        setCurrentStreamIndex(0);
      }
    } catch (error) {
      if (startedOfflineServer) {
        await LocalVideoProxy.stopServer().catch(console.error);
      }
      console.error('[Offline] Playback failed', error);
      Alert.alert(
        'Lecture impossible',
        error instanceof Error
          ? error.message
          : 'Le fichier hors ligne est absent ou ne peut plus être lu.'
      );
    }
  };

  const deleteOfflineMedia = (item: OfflineMediaItem) => {
    if (
      pendingPlayback?.offlineMediaId === item.id &&
      (allStreams.length > 0 || remotePlayback)
    ) {
      Alert.alert('Média en cours de lecture', 'Arrête la lecture avant de supprimer ce média.');
      return;
    }

    Alert.alert(
      'Supprimer le téléchargement',
      `Supprimer « ${item.title} » du téléphone ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Supprimer',
          style: 'destructive',
          onPress: () => {
            void LocalVideoProxy.removeOfflineMedia(item.id)
              .then(() => removeOfflineMediaFromStore(item.id))
              .catch(error => {
                console.error('[Offline] Delete failed', error);
                Alert.alert('Suppression impossible', 'Le téléchargement n’a pas pu être supprimé.');
              });
          },
        },
      ]
    );
  };

  const handleLanguageSelect = async (lang: string) => {
    setIsLangModalVisible(false);
    const selectedStreams = availableLanguages[lang];
    try {
      if (!selectedStreams || selectedStreams.length === 0) return;
      const didPlayRemotely = pendingPlayback
        ? await playOnSelectedRemote(selectedStreams, lang, pendingPlayback)
        : false;
      if (!didPlayRemotely) {
        await startLocalPlayback(selectedStreams);
      }
    } catch (error) {
      if (isRemoteCacheCancellation(error)) return;
      console.error(error);
      alert("Impossible d'envoyer ce flux vers l'appareil sélectionné.");
    }
  };

  const remoteEpisodeIndex = remotePlayback
    ? remotePlayback.episodeQueue.findIndex(item => item.id === remotePlayback.episode.id)
    : -1;
  const hasPreviousRemoteEpisode = remoteEpisodeIndex > 0;
  const hasNextRemoteEpisode = Boolean(
    remotePlayback &&
    remoteEpisodeIndex >= 0 &&
    remoteEpisodeIndex < remotePlayback.episodeQueue.length - 1
  );

  const changeRemoteEpisode = async (offset: -1 | 1) => {
    if (!remotePlayback || isChangingRemoteEpisode) return;
    const targetEpisode = remotePlayback.episodeQueue[remoteEpisodeIndex + offset];
    if (!targetEpisode) return;

    setIsChangingRemoteEpisode(true);
    try {
      await extractStreamsAndCast(targetEpisode, remotePlayback.media, {
        preferredLanguage: remotePlayback.language,
        episodeQueue: remotePlayback.episodeQueue,
      });
    } finally {
      setIsChangingRemoteEpisode(false);
    }
  };

  const alternateLocalLanguage = useMemo(() => {
    const currentLanguage = allStreams[currentStreamIndex]?.language;
    return sortStreamLanguages(Object.keys(availableLanguages))
      .find(language =>
        language !== currentLanguage &&
        (availableLanguages[language]?.length || 0) > 0
      );
  }, [allStreams, availableLanguages, currentStreamIndex]);

  const tryNextStream = async () => {
    if (currentStreamIndex + 1 < allStreams.length) {
      setCurrentStreamIndex(currentStreamIndex + 1);
    } else if (alternateLocalLanguage) {
      const alternateStreams = availableLanguages[alternateLocalLanguage];
      try {
        await startLocalPlayback(alternateStreams, localPlayback);
      } catch (error) {
        console.error(error);
        alert(`Impossible de préparer le flux ${alternateLocalLanguage}.`);
      }
    } else {
      setAllStreams([]);
      setCurrentStreamIndex(0);
      if (localPlaybackUsesProxyRef.current) {
        localPlaybackUsesProxyRef.current = false;
        LocalVideoProxy.stopServer().catch(console.error);
      }
      alert("Aucun autre serveur disponible.");
    }
  };

  const closePlayer = () => {
    setLocalPlayback(null);
    if (localPlaybackUsesProxyRef.current) {
      localPlaybackUsesProxyRef.current = false;
      LocalVideoProxy.stopServer().catch(console.error);
    }
    setAllStreams([]);
    setCurrentStreamIndex(0);
    setPendingPlayback(null);
  };

  const finishRemotePlayback = async () => {
    if (remoteCleanupInFlightRef.current) return;
    remoteCleanupInFlightRef.current = true;
    setIsCastRemoteVisible(false);
    setRemotePlayback(null);
    setPendingPlayback(null);
    try {
      await stopProxyAndClearCache();
    } finally {
      remoteCleanupInFlightRef.current = false;
    }
  };

  const confirmExitApp = () => {
    if (Platform.OS !== 'android' || isExitingRef.current) return;
    Alert.alert(
      'Quitter Horus',
      'La lecture et les tâches en cours seront arrêtées. Les médias téléchargés resteront disponibles.',
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Quitter',
          style: 'destructive',
          onPress: () => {
            isExitingRef.current = true;
            cacheCancelledRef.current = true;
            if (offlineBatchRef.current) offlineBatchRef.current.cancelled = true;
            setPendingOfflineDownload(null);
            void (async () => {
              await Promise.allSettled([
                LocalVideoProxy.cancelCache(),
                activeDlnaDevice
                  ? dlnaController.stop(activeDlnaDevice.controlUrl)
                  : Promise.resolve(),
                castSession
                  ? CastContext.getSessionManager().endCurrentSession(true)
                  : Promise.resolve(),
              ]);
              setAllStreams([]);
              setRemotePlayback(null);
              setActiveDlnaDevice(null);
              setIsTvModeEnabled(false);
              setIsCastRemoteVisible(false);
              await LocalVideoProxy.exitApp();
            })().catch(error => {
              isExitingRef.current = false;
              console.error('[Exit] Clean shutdown failed', error);
              Alert.alert('Fermeture impossible', 'Horus n’a pas pu terminer toutes ses tâches proprement.');
            });
          },
        },
      ]
    );
  };

  // Grouper les épisodes par saisons
  const seasonGroups = useMemo(() => {
    const groups: { [key: string]: Episode[] } = {};
    episodes.forEach((ep) => {
      let seasonName = 'Standard';
      const title = ep.title || '';
      if (title.includes(' - ')) {
        seasonName = title.split(' - ')[0].trim();
      }
      if (!groups[seasonName]) groups[seasonName] = [];
      groups[seasonName].push(ep);
    });
    return groups;
  }, [episodes]);

  const seasonKeys = Object.keys(seasonGroups);

  useEffect(() => {
    if (seasonKeys.length > 0 && !seasonKeys.includes(selectedSeason)) {
      setSelectedSeason(seasonKeys[0]);
    }
  }, [seasonKeys, selectedSeason]);

  useEffect(() => {
    const subscription = LocalVideoProxy.addListener(
      'onCacheProgress',
      (progress) => {
        const now = Date.now();
        const isComplete =
          progress.totalBytes !== undefined &&
          progress.bytesDownloaded >= progress.totalBytes;
        if (!isComplete && now - lastCacheProgressAtRef.current < 200) return;
        lastCacheProgressAtRef.current = now;
        setCacheProgress(progress);
        if (Platform.OS === 'android') {
          const phase = progress.phase === 'optimizing' ? 'optimizing' : 'downloading';
          const notificationProgress = phase === 'optimizing'
            ? progress.phaseProgress ?? -1
            : progress.totalBytes && progress.totalBytes > 0
              ? progress.bytesDownloaded / progress.totalBytes
              : -1;
          LocalVideoProxy.updateTvCacheProgress(
            Math.min(1, Math.max(-1, notificationProgress)),
            phase
          ).catch(error => {
            console.warn('[Notification] Unable to update cache progress', error);
          });
        }
      }
    );
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    let disposed = false;

    const reconcileAndRecover = async () => {
      await LocalVideoProxy.clearCache().catch(error => {
        console.warn('[Cache] Initial cleanup failed', error);
      });
      const storedIds = new Set(await LocalVideoProxy.listOfflineMediaIds());
      const state = useUserStore.getState();
      const metadataIds = new Set(state.offlineMedia.map(item => item.id));

      state.offlineMedia
        .filter(item => !storedIds.has(item.id))
        .forEach(item => state.removeOfflineMedia(item.id));
      await Promise.all(
        [...storedIds]
          .filter(id => !metadataIds.has(id))
          .map(id => LocalVideoProxy.removeOfflineMedia(id))
      );

      if (disposed) return;
      const pending = useUserStore.getState().pendingOfflineDownload;
      if (!pending) return;
      const alreadyDownloaded = useUserStore.getState().offlineMedia.some(item =>
        item.media.id === pending.media.id && item.episode.id === pending.episode.id
      );
      if (alreadyDownloaded) {
        useUserStore.getState().setPendingOfflineDownload(null);
        return;
      }
      void downloadEpisodeForOffline(
        pending.episode,
        toSearchResult(pending.media),
        true,
        pending.quality,
        { language: pending.language },
      );
    };

    const run = () => void reconcileAndRecover().catch(error => {
      console.warn('[Offline] Unable to reconcile the local library', error);
    });
    if (useUserStore.persist.hasHydrated()) run();
    const unsubscribe = useUserStore.persist.onFinishHydration(run);
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!remotePlayback) return;

    let cancelled = false;
    let refreshInProgress = false;
    let dlnaPlaybackStarted = false;
    let lastHistoryWrite = 0;
    let lastProgress: { position: number; duration: number } | undefined;
    const saveProgress = (position: number, duration: number, force = false) => {
      if (cancelled || !Number.isFinite(position) || position < 0 || !Number.isFinite(duration) || duration <= 0) return;
      lastProgress = { position, duration };
      if (force || Date.now() - lastHistoryWrite >= 5000) {
        lastHistoryWrite = Date.now();
        updateHistoryProgress(remotePlayback.media, remotePlayback.episode, position, duration);
      }
    };
    const flushProgress = () => {
      if (lastProgress) updateHistoryProgress(remotePlayback.media, remotePlayback.episode, lastProgress.position, lastProgress.duration);
    };
    const shouldSyncNotification =
      Platform.OS === 'android' && remotePlayback.usesCachedMedia;
    const updateNotification = (
      isPlaying: boolean,
      positionSeconds: number,
      durationSeconds: number
    ) => {
      if (cancelled) return;
      saveProgress(positionSeconds, durationSeconds, !isPlaying);
      if (!shouldSyncNotification) return;
      LocalVideoProxy.updateTvPlaybackState(
        isPlaying,
        positionSeconds,
        durationSeconds
      ).catch(error => {
        console.warn('[Notification] Unable to synchronize TV playback', error);
      });
    };

    if (shouldSyncNotification) {
      void LocalVideoProxy.setTvNotificationMode(
        'player',
        remotePlayback.title,
        remotePlayback.imageUrl,
        remotePlayback.canSeek
      ).then(() => updateNotification(true, 0, 0)).catch(error => {
        console.warn('[Notification] Unable to show TV player', error);
      });
    }

    if (castSession) {
      const client = castSession.client;
      let castIsPlaying = true;
      let castPosition = 0;
      let castDuration = 0;
      const applyCastStatus = (
        status: Awaited<ReturnType<typeof client.getMediaStatus>>
      ) => {
        if (!status || cancelled) return;
        if (
          status.playerState === MediaPlayerState.IDLE &&
          status.idleReason !== MediaPlayerIdleReason.INTERRUPTED
        ) {
          if (status.idleReason === MediaPlayerIdleReason.FINISHED && lastProgress) {
            saveProgress(lastProgress.duration, lastProgress.duration, true);
          }
          cancelled = true;
          void finishRemotePlayback();
          return;
        }
        castIsPlaying = status.playerState === 'playing' || status.playerState === 'buffering';
        castPosition = status.streamPosition ?? castPosition;
        castDuration = status.mediaInfo?.streamDuration ?? castDuration;
        updateNotification(castIsPlaying, castPosition, castDuration);
      };

      void client.getMediaStatus().then(applyCastStatus);
      const statusSubscription = client.onMediaStatusUpdated(applyCastStatus);
      const progressSubscription = client.onMediaProgressUpdated((progress, total) => {
        castPosition = progress;
        castDuration = total;
        updateNotification(castIsPlaying, castPosition, castDuration);
      }, 1_000);
      return () => {
        flushProgress();
        cancelled = true;
        statusSubscription.remove();
        progressSubscription.remove();
      };
    }

    if (activeDlnaDevice) {
      const refreshDlnaStatus = async () => {
        if (refreshInProgress) return;
        refreshInProgress = true;
        try {
          const status = await dlnaController.getPlaybackStatus(
            activeDlnaDevice.controlUrl,
            activeDlnaDevice.renderingControlUrl
          );
          if (
            status.transportState === 'PLAYING' ||
            status.transportState === 'PAUSED_PLAYBACK' ||
            status.transportState === 'TRANSITIONING'
          ) {
            dlnaPlaybackStarted = true;
          } else if (
            dlnaPlaybackStarted &&
            (status.transportState === 'STOPPED' || status.transportState === 'NO_MEDIA_PRESENT')
          ) {
            cancelled = true;
            void finishRemotePlayback();
            return;
          }
          // An unknown or glitched position must not reach the notification or
          // the saved resume point; the next poll brings the real one.
          const position = positionFilter.accept(status.positionSeconds, status.transportState);
          if (position !== undefined) {
            updateNotification(
              status.transportState === 'PLAYING' || status.transportState === 'TRANSITIONING',
              position,
              selectPlaybackDuration(
                remotePlayback.durationSeconds,
                status.durationSeconds ?? 0,
                remotePlayback.canSeek
              )
            );
          }
        } catch (error) {
          if (!cancelled) {
            console.warn('[Notification] TV status temporarily unavailable', error);
          }
        } finally {
          refreshInProgress = false;
        }
      };
      const positionFilter = createDlnaPositionFilter();
      void refreshDlnaStatus();
      const interval = setInterval(() => void refreshDlnaStatus(), 2_000);
      // Timers stop while the phone is locked; resync as soon as it is back.
      const appState = AppState.addEventListener('change', state => {
        if (state === 'active') void refreshDlnaStatus();
      });
      return () => {
        flushProgress();
        cancelled = true;
        clearInterval(interval);
        appState.remove();
      };
    }

    void finishRemotePlayback();

    return () => {
      cancelled = true;
    };
  }, [activeDlnaDevice, castSession, remotePlayback]);

  useEffect(() => {
    if (Platform.OS !== 'android' || !remotePlayback?.usesCachedMedia) return;

    const subscription = LocalVideoProxy.addListener('onMediaControl', event => {
      if (notificationCommandInFlightRef.current && event.action !== 'stop') return;
      notificationCommandInFlightRef.current = true;
      void (async () => {
        const castClient = castSession?.client;
        if (event.action === 'play') {
          if (castClient) await castClient.play();
          else if (activeDlnaDevice) await dlnaController.play(activeDlnaDevice.controlUrl);
        } else if (event.action === 'pause') {
          if (castClient) await castClient.pause();
          else if (activeDlnaDevice) await dlnaController.pause(activeDlnaDevice.controlUrl);
        } else if (
          (event.action === 'seek' || event.action === 'rewind' || event.action === 'forward') &&
          remotePlayback.canSeek &&
          event.positionSeconds !== undefined
        ) {
          let target = event.positionSeconds;
          if (event.action !== 'seek') {
            // The notification only estimates the position; ±10 s must start
            // from where the TV really is, or a stale estimate jumps far away.
            const fresh = castClient
              ? await castClient.getStreamPosition().catch(() => null)
              : activeDlnaDevice
                ? (await dlnaController.getPositionInfo(activeDlnaDevice.controlUrl).catch(() => undefined))
                  ?.positionSeconds
                : undefined;
            if (typeof fresh === 'number') {
              target = Math.max(0, fresh + (event.action === 'rewind' ? -10 : 10));
            }
          }
          if (castClient) await castClient.seek({ position: target });
          else if (activeDlnaDevice) {
            await dlnaController.seek(activeDlnaDevice.controlUrl, target);
          }
        } else if (event.action === 'stop') {
          try {
            if (castClient) await castClient.stop();
            else if (activeDlnaDevice) await dlnaController.stop(activeDlnaDevice.controlUrl);
          } finally {
            await finishRemotePlayback();
          }
        }
      })().catch(error => {
        console.warn('[Notification] TV command failed', error);
      }).finally(() => {
        notificationCommandInFlightRef.current = false;
      });
    });

    return () => subscription.remove();
  }, [activeDlnaDevice, castSession, remotePlayback]);

  useEffect(() => {
    const openTvRemote = ({ url }: { url: string }) => {
      if (url === 'horusremote://tv-remote' && remotePlayback) {
        setIsCastRemoteVisible(true);
      }
    };
    void Linking.getInitialURL().then(url => {
      if (url) openTvRemote({ url });
    }).catch(error => {
      console.warn('[Notification] Unable to read notification link', error);
    });
    const subscription = Linking.addEventListener('url', openTvRemote);
    return () => subscription.remove();
  }, [remotePlayback]);

  if (isBooting) {
    return <HorusBootSequence ready={storeReady && (fontsLoaded || !!fontError)} onBootComplete={finishBoot} />;
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView key={HUD.cyan} style={styles.container}>
        <StatusBar style="light" />

        {/* HEADER / SEARCH */}
        <HorusHeader
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={handleSearch}
          onSearch={handleSearch}
          returnKeyType="search"
          hideSearch={mediaType === 'wishlist' || mediaType === 'history' || mediaType === 'downloads'}
          onPressCast={() => {
            if (isTvModeEnabled && (castSession || (activeDlnaDevice && remotePlayback))) {
              setIsCastRemoteVisible(true);
            } else if (isTvModeEnabled && activeDlnaDevice) {
              setIsDisconnectModalVisible(true);
            } else {
              setIsUnifiedCastModalVisible(true);
            }
          }}
          isCasting={isTvModeEnabled && (!!castSession || !!activeDlnaDevice)}
          onPressExit={Platform.OS === 'android' ? confirmExitApp : undefined}
          onPressSettings={() => setSettingsVisible(true)}
        />
        {mediaType === 'film_series' && !apiUrl && (
          <TouchableOpacity accessibilityRole="button" onPress={() => setSettingsVisible(true)} style={{ padding: 14, marginHorizontal: 20, backgroundColor: HUD.panel }}>
            <Text style={{ color: HUD.text }}>Configure l’adresse de ton catalogue HorusApi dans les paramètres pour rechercher des films et séries.</Text>
          </TouchableOpacity>
        )}
        <ReleaseUpdateBanner updates={updates} onOpen={() => setSettingsVisible(true)} />
        <ReleaseSettings visible={settingsVisible} onClose={() => setSettingsVisible(false)} updates={updates} />

        {/* Pilules de Sélection de Type de Média */}
        <View style={[styles.pillsContainer, { paddingHorizontal: 20, marginBottom: 15, marginTop: (mediaType === 'wishlist' || mediaType === 'history' || mediaType === 'downloads') ? 20 : 0 }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center' }}>
            <TouchableOpacity
              style={[styles.pill, mediaType === 'anime' && styles.pillActive]}
              onPress={() => selectMediaType('anime')}
            >
              <Text style={[styles.pillText, mediaType === 'anime' && styles.pillTextActive]}>Anime</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, mediaType === 'film_series' && styles.pillActive]}
              onPress={() => selectMediaType('film_series')}
            >
              <Text style={[styles.pillText, mediaType === 'film_series' && styles.pillTextActive]}>Films & Séries</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, mediaType === 'wishlist' && styles.pillActive]}
              onPress={() => selectMediaType('wishlist')}
            >
              <Text style={[styles.pillText, mediaType === 'wishlist' && styles.pillTextActive]}>Ma liste</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, mediaType === 'history' && styles.pillActive]}
              onPress={() => selectMediaType('history')}
            >
              <Text style={[styles.pillText, mediaType === 'history' && styles.pillTextActive]}>Historique</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, mediaType === 'downloads' && styles.pillActive]}
              onPress={() => selectMediaType('downloads')}
            >
              <Text style={[styles.pillText, mediaType === 'downloads' && styles.pillTextActive]}>Hors ligne</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {mediaType === 'history' ? (
            <View style={{ paddingHorizontal: 15 }}>
              <HorusHistory history={history} remove={removeFromHistory} open={item => {
                const media = toSearchResult(item);
                if (item.lastEpisode && (media.providerId !== 'vidzy' || isVidzyEpisodeForMedia(item.lastEpisode.id, media))) {
                  mediaRequestIdRef.current += 1;
                  setSelectedMedia(media);
                  void extractStreamsAndCast(item.lastEpisode, media);
                } else {
                  void openMedia(media);
                }
              }} />
            </View>
          ) : isSearching && (mediaType === 'anime' || mediaType === 'film_series') ? (
            <ActivityIndicator size="large" color={HUD.cyan} style={{ marginTop: 50 }} />
          ) : (
            <View style={styles.grid}>
              {mediaType === 'downloads' && offlineMedia.length > 0 && (
                <Text style={styles.offlineHint}>
                  Touchez un média pour le lire ou le diffuser. Maintenez sa carte pour le supprimer.
                </Text>
              )}
              {(() => {
                const dataToDisplay: Array<SearchResult & {
                  sourceOffline?: OfflineMediaItem;
                }> =
                  (mediaType === 'wishlist') ? wishlist.map(toSearchResult)
                  : (mediaType === 'downloads') ? offlineMedia.map(item => ({
                      ...toSearchResult(item.media),
                      id: item.id,
                      title: item.title,
                      sourceOffline: item,
                    }))
                  : results;

                if (dataToDisplay.length === 0) {
                  if (mediaType === 'wishlist') {
                     return <Text style={styles.emptyText}>Votre liste est vide. Ajoutez des médias pour les retrouver ici.</Text>;
                  }
                  if (mediaType === 'downloads') {
                     return <Text style={styles.emptyText}>Aucun média téléchargé. Utilisez l’icône de téléchargement depuis un film ou un épisode.</Text>;
                  }
                  if (search.length > 0) {
                     return <Text style={styles.emptyText}>Aucun résultat trouvé pour votre recherche.</Text>;
                  }
                  return (
                     <Text style={styles.emptyText}>
                       Recherchez {mediaType === 'anime' ? 'un anime' : 'un film ou une série'} pour commencer.
                     </Text>
                  );
                }

                const renderCard = (item: typeof dataToDisplay[number], idx: number) => (
                  <HorusMediaCard
                    key={item.sourceOffline?.id ?? watchedMediaKey(item)}
                    watched={Boolean(watchedMedia[watchedMediaKey(item)])}
                    onToggleWatched={mediaType === 'wishlist' ? () => toggleWatched(item) : undefined}
                    title={item.title}
                    subtitle={mediaType === 'downloads' ? 'hors ligne' : item.type}
                    highlightText={
                      mediaType === 'downloads' && item.sourceOffline
                        ? formatByteCount(item.sourceOffline.sizeBytes)
                        : undefined
                    }
                    imageUrl={item.coverUrl}
                    index={idx}
                    onLongPress={item.sourceOffline
                      ? () => deleteOfflineMedia(item.sourceOffline!)
                      : undefined}
                    onPress={() => {
                      if (mediaType === 'downloads' && item.sourceOffline) {
                        void playOfflineMedia(item.sourceOffline);

                      } else {
                        // Comportement normal pour la recherche ou la wishlist
                        openMedia(item as SearchResult);
                      }
                    }}
                  />
                );
                if (mediaType === 'wishlist') {
                  return [
                    <Text key="wishlist-hint" style={styles.offlineHint}>
                      Marquez un titre comme vu sans le retirer de votre liste. Ce statut concerne le titre entier et reste indépendant de l’historique.
                    </Text>,
                    ...groupLibraryMedia(dataToDisplay).flatMap(group => [
                      <Text key={`category-${group.type}`} accessibilityRole="header" style={[styles.offlineHint, { color: HUD.text, fontFamily: FONT.mono, fontSize: 18, marginTop: 12 }]}>
                        {group.title} · {group.items.length}
                      </Text>,
                      ...group.items.map(renderCard),
                    ]),
                  ];
                }
                return dataToDisplay.map(renderCard);
              })()}
            </View>
          )}
        </ScrollView>

        {/* Overlay Détails du média (Phase 4 Cyber UI) */}
        <HorusMediaDetailsOverlay
          visible={!!selectedMedia && !isEpisodeListVisible}
          onClose={() => {
            mediaRequestIdRef.current += 1;
            setSelectedMedia(null);
            setEpisodes([]);
            setIsLoadingEpisodes(false);
            setCatalog({ status: 'none' });
            setPlaybackUnavailable(false);
          }}
          media={selectedMedia ? {
            id: selectedMedia.id,
            title: selectedMedia.title,
            imageUrl: selectedMedia.coverUrl || '',
            type: selectedMedia.type,
            providerId: selectedMedia.providerId,
          } : null}
          isLoading={isLoadingEpisodes}
          catalog={catalog}
          playbackUnavailable={playbackUnavailable}
          onInitStream={() => {
            if (seasonKeys.length === 1 && seasonGroups[seasonKeys[0]].length === 1) {
              extractStreamsAndCast(seasonGroups[seasonKeys[0]][0]);
            } else {
              setIsEpisodeListVisible(true);
            }
          }}
          onDownload={
            Platform.OS === 'android' &&
            seasonKeys.length === 1 &&
            seasonGroups[seasonKeys[0]].length === 1
              ? () => downloadEpisodeForOffline(seasonGroups[seasonKeys[0]][0])
              : undefined
          }
          isDownloading={Boolean(downloadingEpisodeId)}
          isDownloaded={Boolean(
            selectedMedia &&
            seasonKeys.length === 1 &&
            seasonGroups[seasonKeys[0]].length === 1 &&
            offlineMedia.some(item =>
              item.media.id === selectedMedia.id &&
              item.episode.id === seasonGroups[seasonKeys[0]][0].id
            )
          )}
        />

        {/* Phase 5 : Liste des épisodes Cyber UI */}
        <HorusEpisodeList
          key={selectedMedia ? historyMediaKey(selectedMedia) : 'empty'}
          allEpisodes={episodes}
          visible={isEpisodeListVisible}
          onClose={() => setIsEpisodeListVisible(false)}
          seasonKeys={seasonKeys}
          selectedSeason={selectedSeason}
          onSelectSeason={setSelectedSeason}
          episodes={seasonGroups[selectedSeason] || []}
          isExtracting={isExtracting}
          onPlayEpisode={(ep) => extractStreamsAndCast(ep)}
          onDownloadEpisode={Platform.OS === 'android'
            ? (episode) => downloadEpisodeForOffline(episode)
            : undefined}
          downloadedEpisodeIds={selectedMedia
            ? offlineMedia
                .filter(item => item.media.id === selectedMedia.id)
                .map(item => item.episode.id)
            : []}
          onDownloadEpisodes={Platform.OS === 'android' && selectedMedia?.type !== 'movie'
            ? (episodes, language) => void downloadSelectedEpisodes(episodes, language) : undefined}
          downloadingEpisodeId={downloadingEpisodeId}
          isLoading={isLoadingEpisodes}
        />

        {/* --- Modal de sélection de la langue (façon Bottom Sheet) --- */}
        <HudModal visible={isLangModalVisible} onRequestClose={() => setIsLangModalVisible(false)} align="fill">
          <View style={styles.langModalOverlay}>
            <View style={styles.langModalContent}>
              <Text style={styles.langModalTitle}>Choisir la version</Text>

              {sortStreamLanguages(Object.keys(availableLanguages)).map((lang) => (
                <TouchableOpacity
                  key={lang}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: lang === checkedLanguage }}
                  style={[styles.langButton, lang === checkedLanguage && styles.langButtonChecked]}
                  onPress={() => setCheckedLanguage(lang)}
                >
                  <Text style={[styles.langButtonText, lang === checkedLanguage && styles.langButtonTextChecked]}>
                    {lang === checkedLanguage ? '◉' : '○'} {lang}
                  </Text>
                  <Text style={styles.langButtonSubtext}>
                    {lang === 'VOSTFR'
                      ? 'Audio original • sous-titres DLNA non garantis'
                      : lang === 'VO'
                        ? 'Audio original'
                        : `${availableLanguages[lang].length} serveur(s)`}
                  </Text>
                </TouchableOpacity>
              ))}

              <TouchableOpacity
                accessibilityRole="button"
                disabled={!checkedLanguage}
                style={styles.langPlayButton}
                onPress={() => { if (checkedLanguage) void handleLanguageSelect(checkedLanguage); }}
              >
                <Text style={styles.langPlayText}>{checkedLanguage ? `LIRE EN ${checkedLanguage}` : 'LIRE'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.langCancelButton}
                onPress={() => setIsLangModalVisible(false)}
              >
                <Text style={styles.langCancelText}>Annuler</Text>
              </TouchableOpacity>
            </View>
          </View>
        </HudModal>

        {/* Lecteur Vidéo en plein écran */}
        {allStreams.length > 0 && (
          <Modal
            visible={true}
            animationType="fade"
            onRequestClose={closePlayer}
          >
            <VideoPlayer
              key={`${localPlayback ? historyMediaKey(localPlayback.media) : ""}:${localPlayback?.episode.id}:${currentStreamIndex}:${allStreams[currentStreamIndex].url}`}
              stream={allStreams[currentStreamIndex]}
              onClose={closePlayer}
              onError={
                currentStreamIndex + 1 < allStreams.length || alternateLocalLanguage
                  ? () => { void tryNextStream(); }
                  : undefined
              }
              errorActionLabel={
                currentStreamIndex + 1 < allStreams.length
                  ? 'Essayer un autre serveur'
                  : alternateLocalLanguage
                    ? `Essayer en ${alternateLocalLanguage}`
                    : undefined
              }
              resumeAt={localPlayback ? historyResumeAt(history, localPlayback.media, localPlayback.episode) : 0}
              onPlaybackStarted={() => {
                if (localPlayback) recordPlaybackInHistory(localPlayback);
              }}
              onPlaybackProgress={(position, duration) => {
                if (localPlayback) updateHistoryProgress(localPlayback.media, localPlayback.episode, position, duration);
              }}
            />
          </Modal>
        )}

        {/* Modale de Sélection Cast / DLNA */}
        <UnifiedCastModal
          visible={isUnifiedCastModalVisible}
          onClose={() => setIsUnifiedCastModalVisible(false)}
          onSelectCast={(mode, quality) => {
            setIsTvModeEnabled(true);
            setRemoteDeliveryMode(mode);
            setRemoteCacheQuality(quality);
          }}
          onSelectDlna={(device, mode, quality) => {
            setActiveDlnaDevice(device);
            setIsTvModeEnabled(true);
            setRemoteDeliveryMode(mode);
            setRemoteCacheQuality(quality);
          }}
        />

        <HudModal visible={isCachingMedia || !!offlineBatch} onRequestClose={() => {
            cacheCancelledRef.current = true;
            if (offlineBatchRef.current) offlineBatchRef.current.cancelled = true;
            if (downloadingEpisodeId || offlineBatchRef.current) setPendingOfflineDownload(null);
            LocalVideoProxy.cancelCache().catch(console.error);
          }} align="fill">
          <View style={styles.cacheModalOverlay}>
            <View style={styles.cacheModalContent}>
              <ActivityIndicator size="large" color={HUD.cyan} />
              <Text style={styles.cacheModalTitle}>
                {offlineBatch ? `Épisode ${offlineBatch.index} / ${offlineBatch.total} · ${offlineBatch.language}` : downloadingEpisodeId ? 'Téléchargement hors ligne' : 'Préparation pour la TV'}
              </Text>
              {offlineBatch && <Text style={styles.cacheModalText}>{offlineBatch.title}</Text>}
              <Text style={styles.cacheModalText}>
                {cacheProgress.phase === 'optimizing'
                  ? 'Conversion en MP4'
                  : `Téléchargement complet du média en ${remoteCacheQuality}p`}
              </Text>
              {cacheProgress.phase === 'optimizing' ? (
                <Text style={styles.cacheModalProgress}>
                  {Math.round((cacheProgress.phaseProgress || 0) * 100)} %
                </Text>
              ) : (
                <Text style={styles.cacheModalProgress}>
                  {formatByteCount(cacheProgress.bytesDownloaded)}
                  {cacheProgress.totalBytes
                    ? ` / ${cacheProgress.totalBytesEstimated ? '~' : ''}${formatByteCount(cacheProgress.totalBytes)}`
                    : ' téléchargés'}
                </Text>
              )}
              {cacheProgress.phase === 'optimizing' || cacheProgress.totalBytes ? (
                <View style={styles.cacheProgressTrack}>
                  <View
                    style={[
                      styles.cacheProgressFill,
                      {
                        width: `${Math.min(
                          100,
                          cacheProgress.phase === 'optimizing'
                            ? (cacheProgress.phaseProgress || 0) * 100
                            : (cacheProgress.bytesDownloaded / (cacheProgress.totalBytes || 1)) * 100
                        )}%`,
                      },
                    ]}
                  />
                </View>
              ) : (
                <Text style={styles.cacheModalHint}>
                  Calcul de la taille estimée du flux HLS…
                </Text>
              )}
              <TouchableOpacity
                style={styles.cacheCancelButton}
                onPress={() => {
                  cacheCancelledRef.current = true;
                  if (offlineBatchRef.current) offlineBatchRef.current.cancelled = true;
                  if (downloadingEpisodeId || offlineBatchRef.current) setPendingOfflineDownload(null);
                  LocalVideoProxy.cancelCache().catch(console.error);
                }}
              >
                <Text style={styles.cacheCancelText}>{offlineBatch ? "Annuler les téléchargements restants" : "Annuler"}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </HudModal>

        {/* Télécommande Cast */}
        {isCastRemoteVisible && (
          <Modal visible={true} animationType="slide" transparent={false} onRequestClose={() => setIsCastRemoteVisible(false)}>
            <CastController 
              onClose={() => {
                setIsCastRemoteVisible(false);
              }}
              dlnaDevice={activeDlnaDevice}
              dlnaTitle={pendingCastInfo?.title}
              canSeek={remotePlayback?.canSeek ?? true}
              expectedDurationSeconds={remotePlayback?.durationSeconds}
              playbackNotice={remotePlayback?.playbackNotice}
              hasPreviousEpisode={hasPreviousRemoteEpisode}
              hasNextEpisode={hasNextRemoteEpisode}
              isChangingEpisode={isChangingRemoteEpisode}
              onPreviousEpisode={() => changeRemoteEpisode(-1)}
              onNextEpisode={() => changeRemoteEpisode(1)}
              onStopped={() => {
                void finishRemotePlayback();
              }}
              onRequestDisconnect={() => {
                setIsCastRemoteVisible(false);
                setIsDisconnectModalVisible(true);
              }}
            />
          </Modal>
        )}

        {/* Modale de déconnexion */}
        <DisconnectModal
          visible={isDisconnectModalVisible}
          deviceName={activeDlnaDevice ? activeDlnaDevice.name : 'Chromecast'}
          onClose={() => setIsDisconnectModalVisible(false)}
          onConfirm={() => {
            if (activeDlnaDevice) {
              dlnaController.stop(activeDlnaDevice.controlUrl).catch(() => {});
              setActiveDlnaDevice(null);
            }
            if (castSession) {
              CastContext.getSessionManager().endCurrentSession(true).catch(console.error);
            }
            setIsTvModeEnabled(false);
            void finishRemotePlayback();
            setIsCastRemoteVisible(false);
            setIsDisconnectModalVisible(false);
          }}
        />

      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = hudStyles(() => ({
  container: { flex: 1, backgroundColor: HUD.bg },

  header: { paddingHorizontal: 20, marginTop: 20, marginBottom: 20 },
  appTitle: { color: HUD.text, fontFamily: FONT.mono, fontSize: 28, marginBottom: 15, letterSpacing: -0.5 },

  pillsContainer: { flexDirection: 'row', marginBottom: 15 },
  pill: { 
    paddingVertical: 10, 
    paddingHorizontal: 20, 
    backgroundColor: HUD.bg, 
    marginRight: 12, 
    borderWidth: 1, 
    borderColor: HUD.line,
    borderLeftWidth: 3 // Cyber edge
  },
  pillActive: { 
    backgroundColor: tint(0.05), 
    borderColor: HUD.cyan,
    borderLeftColor: HUD.cyan,
  },
  pillText: { color: HUD.label, letterSpacing: 1, fontFamily: FONT.mono, fontSize: 12, textTransform: 'uppercase' },
  pillTextActive: { color: HUD.cyan },

  searchInput: { backgroundColor: HUD.panel, color: HUD.text, paddingHorizontal: 20, paddingVertical: 15, fontFamily: FONT.mono, fontSize: 16, borderWidth: 1, borderColor: HUD.line },

  scrollContent: { paddingBottom: 40 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 15, justifyContent: 'space-between' },
  card: { width: '48%', marginBottom: 15, backgroundColor: HUD.panel, overflow: 'hidden', borderWidth: 1, borderColor: 'transparent' },
  cardImage: { width: '100%', height: 220, resizeMode: 'cover' },
  cardInfo: { padding: 12 },
  cardTitle: { color: HUD.text, fontFamily: FONT.mono, fontSize: 14, marginBottom: 4 },
  cardSubtitle: { color: HUD.cyan, fontFamily: FONT.mono, fontSize: 12, textTransform: 'capitalize' },

  emptyText: { color: HUD.textDim, textAlign: 'center', width: '100%', marginTop: 20, paddingHorizontal: 20, lineHeight: 22 },
  offlineHint: { color: HUD.label, width: '100%', marginBottom: 14, paddingHorizontal: 5, fontFamily: FONT.mono, fontSize: 12, lineHeight: 18 },

  // Modal Custom Styling
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  modalTitle: { color: HUD.text, fontFamily: FONT.display, fontSize: 18, letterSpacing: 3 },
  modalSubtitle: { color: HUD.cyan, fontFamily: FONT.mono, fontSize: 14, marginTop: 4, letterSpacing: 1 },
  closeBtn: { width: 40, height: 40, backgroundColor: 'rgba(255,255,255,0.1)', justifyContent: 'center', alignItems: 'center', marginLeft: 15 },
  closeBtnText: { color: HUD.text, fontFamily: FONT.mono, fontSize: 16 },

  // Season Tabs
  seasonContainer: { marginBottom: 15 },
  seasonTab: { paddingVertical: 10, paddingHorizontal: 18, backgroundColor: 'rgba(255,255,255,0.05)', marginRight: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' },
  seasonTabActive: { backgroundColor: HUD.cyan, borderColor: HUD.cyan },
  seasonTabText: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 14 },
  seasonTabTextActive: { color: HUD.text },

  // Episodes List
  episodesList: { flex: 1 },
  episodeCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.05)', padding: 12, marginBottom: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.05)' },
  episodeNumber: { width: 40, justifyContent: 'center', alignItems: 'center' },
  episodeNumberText: { color: HUD.textDim, fontFamily: FONT.mono, fontSize: 16 },
  episodeInfo: { flex: 1, paddingHorizontal: 10 },
  episodeText: { color: HUD.text, fontFamily: FONT.mono, fontSize: 15 },
  playIconBox: { width: 36, height: 36, backgroundColor: tint(0.2), justifyContent: 'center', alignItems: 'center' },
  playIconText: { color: HUD.cyan, fontFamily: FONT.mono, fontSize: 12, marginLeft: 2 },

  // --- Modale Langues (Bottom Sheet) ---
  langModalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'transparent'
  },
  langModalContent: {
    backgroundColor: HUD.panel,
    padding: 25,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 25
  },
  langModalTitle: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 20,
    marginBottom: 20,
    textAlign: 'center'
  },
  langButton: {
    backgroundColor: HUD.line,
    padding: 16,
    marginBottom: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)'
  },
  langButtonText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 16,
    letterSpacing: 0.5
  },
  langButtonChecked: {
    borderColor: HUD.cyan,
    backgroundColor: HUD.cyanWash,
  },
  langButtonTextChecked: {
    color: HUD.cyan,
  },
  langPlayButton: {
    marginTop: 4,
    padding: 16,
    alignItems: 'center',
    backgroundColor: HUD.cyan,
  },
  langPlayText: {
    color: HUD.bg,
    fontFamily: FONT.mono,
    fontSize: 15,
    letterSpacing: 2,
  },
  langButtonSubtext: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 12,
  },
  langCancelButton: {
    marginTop: 10,
    padding: 16,
    alignItems: 'center'
  },
  langCancelText: {
    color: HUD.textDim,
    fontFamily: FONT.mono,
    fontSize: 16,
  },
  cacheModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 28,
    backgroundColor: 'transparent',
  },
  cacheModalContent: {
    padding: 24,
    borderWidth: 1,
    borderColor: tint(0.28),
    backgroundColor: HUD.panel,
    alignItems: 'center',
  },
  cacheModalTitle: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 20,
    marginTop: 18,
  },
  cacheModalText: {
    color: HUD.textDim,
    fontFamily: FONT.mono,
    fontSize: 14,
    marginTop: 8,
  },
  cacheModalProgress: {
    color: HUD.cyan,
    fontFamily: FONT.mono,
    fontSize: 15,
    marginTop: 18,
  },
  cacheProgressTrack: {
    width: '100%',
    height: 7,
    overflow: 'hidden',
    backgroundColor: HUD.line,
    marginTop: 14,
  },
  cacheProgressFill: {
    height: '100%',
    backgroundColor: HUD.cyan,
  },
  cacheModalHint: {
    color: HUD.label,
    fontFamily: FONT.mono,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 14,
  },
  cacheCancelButton: {
    marginTop: 22,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: HUD.line,
  },
  cacheCancelText: {
    color: HUD.text,
    fontFamily: FONT.mono,
    fontSize: 15,
  }
}));
