import type { Episode, ProviderId, SearchResult, Stream } from '@horus/core';
import type { OfflineMediaItem } from '../store/useUserStore';

/**
 * Media cached for the TV is a complete download: it joins the offline library
 * so a failed or stopped cast does not force a second download.
 */
export interface TvCacheContext {
  media: SearchResult;
  episode: Episode;
  /** Display title of the episode or film. */
  title: string;
}

/**
 * True when this episode is already in the offline library, whatever its
 * language: adding it again would replace the entry and orphan its file.
 */
export const isEpisodeOffline = (
  offline: OfflineMediaItem[],
  context: TvCacheContext,
  providerOf: (media: { id: string | number; type: SearchResult['type']; providerId?: ProviderId }) => ProviderId,
) =>
  offline.some(item =>
    providerOf(item.media) === providerOf(context.media) &&
    String(item.media.id) === String(context.media.id) &&
    item.episode.id === context.episode.id
  );

export const offlineItemFromTvCache = (
  cacheId: string,
  context: TvCacheContext,
  language: string,
  stream: Stream,
  downloadedAt = Date.now(),
): OfflineMediaItem => ({
  id: cacheId,
  media: {
    id: context.media.id,
    title: context.media.title,
    imageUrl: context.media.coverUrl || '',
    type: context.media.type,
    providerId: context.media.providerId,
  },
  episode: context.episode,
  title: context.title,
  language,
  contentType: stream.contentType || 'video/mp4',
  sizeBytes: stream.sizeBytes || 0,
  durationSeconds: stream.durationSeconds,
  seekable: stream.seekable ?? false,
  downloadedAt,
});
