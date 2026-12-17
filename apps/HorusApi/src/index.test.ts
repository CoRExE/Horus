import assert from 'node:assert/strict';
import test from 'node:test';
import { consumeSearchQuota, fetchTmdbDetails, mapTmdbDetails, mapTmdbResults, searchTmdb } from './index';

test('maps only safe movie and TV results', () => {
  assert.deepEqual(mapTmdbResults({
    results: [
      {
        id: 35,
        media_type: 'movie',
        title: 'Les Simpson, le film',
        release_date: '2007-07-25',
        poster_path: '/poster.jpg',
      },
      {
        id: 110492,
        media_type: 'tv',
        name: 'Peacemaker',
        first_air_date: '2022-01-13',
      },
      { id: 1, media_type: 'person', name: 'Ignored' },
      { id: 2, media_type: 'movie', title: 'Adult', adult: true },
    ],
  }), [
    {
      id: '35',
      title: 'Les Simpson, le film (2007)',
      coverUrl: 'https://image.tmdb.org/t/p/w500/poster.jpg',
      type: 'movie',
      providerId: 'vidzy',
      year: 2007,
    },
    {
      id: '110492',
      title: 'Peacemaker (2022)',
      coverUrl: undefined,
      type: 'series',
      providerId: 'vidzy',
      year: 2022,
    },
  ]);
});

test('uses bearer authentication and French search parameters', async () => {
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, '/3/search/multi');
    assert.equal(url.searchParams.get('query'), 'Dune');
    assert.equal(url.searchParams.get('language'), 'fr-FR');
    assert.equal(url.searchParams.get('include_adult'), 'false');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer test-token');
    return Response.json({ page: 1, total_pages: 1, total_results: 0, results: [] });
  };

  const result = await searchTmdb('Dune', 1, 'test-token', fetcher);
  assert.deepEqual(result, {
    page: 1,
    totalPages: 1,
    totalResults: 0,
    results: [],
  });
});

test('limits repeated searches per Cloudflare client address', () => {
  const client = `test-${Date.now()}`;
  for (let index = 0; index < 60; index += 1) {
    assert.equal(consumeSearchQuota(client, 1_000), true);
  }
  assert.equal(consumeSearchQuota(client, 1_000), false);
  assert.equal(consumeSearchQuota(client, 61_000), true);
});

test('maps movie details with French certification, crew and cast', () => {
  const details = mapTmdbDetails('movie', {
    id: 438631,
    title: 'Dune',
    original_title: 'Dune',
    overview: ' Paul Atreides… ',
    poster_path: '/p.jpg',
    backdrop_path: '/b.jpg',
    release_date: '2021-09-15',
    runtime: 155,
    status: 'Released',
    genres: [{ name: 'Science-Fiction' }, { name: 'Aventure' }],
    vote_average: 7.789,
    vote_count: 12000,
    original_language: 'en',
    production_countries: [{ iso_3166_1: 'US', name: 'United States of America' }],
    production_companies: [{ name: 'Legendary Pictures' }],
    budget: 165000000,
    revenue: 0,
    imdb_id: 'tt1160419',
    credits: {
      cast: [{ name: 'Timothée Chalamet', character: 'Paul Atreides', profile_path: '/t.jpg' }, { name: ' ' }],
      crew: [
        { name: 'Denis Villeneuve', job: 'Director' },
        { name: 'Denis Villeneuve', job: 'Screenplay' },
        { name: 'Hans Zimmer', job: 'Original Music Composer' },
      ],
    },
    release_dates: { results: [
      { iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] },
      { iso_3166_1: 'FR', release_dates: [{ certification: '' }, { certification: 'TP' }] },
    ] },
  });
  assert.equal(details.title, 'Dune');
  assert.equal(details.originalTitle, undefined);
  assert.equal(details.overview, 'Paul Atreides…');
  assert.equal(details.releaseDate, '2021-09-15');
  assert.equal(details.runtimeMinutes, 155);
  assert.equal(details.status, 'Sorti');
  assert.equal(details.certification, 'TP');
  assert.deepEqual(details.rating, { average: 7.8, count: 12000 });
  assert.equal(details.originalLanguage, 'anglais');
  assert.deepEqual(details.countries, ['États-Unis']);
  assert.deepEqual(details.directors, ['Denis Villeneuve']);
  assert.deepEqual(details.writers, ['Denis Villeneuve']);
  assert.deepEqual(details.composers, ['Hans Zimmer']);
  assert.deepEqual(details.cast, [{ name: 'Timothée Chalamet', character: 'Paul Atreides', profileUrl: 'https://image.tmdb.org/t/p/w185/t.jpg' }]);
  assert.equal(details.budget, 165000000);
  assert.equal(details.revenue, undefined);
  assert.deepEqual(details.seasons, []);
});

test('maps series details with creators, networks and ordered seasons', () => {
  const details = mapTmdbDetails('series', {
    id: 1399,
    name: 'Game of Thrones',
    original_name: 'Game of Thrones',
    first_air_date: '2011-04-17',
    last_air_date: '2019-05-19',
    episode_run_time: [],
    status: 'Ended',
    origin_country: ['US'],
    networks: [{ name: 'HBO' }],
    created_by: [{ name: 'David Benioff' }],
    number_of_seasons: 8,
    number_of_episodes: 73,
    seasons: [
      { season_number: 0, name: 'Épisodes spéciaux', episode_count: 3 },
      { season_number: 2, episode_count: 10, air_date: '2012-04-01' },
      { season_number: 1, name: 'Saison 1', episode_count: 10 },
      { season_number: 9, episode_count: 0 },
    ],
    aggregate_credits: { cast: [{ name: 'Emilia Clarke', roles: [{ character: 'Daenerys Targaryen' }] }] },
    content_ratings: { results: [{ iso_3166_1: 'FR', rating: '16' }] },
  });
  assert.equal(details.status, 'Terminée');
  assert.equal(details.runtimeMinutes, undefined);
  assert.equal(details.lastAirDate, '2019-05-19');
  assert.equal(details.certification, '16');
  assert.deepEqual(details.directors, ['David Benioff']);
  assert.deepEqual(details.companies, ['HBO']);
  assert.deepEqual(details.cast, [{ name: 'Emilia Clarke', character: 'Daenerys Targaryen', profileUrl: undefined }]);
  assert.deepEqual(details.seasons.map(season => [season.number, season.name]), [[1, 'Saison 1'], [2, 'Saison 2'], [0, 'Épisodes spéciaux']]);
});

test('requests French details with credits and falls back to the English synopsis', async () => {
  const calls: string[] = [];
  const fetcher: typeof fetch = async input => {
    const url = new URL(String(input));
    calls.push(`${url.pathname}?${url.searchParams}`);
    if (url.searchParams.get('language') === 'fr-FR') {
      assert.equal(url.searchParams.get('append_to_response'), 'credits,aggregate_credits,content_ratings');
      return Response.json({ id: 1, name: 'Série', overview: '' });
    }
    return Response.json({ id: 1, name: 'Series', overview: 'English synopsis' });
  };
  const details = await fetchTmdbDetails('series', '1', 'token', fetcher);
  assert.equal(details?.title, 'Série');
  assert.equal(details?.overview, 'English synopsis');
  assert.equal(calls.length, 2);
  assert.ok(calls[0].startsWith('/3/tv/1?'));
  assert.equal(await fetchTmdbDetails('movie', '2', 'token', async () => new Response('', { status: 404 })), null);
});
