export type ProviderId = 'anime-sama' | 'all-anime' | 'french-stream' | 'vidzy';

export interface SearchResult {
  id: string; // URL path or unique identifier (e.g. "/catalogue/naruto")
  title: string;
  coverUrl?: string; // Standardized thumbnail URL
  type: 'movie' | 'series' | 'anime';
  providerId: ProviderId;
}

export interface Episode {
  id: string; // URL or identifier for specific episode
  number: string | number;
  title?: string;
  // Anime-sama season locator, kept separate from the legacy episode id/history key.
  sourceContext?: { seasonUrl: string; episodeIndex: number };
}

export interface Stream {
  url: string; // Direct stream URL (.m3u8, .mp4, etc.)
  language: string; // "VF", "VOSTFR", etc.
  quality?: string; // "1080p", "720p", "auto"
  server: string; // "Sendvid", "Vidmoly", "Smoothpre", etc.
  format?: 'hls' | 'file'; // Explicit hint when the URL does not expose its container
  contentType?: string; // MIME type when it cannot be inferred from the URL
  durationSeconds?: number; // Known duration for cached/seekable files
  sizeBytes?: number; // Known byte size for DLNA metadata and range playback
  seekable?: boolean; // Native validation result for cached media
  headers?: Record<string, string>; // HTTP headers needed for playback (e.g. Referer)
}

export interface HorusProvider {
  name: string;
  search(query: string): Promise<SearchResult[]>;
  getEpisodes(mediaId: string, media?: Pick<SearchResult, 'type'>): Promise<Episode[]>;
  getStreams(episodeId: string, episode?: Episode, media?: Pick<SearchResult, 'type'>): Promise<Stream[]>;
}

export function normalizeStreamLanguage(language?: string): string {
  const normalized = (language || 'VF')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '');

  if (['VF', 'VF1', 'VF2', 'VFF', 'VFFR', 'VFQ', 'FRENCH', 'TRUEFRENCH', 'FR'].includes(normalized)) {
    return 'VF';
  }
  if (['VOSTFR', 'VOSTFR1', 'VOSTFR2', 'VOST', 'SUBFR', 'FRENCHSUB', 'SUB'].includes(normalized)) {
    return 'VOSTFR';
  }
  if (['VO', 'EN', 'ENG', 'ENGLISH', 'VOSTA'].includes(normalized)) {
    return 'VO';
  }

  return normalized || 'VF';
}

export function sortStreamLanguages(languages: string[]): string[] {
  const priorities: Record<string, number> = {
    VF: 0,
    VOSTFR: 1,
    VO: 2,
  };

  return [...languages].sort((left, right) => {
    const leftPriority = priorities[normalizeStreamLanguage(left)] ?? 10;
    const rightPriority = priorities[normalizeStreamLanguage(right)] ?? 10;
    return leftPriority - rightPriority || left.localeCompare(right);
  });
}

/** Versions a user can prefer in the settings, in the default order. */
export const STREAM_LANGUAGE_CHOICES = ['VF', 'VOSTFR', 'VO'] as const;
export type PreferredStreamLanguage = typeof STREAM_LANGUAGE_CHOICES[number];

const LANGUAGE_FALLBACKS: Record<PreferredStreamLanguage, PreferredStreamLanguage[]> = {
  VF: ['VF', 'VOSTFR', 'VO'],
  VOSTFR: ['VOSTFR', 'VO', 'VF'],
  VO: ['VO', 'VOSTFR', 'VF'],
};

export const isPreferredStreamLanguage = (value: unknown): value is PreferredStreamLanguage =>
  typeof value === 'string' && (STREAM_LANGUAGE_CHOICES as readonly string[]).includes(value);

/**
 * The version to preselect among those offered: the preferred one, else the
 * closest (original audio before French audio for VO/VOSTFR fans), else the
 * first in the usual order.
 */
export function pickStreamLanguage(available: string[], preferred?: string): string | undefined {
  const sorted = sortStreamLanguages(available);
  const wanted = normalizeStreamLanguage(preferred);
  const order = isPreferredStreamLanguage(wanted) ? LANGUAGE_FALLBACKS[wanted] : LANGUAGE_FALLBACKS.VF;
  for (const language of order) {
    const match = sorted.find(item => normalizeStreamLanguage(item) === language);
    if (match) return match;
  }
  return sorted[0];
}

