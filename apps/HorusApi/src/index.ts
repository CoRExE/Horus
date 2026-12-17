export interface Env {
  TMDB_READ_TOKEN: string;
}

interface TmdbSearchItem {
  id?: number;
  media_type?: string;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  adult?: boolean;
}

interface TmdbSearchResponse {
  page?: number;
  total_pages?: number;
  total_results?: number;
  results?: TmdbSearchItem[];
}

export interface HorusCatalogResult {
  id: string;
  title: string;
  coverUrl?: string;
  type: 'movie' | 'series';
  providerId: 'vidzy';
  year?: number;
}

const SEARCH_LIMIT_PER_MINUTE = 60;
const searchWindows = new Map<string, { startedAt: number; count: number }>();

const json = (value: unknown, status = 200, headers: HeadersInit = {}) =>
  Response.json(value, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });

export const consumeSearchQuota = (clientId: string, now = Date.now()) => {
  const current = searchWindows.get(clientId);
  if (!current || now - current.startedAt >= 60_000) {
    searchWindows.set(clientId, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= SEARCH_LIMIT_PER_MINUTE) return false;
  current.count += 1;
  if (searchWindows.size > 2_048) {
    for (const [key, value] of searchWindows) {
      if (now - value.startedAt >= 60_000) searchWindows.delete(key);
    }
  }
  return true;
};

const readYear = (value?: string) => {
  const year = Number(value?.slice(0, 4));
  return Number.isInteger(year) && year > 1800 ? year : undefined;
};

export const mapTmdbResults = (payload: TmdbSearchResponse): HorusCatalogResult[] =>
  (payload.results || []).flatMap(item => {
    if (
      !item.id ||
      item.adult === true ||
      (item.media_type !== 'movie' && item.media_type !== 'tv')
    ) {
      return [];
    }

    const title = item.media_type === 'movie' ? item.title : item.name;
    if (!title) return [];
    const year = readYear(
      item.media_type === 'movie' ? item.release_date : item.first_air_date
    );

    return [{
      id: String(item.id),
      title: year ? `${title} (${year})` : title,
      coverUrl: item.poster_path
        ? `https://image.tmdb.org/t/p/w500${item.poster_path}`
        : undefined,
      type: item.media_type === 'movie' ? 'movie' : 'series',
      providerId: 'vidzy',
      year,
    }];
  });

export const searchTmdb = async (
  query: string,
  page: number,
  token: string,
  fetcher: typeof fetch = fetch
) => {
  const url = new URL('https://api.themoviedb.org/3/search/multi');
  url.searchParams.set('query', query);
  url.searchParams.set('page', String(page));
  url.searchParams.set('language', 'fr-FR');
  url.searchParams.set('include_adult', 'false');

  const response = await fetcher(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
  });
  if (!response.ok) {
    throw new Error(`TMDB request failed with status ${response.status}`);
  }

  const payload = await response.json<TmdbSearchResponse>();
  return {
    page: payload.page || page,
    totalPages: payload.total_pages || 0,
    totalResults: payload.total_results || 0,
    results: mapTmdbResults(payload),
  };
};

const handleSearch = async (request: Request, env: Env, ctx: ExecutionContext) => {
  if (!env.TMDB_READ_TOKEN) {
    return json({ error: 'TMDB is not configured' }, 503);
  }

  const url = new URL(request.url);
  const clientId = request.headers.get('CF-Connecting-IP') || 'unknown';
  if (!consumeSearchQuota(clientId)) {
    return json({ error: 'Too many search requests' }, 429, { 'Retry-After': '60' });
  }
  const query = (url.searchParams.get('query') || '').trim();
  const requestedPage = Number(url.searchParams.get('page') || '1');
  const page = Number.isInteger(requestedPage)
    ? Math.min(500, Math.max(1, requestedPage))
    : 1;
  if (query.length < 2 || query.length > 120) {
    return json({ error: 'query must contain between 2 and 120 characters' }, 400);
  }

  const cacheUrl = new URL(request.url);
  cacheUrl.search = new URLSearchParams({ query, page: String(page) }).toString();
  const cacheKey = new Request(cacheUrl, { method: 'GET' });
  const cached = await caches.default.match(cacheKey);
  if (cached) return cached;

  try {
    const result = await searchTmdb(query, page, env.TMDB_READ_TOKEN);
    const response = json(result, 200, {
      'Cache-Control': 'public, max-age=300, s-maxage=21600',
    });
    ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
    return response;
  } catch (error) {
    console.error('TMDB search failed', error);
    return json({ error: 'TMDB is temporarily unavailable' }, 502);
  }
};

