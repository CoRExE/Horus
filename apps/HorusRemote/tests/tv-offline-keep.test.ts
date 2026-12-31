import assert from 'node:assert/strict';
import test from 'node:test';
import { isEpisodeOffline, offlineItemFromTvCache } from '../services/tvOfflineKeep.ts';

const media = { id: 'vidzy::674', title: 'Harry Potter et la Coupe de feu', coverUrl: 'https://img.test/hp.jpg', type: 'movie' as const, providerId: 'vidzy' as const };
const episode = { id: 'vidzy::movie::674', number: 1, title: 'Film' };
const context = { media, episode, title: 'Harry Potter et la Coupe de feu (2005)' };
const providerOf = (item: { providerId?: string }) => (item.providerId ?? 'anime-sama') as 'vidzy';

test('le média préparé pour la TV devient une entrée hors ligne complète', () => {
  const item = offlineItemFromTvCache('a'.repeat(32), context, 'VF', {
    url: 'http://127.0.0.1:1/cache?id=a', language: 'VF', quality: '1080', server: 'Moviez',
    contentType: 'video/mp2t', sizeBytes: 1_500_000_000, durationSeconds: 9427, seekable: false,
  }, 42);
  assert.deepEqual(item, {
    id: 'a'.repeat(32),
    media: { id: 'vidzy::674', title: 'Harry Potter et la Coupe de feu', imageUrl: 'https://img.test/hp.jpg', type: 'movie', providerId: 'vidzy' },
    episode,
    title: 'Harry Potter et la Coupe de feu (2005)',
    language: 'VF',
    contentType: 'video/mp2t',
    sizeBytes: 1_500_000_000,
    durationSeconds: 9427,
    seekable: false,
    downloadedAt: 42,
  });
});

test('un flux sans métadonnées garde des valeurs sûres', () => {
  const item = offlineItemFromTvCache('b'.repeat(32), context, 'VOSTFR', { url: 'x', language: 'VOSTFR', quality: 'auto', server: 'Moviez' }, 1);
  assert.equal(item.contentType, 'video/mp4');
  assert.equal(item.sizeBytes, 0);
  assert.equal(item.seekable, false);
});

test('un épisode déjà hors ligne, même dans une autre langue, n’est pas remplacé', () => {
  const existing = offlineItemFromTvCache('c'.repeat(32), context, 'VOSTFR', { url: 'x', language: 'VOSTFR', quality: 'auto', server: 'Moviez' }, 1);
  assert.equal(isEpisodeOffline([existing], context, providerOf), true);
  assert.equal(isEpisodeOffline([], context, providerOf), false);
  assert.equal(isEpisodeOffline([{ ...existing, episode: { ...episode, id: 'vidzy::tv::1::1::1' } }], context, providerOf), false);
  assert.equal(isEpisodeOffline([{ ...existing, media: { ...existing.media, providerId: 'anime-sama' } }], context, providerOf), false);
});
