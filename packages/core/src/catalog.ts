import axios from 'axios';
import type { SearchResult } from './types';
import { HttpClient } from './utils/HttpClient';

/** TMDB information served by HorusApi's /v1/details endpoint. */
export interface CatalogDetails {
  id: string;
  type: 'movie' | 'series';
  title: string;
  originalTitle?: string;
  tagline?: string;
  overview?: string;
  posterUrl?: string;
  backdropUrl?: string;
  /** YYYY-MM-DD */
  releaseDate?: string;
  lastAirDate?: string;
  /** Film length, or the usual episode length of a series. */
  runtimeMinutes?: number;
  status?: string;
  genres: string[];
  certification?: string;
  rating?: { average: number; count: number };
  originalLanguage?: string;
  countries: string[];
  /** Production companies of a film, networks of a series. */
  companies: string[];
  /** Directors of a film, creators of a series. */
  directors: string[];
  writers: string[];
  composers: string[];
  cast: { name: string; character?: string; profileUrl?: string }[];
  seasonCount?: number;
  episodeCount?: number;
  seasons: { number: number; name: string; episodeCount: number; airDate?: string; posterUrl?: string }[];
  budget?: number;
  revenue?: number;
  imdbId?: string;
}

/** Loading state of a TMDB page, shared by the Desktop and Remote screens. */
export type CatalogState =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'ready'; details: CatalogDetails }
  | { status: 'missing' }
  | { status: 'error'; message: string };

/** TMDB id of a film or series from the catalogue, undefined for anime. */
export const catalogTmdbId = (media: Pick<SearchResult, 'id' | 'type' | 'providerId'>) =>
  media.providerId === 'vidzy' && media.type !== 'anime'
    ? media.id.match(/^vidzy::(\d{1,9})$/)?.[1] : undefined;

/**
 * Loads the TMDB page of a catalogue film or series. Resolves to null when the
 * title has no TMDB page or the configured HorusApi predates /v1/details.
 */
export async function fetchCatalogDetails(
  apiUrl: string,
  media: Pick<SearchResult, 'id' | 'type' | 'providerId'>
): Promise<CatalogDetails | null> {
  const id = catalogTmdbId(media);
  if (!id || !apiUrl.trim()) return null;
  const url = new URL(`/v1/details/${media.type === 'movie' ? 'movie' : 'tv'}/${id}`, apiUrl.replace(/\/+$/, ''));
  try {
    const { data } = await HttpClient.create().get(url.toString(), { headers: { Accept: 'application/json' } });
    const details = typeof data === 'string' ? JSON.parse(data) : data;
    if (!details || typeof details.title !== 'string' || !Array.isArray(details.cast)) {
      throw new Error('Fiche TMDB invalide');
    }
    return details as CatalogDetails;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 404) return null;
    throw error;
  }
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août',
  'septembre', 'octobre', 'novembre', 'décembre'];

/** "15 septembre 2021" from YYYY-MM-DD, without depending on the runtime's Intl data. */
export const formatCatalogDate = (value?: string) => {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return undefined;
  const month = MONTHS[Number(match[2]) - 1];
  return month ? `${Number(match[3])} ${month} ${match[1]}` : undefined;
};

/** "2 h 35" / "45 min" */
export const formatRuntime = (minutes?: number) => {
  if (!minutes || minutes <= 0) return undefined;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours ? `${hours} h${rest ? ` ${String(rest).padStart(2, '0')}` : ''}` : `${rest} min`;
};

/** "165 M$" style compact amounts for budget and box office. */
export const formatDollars = (value?: number) => {
  if (!value || value <= 0) return undefined;
  if (value >= 1e9) return `${(value / 1e9).toFixed(value >= 1e10 ? 0 : 1).replace('.', ',')} Md$`;
  if (value >= 1e6) return `${Math.round(value / 1e6)} M$`;
  return `${Math.round(value / 1e3)} k$`;
};