interface TmdbNamed { name?: string; iso_3166_1?: string }
interface TmdbPerson {
  name?: string;
  character?: string;
  job?: string;
  profile_path?: string | null;
  roles?: { character?: string; episode_count?: number }[];
}
interface TmdbDetails {
  id?: number;
  title?: string;
  name?: string;
  original_title?: string;
  original_name?: string;
  tagline?: string;
  overview?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  last_air_date?: string;
  runtime?: number | null;
  episode_run_time?: number[];
  status?: string;
  genres?: TmdbNamed[];
  vote_average?: number;
  vote_count?: number;
  original_language?: string;
  production_countries?: TmdbNamed[];
  origin_country?: string[];
  production_companies?: TmdbNamed[];
  networks?: TmdbNamed[];
  created_by?: TmdbNamed[];
  number_of_seasons?: number;
  number_of_episodes?: number;
  budget?: number;
  revenue?: number;
  imdb_id?: string | null;
  seasons?: { season_number?: number; name?: string; episode_count?: number; air_date?: string | null; poster_path?: string | null }[];
  credits?: { cast?: TmdbPerson[]; crew?: TmdbPerson[] };
  aggregate_credits?: { cast?: TmdbPerson[] };
  release_dates?: { results?: { iso_3166_1?: string; release_dates?: { certification?: string }[] }[] };
  content_ratings?: { results?: { iso_3166_1?: string; rating?: string }[] };
}

