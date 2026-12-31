import axios from 'axios';
import { fetchCatalogDetails } from '../catalog';
import { Episode, HorusProvider, SearchResult, Stream } from '../types';
import { isPromotionalMediaUrl } from '../utils/FsvidExtractor';
import { HttpClient } from '../utils/HttpClient';
import { isVidzyEpisodeForMedia } from './Vidzy';

/*
 * Moviez (api.moviez.ac) serves a player per TMDB id, in front of uqload files.
 * See docs/AUDIT-FS2-2026-12-25.md. The player page carries a signed token valid
 * for 15 minutes; POST /api/v2/stream exchanges it for the HLS link, valid for
 * four hours. The token is never stored: it is read and spent at playback time.
 *
 * Catalogue identities stay `vidzy::…`: libraries, histories and HorusApi carry
 * them, and they only hold the TMDB id.
 */

const MOVIEZ_ORIGIN = 'https://api.moviez.ac';
const MAX_SEASON_EPISODES = 500;

export type MoviezLanguage = 'vf' | 'vostfr' | 'vo';
const LANGUAGES: MoviezLanguage[] = ['vf', 'vostfr', 'vo'];
const DEFAULT_LANGUAGES: MoviezLanguage[] = ['vf', 'vostfr'];

interface MoviezAvailability {
  available: boolean;
  tmdb_id?: number;
  detectedType?: 'movie' | 'series';
  title?: string;
  languages?: string[];
  seasons?: number;
}

interface HorusCatalogResponse {
  results?: SearchResult[];
}

/** What a player was issued for: `movie|550|0|0|vf|exp` or `tv|1396|1|1|vf|exp`. */
export interface MoviezToken {
  type: 'movie' | 'tv';
  tmdbId: string;
  season: number;
  episode: number;
  language: string;
  /** Unix seconds. */
  expiresAt: number;
}

interface MoviezTarget {
  type: 'movie' | 'tv';
  tmdbId: string;
  season?: number;
  episode?: number;
  language: MoviezLanguage;
}

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Base64url to ASCII, without relying on atob or Buffer (Hermes, Node and WebViews). */
const decodeBase64Url = (value: string): string | null => {
  const input = value.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!input || input.length % 4 === 1 || /[^A-Za-z0-9+/]/.test(input)) return null;
  let bits = 0;
  let buffer = 0;
  let output = '';
  for (const char of input) {
    buffer = (buffer << 6) | BASE64.indexOf(char);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return output;
};

export const decodeMoviezToken = (token: string): MoviezToken | null => {
  const payload = decodeBase64Url(token.split('.')[0] ?? '');
  const match = payload?.match(/^(movie|tv)\|(\d{1,9})\|(\d{1,4})\|(\d{1,5})\|([a-z]{1,10})\|(\d{9,11})$/);
  if (!match) return null;
  return {
    type: match[1] as MoviezToken['type'],
    tmdbId: match[2],
    season: Number(match[3]),
    episode: Number(match[4]),
    language: match[5],
    expiresAt: Number(match[6]),
  };
};

/** The token and title of a Moviez player page, or null when it carries none. */
export const readMoviezPlayer = (html: string): { token: string; title: string } | null => {
  const json = html.match(/window\.P2\s*=\s*(\{[^<]{1,2000}?\})\s*;/)?.[1];
  if (!json) return null;
  let config: unknown;
  try {
    config = JSON.parse(json);
  } catch {
    return null;
  }
  const token = (config as { t?: unknown } | null)?.t;
  if (typeof token !== 'string' || !/^[\w-]{8,512}\.[\w-]{8,512}$/.test(token)) return null;
  const title = html.match(/<title>([^<]{1,300})<\/title>/i)?.[1]?.trim() ?? '';
  return { token, title };
};

export const isUsableMoviezHls = (candidate: unknown): candidate is string => {
  if (typeof candidate !== 'string') return false;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' && /\.m3u8$/i.test(url.pathname) && !isPromotionalMediaUrl(candidate);
  } catch {
    return false;
  }
};

const parseMediaId = (mediaId: string) => {
  const match = mediaId.match(/^vidzy::(\d{1,9})$/);
  if (!match) throw new Error('Identifiant de média invalide');
  return match[1];
};

const playerPath = (target: MoviezTarget) => target.type === 'tv'
  ? `/serie/${target.tmdbId}/${target.season}/${target.episode}?lang=${target.language}`
  : `/${target.tmdbId}?lang=${target.language}`;