/**
 * Audio rendition wanted in a multi-language HLS master for this version:
 * French for VF, the original language for VO/VOSTFR, none otherwise.
 */
export function wantedAudioLanguage(language?: string): 'fr' | 'orig' | null {
  const normalized = normalizeStreamLanguage(language);
  if (normalized === 'VF') return 'fr';
  if (normalized === 'VO' || normalized === 'VOSTFR') return 'orig';
  return null;
}

const isFrenchAudio = (language?: string) => /^(fr|fra|fre)(-|$)/i.test(language ?? '');

/**
 * Index of the audio track to play for the wanted audio among a player's
 * tracks (by language code), or -1 to keep the player's choice.
 */
export function chooseAudioTrack(languages: (string | undefined)[], wanted: 'fr' | 'orig' | null): number {
  if (wanted === 'fr') return languages.findIndex(language => isFrenchAudio(language));
  if (wanted === 'orig') return languages.findIndex(language => !!language && !isFrenchAudio(language));
  return -1;
}

export function sortStreamsForRemotePlayback(streams: Stream[]): Stream[] {
  return streams
    .map((stream, index) => ({ stream, index }))
    .sort((left, right) => {
      const formatDifference =
        (inferStreamFormat(left.stream) === 'file' ? 0 : 1) -
        (inferStreamFormat(right.stream) === 'file' ? 0 : 1);
      return formatDifference || left.index - right.index;
    })
    .map(({ stream }) => stream);
}

export function groupStreamsByLanguage(streams: Stream[]): Record<string, Stream[]> {
  return streams.reduce((grouped, stream) => {
    const lang = normalizeStreamLanguage(stream.language);
    
    if (!grouped[lang]) {
      grouped[lang] = [];
    }
    
    grouped[lang].push(stream);
    return grouped;
  }, {} as Record<string, Stream[]>);
}

export function inferStreamFormat(
  stream: Pick<Stream, 'url' | 'format'>
): NonNullable<Stream['format']> {
  if (stream.format) return stream.format;

  const pathname = stream.url.split(/[?#]/, 1)[0].toLowerCase();
  return /\.(?:m3u8|m3u)$/.test(pathname) ? 'hls' : 'file';
}

export function formatRemoteMediaTitle(
  media: Pick<SearchResult, 'title' | 'type'>,
  episode: Episode
): string {
  if (media.type === 'movie') return media.title;

  const episodeLabel = `Ep ${episode.number}`;
  const seasonMatch = episode.title?.match(/(?:saison|season)\s+[\w.-]+/i);
  if (!seasonMatch) return `${media.title} - ${episodeLabel}`;

  const seasonLabel = seasonMatch[0].replace(/^season/i, 'Saison');
  if (media.title.toLowerCase().includes(seasonLabel.toLowerCase())) {
    return `${media.title} - ${episodeLabel}`;
  }

  return `${media.title} - ${seasonLabel} - ${episodeLabel}`;
}

export function parseDlnaTime(value?: string): number {
  if (!value || value === 'NOT_IMPLEMENTED') return 0;

  const parts = value.split(':');
  if (parts.length !== 3) return 0;

  const [hours, minutes, seconds] = parts.map(Number);
  if (![hours, minutes, seconds].every(Number.isFinite)) return 0;

  return Math.max(0, hours * 3600 + minutes * 60 + seconds);
}

export function formatDlnaTime(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  return [hours, minutes, seconds]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

export function formatPlaybackTime(totalSeconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }

  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function selectPlaybackDuration(
  expectedDurationSeconds: number | undefined,
  reportedDurationSeconds: number,
  canSeek: boolean
): number {
  if (
    expectedDurationSeconds !== undefined &&
    Number.isFinite(expectedDurationSeconds) &&
    expectedDurationSeconds > 0
  ) {
    return expectedDurationSeconds;
  }
  if (!canSeek || !Number.isFinite(reportedDurationSeconds)) return 0;
  return Math.max(0, reportedDurationSeconds);
}