export interface HorusCatalogDetails {
  id: string;
  type: 'movie' | 'series';
  title: string;
  originalTitle?: string;
  tagline?: string;
  overview?: string;
  posterUrl?: string;
  backdropUrl?: string;
  releaseDate?: string;
  lastAirDate?: string;
  runtimeMinutes?: number;
  status?: string;
  genres: string[];
  certification?: string;
  rating?: { average: number; count: number };
  originalLanguage?: string;
  countries: string[];
  companies: string[];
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

const STATUS_FR: Record<string, string> = {
  Released: 'Sorti',
  'Post Production': 'Postproduction',
  'In Production': 'En production',
  Planned: 'Prévu',
  Rumored: 'Annoncé',
  Canceled: 'Annulé',
  'Returning Series': 'En cours',
  Ended: 'Terminée',
  Pilot: 'Pilote',
};

const image = (path: string | null | undefined, size: string) =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : undefined;
const text = (value?: string) => value?.trim() || undefined;
const date = (value?: string | null) => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value as string : undefined;
const unique = (values: (string | undefined)[], limit: number) =>
  [...new Set(values.filter((value): value is string => Boolean(value?.trim())))].slice(0, limit);
const displayName = (type: 'region' | 'language', code: string | undefined, fallback?: string) => {
  if (!code) return text(fallback);
  try {
    return new Intl.DisplayNames(['fr'], { type }).of(type === 'region' ? code.toUpperCase() : code) || text(fallback);
  } catch {
    return text(fallback);
  }
};

export const mapTmdbDetails = (type: 'movie' | 'series', payload: TmdbDetails): HorusCatalogDetails => {
  const movie = type === 'movie';
  const title = text(movie ? payload.title : payload.name);
  if (!payload.id || !title) throw new Error('TMDB details are incomplete');
  const originalTitle = text(movie ? payload.original_title : payload.original_name);
  const crew = payload.credits?.crew || [];
  const castSource = movie ? payload.credits?.cast : payload.aggregate_credits?.cast ?? payload.credits?.cast;
  const certification = movie
    ? payload.release_dates?.results?.find(item => item.iso_3166_1 === 'FR')?.release_dates
      ?.map(item => text(item.certification)).find(Boolean)
    : text(payload.content_ratings?.results?.find(item => item.iso_3166_1 === 'FR')?.rating);
  const runtime = movie ? payload.runtime : payload.episode_run_time?.find(value => value > 0);
  const countries = movie
    ? (payload.production_countries || []).map(item => displayName('region', item.iso_3166_1, item.name))
    : (payload.origin_country || []).map(code => displayName('region', code));
  return {
    id: String(payload.id),
    type,
    title,
    originalTitle: originalTitle !== title ? originalTitle : undefined,
    tagline: text(payload.tagline),
    overview: text(payload.overview),
    posterUrl: image(payload.poster_path, 'w500'),
    backdropUrl: image(payload.backdrop_path, 'w1280'),
    releaseDate: date(movie ? payload.release_date : payload.first_air_date),
    lastAirDate: movie ? undefined : date(payload.last_air_date),
    runtimeMinutes: runtime && runtime > 0 ? runtime : undefined,
    status: payload.status ? STATUS_FR[payload.status] ?? payload.status : undefined,
    genres: unique((payload.genres || []).map(item => item.name), 8),
    certification: certification && certification !== 'NR' ? certification : undefined,
    rating: payload.vote_count && payload.vote_average
      ? { average: Math.round(payload.vote_average * 10) / 10, count: payload.vote_count }
      : undefined,
    originalLanguage: displayName('language', payload.original_language),
    countries: unique(countries, 6),
    companies: unique(((movie ? payload.production_companies : payload.networks) || []).map(item => item.name), 6),
    directors: unique(movie ? crew.filter(item => item.job === 'Director').map(item => item.name)
      : (payload.created_by || []).map(item => item.name), 6),
    writers: movie ? unique(crew.filter(item => ['Screenplay', 'Writer', 'Novel', 'Story'].includes(item.job || ''))
      .map(item => item.name), 6) : [],
    composers: unique(crew.filter(item => item.job === 'Original Music Composer').map(item => item.name), 3),
    cast: (castSource || []).flatMap(item => {
      const name = text(item.name);
      if (!name) return [];
      const character = text(item.character ?? item.roles?.[0]?.character);
      return [{ name, character, profileUrl: image(item.profile_path, 'w185') }];
    }).slice(0, 15),
    seasonCount: movie ? undefined : payload.number_of_seasons || undefined,
    episodeCount: movie ? undefined : payload.number_of_episodes || undefined,
    seasons: movie ? [] : (payload.seasons || []).flatMap(item => {
      if (!Number.isInteger(item.season_number) || !item.episode_count) return [];
      const number = item.season_number as number;
      return [{
        number,
        name: text(item.name) || (number === 0 ? 'Épisodes spéciaux' : `Saison ${number}`),
        episodeCount: item.episode_count,
        airDate: date(item.air_date),
        posterUrl: image(item.poster_path, 'w185'),
      }];
    }).sort((a, b) => (a.number || 1e6) - (b.number || 1e6)),
    budget: movie && payload.budget ? payload.budget : undefined,
    revenue: movie && payload.revenue ? payload.revenue : undefined,
    imdbId: text(payload.imdb_id ?? undefined),
  };
};

export const fetchTmdbDetails = async (
  type: 'movie' | 'series',
  id: string,
  token: string,
  fetcher: typeof fetch = fetch
) => {
  const request = async (language: string, append: string) => {
    const url = new URL(`https://api.themoviedb.org/3/${type === 'movie' ? 'movie' : 'tv'}/${id}`);
    url.searchParams.set('language', language);
    if (append) url.searchParams.set('append_to_response', append);
    const response = await fetcher(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`TMDB request failed with status ${response.status}`);
    return response.json<TmdbDetails>();
  };
  const payload = await request('fr-FR',
    type === 'movie' ? 'credits,release_dates' : 'credits,aggregate_credits,content_ratings');
  if (!payload) return null;
  // Many titles have no French synopsis; fall back to the English one.
  if (!text(payload.overview)) {
    const english = await request('en-US', '').catch(() => null);
    payload.overview = english?.overview;
  }
  return mapTmdbDetails(type, payload);
};

const handleDetails = async (request: Request, env: Env, ctx: ExecutionContext, type: 'movie' | 'series', id: string) => {
  if (!env.TMDB_READ_TOKEN) return json({ error: 'TMDB is not configured' }, 503);
  const cacheKey = new Request(new URL(`/v1/details/${type === 'movie' ? 'movie' : 'tv'}/${id}`, request.url), { method: 'GET' });
  const cached = await caches.default.match(cacheKey);
  if (cached) return cached;
  if (!consumeSearchQuota(request.headers.get('CF-Connecting-IP') || 'unknown')) {
    return json({ error: 'Too many requests' }, 429, { 'Retry-After': '60' });
  }
  try {
    const result = await fetchTmdbDetails(type, id, env.TMDB_READ_TOKEN);
    if (!result) return json({ error: 'Not found' }, 404, { 'Cache-Control': 'public, max-age=300' });
    const response = json(result, 200, { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' });
    ctx.waitUntil(caches.default.put(cacheKey, response.clone()));
    return response;
  } catch (error) {
    console.error('TMDB details failed', error);
    return json({ error: 'TMDB is temporarily unavailable' }, 502);
  }
};

export default {
  async fetch(request, env, ctx): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: { Allow: 'GET, OPTIONS' },
      });
    }
    if (request.method !== 'GET') {
      return json({ error: 'Method not allowed' }, 405, { Allow: 'GET, OPTIONS' });
    }

    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return json({ status: 'ok' });
    }
    if (url.pathname === '/v1/search') {
      return handleSearch(request, env, ctx);
    }
    const details = url.pathname.match(/^\/v1\/details\/(movie|tv)\/(\d{1,9})$/);
    if (details) {
      return handleDetails(request, env, ctx, details[1] === 'movie' ? 'movie' : 'series', details[2]);
    }
    return json({ error: 'Not found' }, 404);
  },
} satisfies ExportedHandler<Env>;