/** Total of the #EXTINF durations of a media playlist, in seconds. */
export const playlistDuration = (playlist: string): number =>
  playlist.split(/\r?\n/).reduce((total, line) => {
    const match = line.match(/^#EXTINF:\s*([\d.]+)/);
    return match ? total + (Number.parseFloat(match[1]) || 0) : total;
  }, 0);

const hlsAttribute = (line: string, name: string) =>
  line.match(new RegExp(`(?:^|[:,])${name}=(?:"([^"]*)"|([^,]*))`))?.slice(1).find(value => value !== undefined);

const isFrench = (language?: string) => /^(fr|fra|fre)(-|$)/i.test(language ?? '');

/**
 * The audio rendition a player picks for this language (French for VF, the
 * original language otherwise) and the first video variant, as absolute URLs.
 * Null when the master has no separate audio renditions to compare.
 */
export const audioCheckTargets = (
  master: string,
  masterUrl: string,
  language: MoviezLanguage
): { audio: string; video: string } | null => {
  const lines = master.split(/\r?\n/).map(line => line.trim());
  const renditions = lines
    .filter(line => line.startsWith('#EXT-X-MEDIA:') && hlsAttribute(line, 'TYPE') === 'AUDIO')
    .map(line => ({
      language: hlsAttribute(line, 'LANGUAGE'),
      uri: hlsAttribute(line, 'URI'),
      isDefault: hlsAttribute(line, 'DEFAULT') === 'YES',
    }))
    .filter(rendition => rendition.uri);
  const variant = lines.findIndex(line => line.startsWith('#EXT-X-STREAM-INF'));
  const videoUri = variant >= 0 ? lines.slice(variant + 1).find(line => line && !line.startsWith('#')) : undefined;
  if (!renditions.length || !videoUri) return null;
  const audio = (language === 'vf'
    ? renditions.find(rendition => isFrench(rendition.language))
    : renditions.find(rendition => rendition.language && !isFrench(rendition.language)))
    ?? renditions.find(rendition => rendition.isDefault) ?? renditions[0];
  return { audio: new URL(audio.uri!, masterUrl).href, video: new URL(videoUri, masterUrl).href };
};

/** Audio shorter than the video by more than this share and this many seconds is a truncated upload. */
const MIN_AUDIO_SHARE = 0.9;
const MIN_AUDIO_GAP_SECONDS = 120;

export const isAudioTruncated = (audioSeconds: number, videoSeconds: number) =>
  audioSeconds > 0 && videoSeconds > 0 &&
  audioSeconds < videoSeconds * MIN_AUDIO_SHARE && videoSeconds - audioSeconds > MIN_AUDIO_GAP_SECONDS;

const formatDuration = (seconds: number) => {
  const minutes = Math.round(seconds / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}` : `${minutes} min`;
};

const isHttpStatus = (error: unknown, status: number) =>
  axios.isAxiosError(error) && error.response?.status === status;

export class MoviezProvider implements HorusProvider {
  name = 'Moviez';
  private http = HttpClient.create(MOVIEZ_ORIGIN, `${MOVIEZ_ORIGIN}/`);
  private manifestHttp = HttpClient.create();
  private catalogApiUrl?: string;

  constructor(options: { catalogApiUrl?: string } = {}) {
    this.catalogApiUrl = options.catalogApiUrl?.replace(/\/+$/, '');
  }

  /** Untyped: a film and a series sharing a TMDB id both answer as the film. */
  private async check(tmdbId: string): Promise<MoviezAvailability | null> {
    try {
      const { data } = await this.http.get(`/api/check/${tmdbId}`, { headers: { Accept: 'application/json' } });
      const availability = typeof data === 'string' ? JSON.parse(data) : data;
      return availability && typeof availability === 'object' && String(availability.tmdb_id) === tmdbId
        ? availability as MoviezAvailability : null;
    } catch {
      return null;
    }
  }

  /**
   * Loads a player page. A title Moviez lacks answers 404; a page issued for
   * another title, type, episode or language (redirect, language fallback) is
   * refused too.
   */
  private async loadPlayer(target: MoviezTarget): Promise<{ token: string; title: string } | null> {
    let html: string;
    try {
      const { data } = await this.http.get(playerPath(target));
      html = String(data);
    } catch (error) {
      if (isHttpStatus(error, 404)) return null;
      throw error;
    }
    const player = readMoviezPlayer(html);
    const token = player && decodeMoviezToken(player.token);
    if (!player || !token) return null;
    const matches = token.type === target.type && token.tmdbId === target.tmdbId &&
      token.language === target.language &&
      (target.type === 'movie' || (token.season === target.season && token.episode === target.episode));
    return matches ? player : null;
  }

  private async exchange(target: MoviezTarget, token: string): Promise<string> {
    const { data } = await this.http.post('/api/v2/stream', { t: token }, {
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        // Moviez refuses the exchange without its own Referer or Origin.
        Referer: `${MOVIEZ_ORIGIN}${playerPath(target)}`,
        Origin: MOVIEZ_ORIGIN,
      },
    });
    const response = typeof data === 'string' ? JSON.parse(data) : data;
    if (!isUsableMoviezHls(response?.hls)) throw new Error('Flux Moviez invalide');
    return response.hls;
  }

  /**
   * Moviez can hand out a link whose uqload file is gone (404 on every try,
   * observed on 26/12/2026): read the master playlist before offering it.
   */
  private async verifyManifest(url: string): Promise<string> {
    const { data } = await this.manifestHttp.get(url, { responseType: 'text', headers: { Accept: '*/*' } });
    if (!String(data).trimStart().startsWith('#EXTM3U')) throw new Error('Manifeste Moviez invalide');
    return String(data);
  }

  /**
   * Some uqload files have a separate audio track that stops long before the
   * video (Harry Potter and the Goblet of Fire, VF: 41 min of audio for 2 h 37
   * of video, observed on 31/12/2026). Players freeze where the audio ends, so
   * such a file is refused and the next source is used. When the playlists
   * cannot be read, the stream is kept.
   */
  private async verifyAudioLength(master: string, url: string, language: MoviezLanguage) {
    const targets = audioCheckTargets(master, url, language);
    if (!targets) return;
    let audioSeconds: number;
    let videoSeconds: number;
    try {
      const [audio, video] = await Promise.all([targets.audio, targets.video].map(playlist =>
        this.manifestHttp.get(playlist, { responseType: 'text', headers: { Accept: '*/*' } })));
      audioSeconds = playlistDuration(String(audio.data));
      videoSeconds = playlistDuration(String(video.data));
    } catch {
      return;
    }
    if (isAudioTruncated(audioSeconds, videoSeconds)) {
      throw new Error(
        `Piste audio incomplète chez l’hébergeur (${formatDuration(audioSeconds)} de son ` +
        `pour ${formatDuration(videoSeconds)} de vidéo)`
      );
    }
  }

  private async resolveStream(target: MoviezTarget): Promise<Stream> {
    let player = await this.loadPlayer(target);
    if (!player) throw new Error('Langue ou épisode indisponible sur Moviez');
    let url: string;
    try {
      url = await this.exchange(target, player.token);
    } catch (error) {
      // The token lasts 15 minutes; a slow device may spend it late. Retry once.
      if (!isHttpStatus(error, 401)) throw error;
      player = await this.loadPlayer(target);
      if (!player) throw new Error('Langue ou épisode indisponible sur Moviez');
      url = await this.exchange(target, player.token);
    }
    const master = await this.verifyManifest(url);
    await this.verifyAudioLength(master, url, target.language);
    return {
      url,
      language: target.language.toUpperCase(),
      quality: 'auto',
      server: 'Moviez',
      format: 'hls',
      contentType: 'application/vnd.apple.mpegurl',
    };
  }

  async search(query: string): Promise<SearchResult[]> {
    const normalizedQuery = query.trim();
    if (/^\d{1,9}$/.test(normalizedQuery)) {
      // A numeric TMDB id can name both a film and a series: try both typed players.
      const results = await Promise.allSettled((['movie', 'series'] as const).map(async type => {
        const player = await this.loadPlayer(type === 'movie'
          ? { type: 'movie', tmdbId: normalizedQuery, language: 'vf' }
          : { type: 'tv', tmdbId: normalizedQuery, season: 1, episode: 1, language: 'vf' });
        const title = type === 'series'
          ? player?.title.replace(/\s+S\d+E\d+$/i, '').trim() : player?.title;
        return title ? [{ id: `vidzy::${normalizedQuery}`, title, type, providerId: 'vidzy' as const }] : [];
      }));
      return results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
    }
    if (!this.catalogApiUrl) {
      throw new Error('Le catalogue TMDB Horus n’est pas configuré');
    }
    const url = new URL('/v1/search', this.catalogApiUrl);
    url.searchParams.set('query', normalizedQuery);
    const { data } = await HttpClient.create().get<HorusCatalogResponse>(url.toString());
    return (data.results || []).map(result => ({
      ...result,
      id: `vidzy::${result.id}`,
      providerId: 'vidzy',
    }));
  }

  async getEpisodes(mediaId: string, media?: Pick<SearchResult, 'type'>): Promise<Episode[]> {
    const tmdbId = parseMediaId(mediaId);
    if (media?.type === 'anime') throw new Error('Type de média invalide');
    const film = [{ id: `vidzy::movie::${tmdbId}`, number: 1, title: 'Film' }];
    if (media?.type === 'movie') return film;
    if (!media) {
      // Old callers do not pass the catalogue type; ask Moviez, whose guess favours films.
      const availability = await this.check(tmdbId);
      if (!availability?.available) throw new Error('Ce média est indisponible sur Moviez');
      if (availability.detectedType === 'movie') return film;
    }

    // Moviez lists no episodes. TMDB's seasons give them; Moviez answers 404 for
    // an episode it lacks, reported when it is played.
    if (!this.catalogApiUrl) throw new Error('Le catalogue TMDB Horus n’est pas configuré');
    const details = await fetchCatalogDetails(this.catalogApiUrl,
      { id: mediaId, type: 'series', providerId: 'vidzy' });
    if (!details) throw new Error('Fiche TMDB de la série introuvable');
    const episodes = details.seasons
      .filter(season => Number.isSafeInteger(season.number) && season.number > 0 &&
        Number.isSafeInteger(season.episodeCount) && season.episodeCount > 0)
      .sort((a, b) => a.number - b.number)
      .flatMap(season => Array.from({ length: Math.min(season.episodeCount, MAX_SEASON_EPISODES) }, (_, index) => ({
        id: `vidzy::tv::${tmdbId}::${season.number}::${index + 1}`,
        number: index + 1,
        title: `Saison ${season.number} - Épisode ${index + 1}`,
      })));
    if (!episodes.length) throw new Error('Aucun épisode connu pour cette série');
    return episodes;
  }

  async getStreams(episodeId: string, _episode?: Episode, media?: Pick<SearchResult, 'type'>): Promise<Stream[]> {
    const movieMatch = episodeId.match(/^vidzy::movie::(\d{1,9})$/);
    const tvMatch = episodeId.match(/^vidzy::tv::(\d{1,9})::(\d{1,4})::(\d{1,5})$/);
    if (!movieMatch && !tvMatch) throw new Error('Épisode invalide');
    if (media && !isVidzyEpisodeForMedia(episodeId, media)) {
      throw new Error('Cet ancien épisode ne correspond pas au type du média. Sélectionnez un épisode dans sa fiche.');
    }
    const tmdbId = (movieMatch || tvMatch)![1];
    const base = tvMatch
      ? { type: 'tv' as const, tmdbId, season: Number(tvMatch[2]), episode: Number(tvMatch[3]) }
      : { type: 'movie' as const, tmdbId };

    // /api/check is trusted only when it describes this type: a series sharing a
    // film's id gets the film's languages there.
    const availability = await this.check(tmdbId);
    const describesThis = availability?.available === true &&
      availability.detectedType === (tvMatch ? 'series' : 'movie');
    const announced = describesThis
      ? LANGUAGES.filter(language => availability?.languages?.includes(language)) : [];
    const languages = announced.length ? announced : DEFAULT_LANGUAGES;

    const resolved = await Promise.allSettled(
      languages.map(language => this.resolveStream({ ...base, language }))
    );
    // Moviez answers a missing language with the VF file: keep each file once,
    // under the first (preferred) language that served it.
    const files = new Set<string>();
    const streams = resolved.flatMap(result => {
      if (result.status !== 'fulfilled') return [];
      const file = new URL(result.value.url).pathname;
      if (files.has(file)) return [];
      files.add(file);
      return [result.value];
    });
    if (streams.length === 0) {
      // Name a truncated upload rather than a generic failure.
      const truncated = resolved.find((result): result is PromiseRejectedResult =>
        result.status === 'rejected' && String(result.reason?.message).startsWith('Piste audio incomplète'));
      throw truncated?.reason ?? new Error('Aucun flux Moviez n’a pu être obtenu');
    }
    return streams;
  }
}
