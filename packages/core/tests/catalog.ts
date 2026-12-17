import assert from 'node:assert/strict';
import axios, { AxiosError, type AxiosAdapter } from 'axios';
import {
  catalogTmdbId,
  fetchCatalogDetails,
  formatCatalogDate,
  formatDollars,
  formatRuntime,
} from '../src/catalog';

export async function testCatalogDetails() {
  assert.equal(catalogTmdbId({ id: 'vidzy::438631', type: 'movie', providerId: 'vidzy' }), '438631');
  assert.equal(catalogTmdbId({ id: 'vidzy::1399', type: 'series', providerId: 'vidzy' }), '1399');
  assert.equal(catalogTmdbId({ id: '/catalogue/naruto', type: 'anime', providerId: 'anime-sama' }), undefined);
  assert.equal(catalogTmdbId({ id: 'vidzy::../x', type: 'movie', providerId: 'vidzy' }), undefined);

  assert.equal(formatCatalogDate('2021-09-05'), '5 septembre 2021');
  assert.equal(formatCatalogDate('2021-13-05'), undefined);
  assert.equal(formatRuntime(155), '2 h 35');
  assert.equal(formatRuntime(120), '2 h');
  assert.equal(formatRuntime(45), '45 min');
  assert.equal(formatRuntime(0), undefined);
  assert.equal(formatDollars(165_000_000), '165 M$');
  assert.equal(formatDollars(2_923_706_026), '2,9 Md$');

  const previous = axios.defaults.adapter;
  const requested: string[] = [];
  const adapter: AxiosAdapter = async config => {
    requested.push(String(config.url));
    if (String(config.url).endsWith('/404')) {
      throw new AxiosError('Not found', 'ERR_BAD_REQUEST', config, null,
        { status: 404, statusText: 'Not Found', data: {}, headers: {}, config });
    }
    return { status: 200, statusText: 'OK', headers: {}, config,
      data: { id: '1399', type: 'series', title: 'Game of Thrones', cast: [], genres: [] } };
  };
  axios.defaults.adapter = adapter;
  try {
    const details = await fetchCatalogDetails('https://api.example.test/', { id: 'vidzy::1399', type: 'series', providerId: 'vidzy' });
    assert.equal(details?.title, 'Game of Thrones');
    assert.equal(requested[0], 'https://api.example.test/v1/details/tv/1399');
    assert.equal(await fetchCatalogDetails('https://api.example.test', { id: 'vidzy::404', type: 'movie', providerId: 'vidzy' }), null);
    assert.equal(await fetchCatalogDetails('', { id: 'vidzy::1', type: 'movie', providerId: 'vidzy' }), null);
    assert.equal(await fetchCatalogDetails('https://api.example.test', { id: '/x', type: 'anime', providerId: 'anime-sama' }), null);
    assert.equal(requested.length, 2);
  } finally {
    axios.defaults.adapter = previous;
  }
}
