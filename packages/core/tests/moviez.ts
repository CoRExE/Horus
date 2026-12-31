import assert from 'node:assert/strict';
import axios, { AxiosAdapter, AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  audioCheckTargets,
  decodeMoviezToken,
  isAudioTruncated,
  isUsableMoviezHls,
  playlistDuration,
  MoviezProvider,
  readMoviezPlayer,
} from '../src/providers/Moviez';

const origin = 'https://api.moviez.ac';
const future = 1798191876;
const token = (payload: string) =>
  `${Buffer.from(payload).toString('base64url')}.c2lnbmF0dXJlLXZhbGlk`;
const player = (title: string, payload: string, lang = payload.split('|')[4]) =>
  `<!doctype html><title>${title}</title><div class="p2" id="p2"></div>` +
  `<script>window.P2 = ${JSON.stringify({ lang, subs: 0, t: token(payload) })};</script>`;
const hls = (file: string) =>
  `https://strm5.uqload.vc/hls2/01/02501/${file}/master.m3u8?t=sig&s=1798190460&e=14400&i=0.0`;

interface Exchange { token: string; referer?: string; origin?: string }

export async function testMoviez() {
  const originalAdapter = axios.defaults.adapter;
  const pages = new Map<string, unknown>();
  const failures = new Map<string, number>();
  // Responses of POST /api/v2/stream, keyed by the decoded token payload (without expiry).
  const streams = new Map<string, unknown>();
  const streamFailures = new Map<string, number[]>();
  const requests: string[] = [];
  const exchanges: Exchange[] = [];
  // uqload files whose master playlist is gone or is not a playlist.
  const manifests = new Map<string, number | string>();
  // Other uqload playlists (audio renditions, video variants), keyed by path.
  const playlists = new Map<string, number | string>();

  const fail = (config: InternalAxiosRequestConfig, status: number): never => {
    const response = { data: 'error', status, statusText: 'Error', headers: {}, config };
    throw new AxiosError('Fixture HTTP error', 'ERR_BAD_RESPONSE', config, undefined, response);
  };
  axios.defaults.adapter = (async config => {
    const url = new URL(config.url!, config.baseURL).href;
    requests.push(`${config.method?.toUpperCase()} ${url}`);
    if (config.method === 'post') {
      assert.equal(url, `${origin}/api/v2/stream`);
      const body = JSON.parse(String(config.data));
      const headers = config.headers.toJSON() as Record<string, string>;
      exchanges.push({ token: body.t, referer: headers.Referer, origin: headers.Origin });
      if (!headers.Referer?.startsWith(`${origin}/`) && headers.Origin !== origin) fail(config, 403);
      const decoded = decodeMoviezToken(body.t);
      assert.ok(decoded, 'The token sent is the one read from the page');
      const key = [decoded.type, decoded.tmdbId, decoded.season, decoded.episode, decoded.language].join('|');
      const queued = streamFailures.get(key);
      if (queued?.length) fail(config, queued.shift()!);
      assert.ok(streams.has(key), `Unexpected stream exchange: ${key}`);
      return { data: streams.get(key), status: 200, statusText: 'OK', headers: {}, config };
    }
    if (url.startsWith('https://strm5.uqload.vc/') && playlists.has(new URL(url).pathname)) {
      const playlist = playlists.get(new URL(url).pathname)!;
      if (typeof playlist === 'number') fail(config, playlist);
      return { data: playlist, status: 200, statusText: 'OK', headers: {}, config };
    }
    if (url.startsWith('https://strm5.uqload.vc/')) {
      const file = new URL(url).pathname.split('/')[4];
      const manifest = manifests.get(file) ?? '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=875004\nindex-v1-a1.m3u8\n';
      if (typeof manifest === 'number') fail(config, manifest);
      return { data: manifest, status: 200, statusText: 'OK', headers: {}, config };
    }
    if (failures.has(url)) fail(config, failures.get(url)!);
    assert.ok(pages.has(url), `Unexpected request: ${url}`);
    return { data: pages.get(url), status: 200, statusText: 'OK', headers: {}, config };
  }) as AxiosAdapter;

  const film = (id: string, title: string, languages: Record<string, string>) => {
    for (const [language, file] of Object.entries(languages)) {
      pages.set(`${origin}/${id}?lang=${language}`, player(title, `movie|${id}|0|0|${language}|${future}`));
      streams.set(`movie|${id}|0|0|${language}`, { duration: 6302, expires: future, hls: hls(file) });
    }
  };
  const episode = (id: string, title: string, season: number, number: number, languages: Record<string, string>) => {
    for (const [language, file] of Object.entries(languages)) {
      pages.set(`${origin}/serie/${id}/${season}/${number}?lang=${language}`,
        player(`${title} S${season}E${number}`, `tv|${id}|${season}|${number}|${language}|${future}`));
      streams.set(`tv|${id}|${season}|${number}|${language}`, { duration: 3486, expires: future, hls: hls(file) });
    }
  };

  try {
    // Films: /api/check decides which languages to ask for.
    pages.set(`${origin}/api/check/354912`, { available: true, detectedType: 'movie', tmdb_id: 354912,
      title: 'Coco', languages: ['multi', 'vf', 'vostfr'] });
    film('354912', 'Coco', { vf: 'txq0h4r4hgga_n', vostfr: 'vfdg19z80xge_n' });
    const provider = new MoviezProvider();
    const coco = await provider.getStreams('vidzy::movie::354912', undefined, { type: 'movie' });
    assert.deepEqual(coco.map(stream => stream.language), ['VF', 'VOSTFR']);
    assert.ok(coco[0].url.includes('/txq0h4r4hgga_n/master.m3u8'));
    assert.ok(coco[1].url.includes('/vfdg19z80xge_n/master.m3u8'));
    for (const stream of coco) {
      assert.equal(stream.server, 'Moviez');
      assert.equal(stream.format, 'hls');
      assert.equal(stream.contentType, 'application/vnd.apple.mpegurl');
      assert.equal(stream.headers, undefined, 'uqload plays without headers');
    }
    assert.equal(exchanges.length, 2);
    for (const exchange of exchanges) {
      assert.ok(exchange.referer?.startsWith(`${origin}/354912?lang=`), 'Exchange with the player as Referer');
      assert.equal(exchange.origin, origin);
    }

    // Only announced languages are requested.
    requests.length = 0;
    pages.set(`${origin}/api/check/550`, { available: true, detectedType: 'movie', tmdb_id: 550,
      title: 'Fight Club', languages: ['multi', 'vf'] });
    film('550', 'Fight Club', { vf: 'qur3zhj37tcm_,l,n,.urlset', vostfr: 'qur3zhj37tcm_,l,n,.urlset' });
    const fightClub = await provider.getStreams('vidzy::movie::550', undefined, { type: 'movie' });
    assert.deepEqual(fightClub.map(stream => stream.language), ['VF']);
    assert.equal(requests.some(request => request.includes('lang=vostfr')), false);

    // Without /api/check, a missing VOSTFR served as the VF file is dropped.
    failures.set(`${origin}/api/check/550`, 503);
    const fallback = await provider.getStreams('vidzy::movie::550', undefined, { type: 'movie' });
    assert.deepEqual(fallback.map(stream => stream.language), ['VF'], 'Same file under VOSTFR is the VF');
    failures.delete(`${origin}/api/check/550`);

    // A page issued for another language is refused.
    pages.set(`${origin}/api/check/77338`, { available: true, detectedType: 'movie', tmdb_id: 77338,
      languages: ['vf', 'vostfr'] });
    film('77338', 'Intouchables', { vf: 'intouchables_n' });
    pages.set(`${origin}/77338?lang=vostfr`, player('Intouchables', `movie|77338|0|0|vf|${future}`, 'vostfr'));
    const intouchables = await provider.getStreams('vidzy::movie::77338', undefined, { type: 'movie' });
    assert.deepEqual(intouchables.map(stream => stream.language), ['VF']);

    // Series: /api/check confuses Breaking Bad with the film Le Miroir.
    requests.length = 0;
    pages.set(`${origin}/api/check/1396`, { available: true, detectedType: 'movie', tmdb_id: 1396,
      title: 'Le Miroir', languages: ['vostfr'] });
    episode('1396', 'Breaking Bad', 1, 1, { vf: '93sjix6a0drj_o', vostfr: '6er8vz83rq2p_n' });
    const pilot = await provider.getStreams('vidzy::tv::1396::1::1', undefined, { type: 'series' });
    assert.deepEqual(pilot.map(stream => stream.language), ['VF', 'VOSTFR'], 'Ignore the film’s languages');
    assert.equal(requests.some(request => /\/1396\?lang=/.test(request)), false, 'Never query the film route');

    // A correctly detected series uses its announced languages, VO included.
    pages.set(`${origin}/api/check/63174`, { available: true, detectedType: 'series', tmdb_id: 63174,
      title: 'Lucifer', languages: ['multi', 'vf', 'vostfr', 'vo'], seasons: 6 });
    episode('63174', 'Lucifer', 6, 10, { vf: 'quof4gjkikti_n', vostfr: 'lucifer_st_n', vo: 'lucifer_vo_n' });
    const lucifer = await provider.getStreams('vidzy::tv::63174::6::10', undefined, { type: 'series' });
    assert.deepEqual(lucifer.map(stream => stream.language), ['VF', 'VOSTFR', 'VO']);

    // An episode Moviez lacks answers 404 in every language.
    for (const language of ['vf', 'vostfr', 'vo']) failures.set(`${origin}/serie/63174/6/11?lang=${language}`, 404);
    await assert.rejects(provider.getStreams('vidzy::tv::63174::6::11', undefined, { type: 'series' }), /Aucun flux Moviez/);

    // A page with a token but a failing exchange (502) loses only that language.
    episode('1396', 'Breaking Bad', 1, 2, { vf: 'bb_s1e2_vf', vostfr: 'bb_s1e2_st' });
    streamFailures.set('tv|1396|1|2|vf', [502]);
    const partial = await provider.getStreams('vidzy::tv::1396::1::2', undefined, { type: 'series' });
    assert.deepEqual(partial.map(stream => stream.language), ['VOSTFR']);

    // An expired token (401) reloads the player once.
    requests.length = 0;
    episode('1396', 'Breaking Bad', 1, 3, { vf: 'bb_s1e3_vf', vostfr: 'bb_s1e3_st' });
    streamFailures.set('tv|1396|1|3|vf', [401]);
    const retried = await provider.getStreams('vidzy::tv::1396::1::3', undefined, { type: 'series' });
    assert.deepEqual(retried.map(stream => stream.language), ['VF', 'VOSTFR']);
    assert.equal(requests.filter(request => request.endsWith('/serie/1396/1/3?lang=vf')).length, 2);
    streamFailures.set('tv|1396|1|3|vf', [401, 401]);
    const twice = await provider.getStreams('vidzy::tv::1396::1::3', undefined, { type: 'series' });
    assert.deepEqual(twice.map(stream => stream.language), ['VOSTFR'], 'Retry only once');

    // A link whose uqload file is gone, or is not a playlist, is not offered.
    episode('1396', 'Breaking Bad', 1, 4, { vf: 'bb_s1e4_vf', vostfr: 'bb_s1e4_dead' });
    manifests.set('bb_s1e4_dead', 404);
    const alive = await provider.getStreams('vidzy::tv::1396::1::4', undefined, { type: 'series' });
    assert.deepEqual(alive.map(stream => stream.language), ['VF'], 'A dead VOSTFR file is dropped');
    manifests.set('bb_s1e4_dead', '<html>Not Found</html>');
    assert.deepEqual((await provider.getStreams('vidzy::tv::1396::1::4', undefined, { type: 'series' }))
      .map(stream => stream.language), ['VF']);
    manifests.set('bb_s1e4_vf', 404);
    await assert.rejects(provider.getStreams('vidzy::tv::1396::1::4', undefined, { type: 'series' }), /Aucun flux Moviez/);

    // A link outside HTTPS HLS is refused.
    streams.set('tv|1396|1|3|vostfr', { hls: 'http://strm5.uqload.vc/hls2/x/master.m3u8' });
    streams.set('tv|1396|1|3|vf', { hls: 'https://strm5.uqload.vc/troll/master.m3u8' });
    await assert.rejects(provider.getStreams('vidzy::tv::1396::1::3', undefined, { type: 'series' }), /Aucun flux Moviez/);

    // A wrong history entry is rejected before any request.
    requests.length = 0;
    await assert.rejects(provider.getStreams('vidzy::movie::1396', undefined, { type: 'series' }), /ancien épisode/);
    await assert.rejects(provider.getStreams('vidzy::tv::1396::1::x'), /Épisode invalide/);
    assert.equal(requests.length, 0);

    // Episodes come from TMDB seasons, without the specials of season 0.
    requests.length = 0;
    pages.set('https://catalogue.test/v1/details/tv/1396', { id: '1396', type: 'series', title: 'Breaking Bad',
      genres: [], countries: [], companies: [], directors: [], writers: [], composers: [], cast: [],
      seasons: [
        { number: 0, name: 'Épisodes spéciaux', episodeCount: 9 },
        { number: 2, name: 'Saison 2', episodeCount: 13 },
        { number: 1, name: 'Saison 1', episodeCount: 7 },
      ] });
    const catalogued = new MoviezProvider({ catalogApiUrl: 'https://catalogue.test/' });
    const episodes = await catalogued.getEpisodes('vidzy::1396', { type: 'series' });
    assert.equal(episodes.length, 20);
    assert.deepEqual(episodes[0], { id: 'vidzy::tv::1396::1::1', number: 1, title: 'Saison 1 - Épisode 1' });
    assert.equal(episodes.at(-1)!.id, 'vidzy::tv::1396::2::13');
    assert.deepEqual(requests, ['GET https://catalogue.test/v1/details/tv/1396'], 'Only TMDB is asked for the list');
    assert.deepEqual(await catalogued.getEpisodes('vidzy::1396', { type: 'movie' }),
      [{ id: 'vidzy::movie::1396', number: 1, title: 'Film' }]);
    await assert.rejects(provider.getEpisodes('vidzy::1396', { type: 'series' }), /catalogue TMDB/);
    failures.set('https://catalogue.test/v1/details/tv/404', 404);
    await assert.rejects(catalogued.getEpisodes('vidzy::404', { type: 'series' }), /Fiche TMDB/);
    await assert.rejects(catalogued.getEpisodes('vidzy::1396', { type: 'anime' }), /Type de média/);
    await assert.rejects(catalogued.getEpisodes('vidzy::../1'), /Identifiant/);

    // Without the catalogue type, Moviez's own guess picks film or series.
    assert.deepEqual(await catalogued.getEpisodes('vidzy::354912'),
      [{ id: 'vidzy::movie::354912', number: 1, title: 'Film' }]);
    pages.set('https://catalogue.test/v1/details/tv/63174', { id: '63174', type: 'series', title: 'Lucifer',
      genres: [], countries: [], companies: [], directors: [], writers: [], composers: [], cast: [],
      seasons: [{ number: 1, name: 'Saison 1', episodeCount: 13 }] });
    assert.equal((await catalogued.getEpisodes('vidzy::63174')).length, 13);
    pages.set(`${origin}/api/check/99999999`, { available: false, tmdb_id: 99999999 });
    await assert.rejects(catalogued.getEpisodes('vidzy::99999999'), /indisponible/);

    // Numeric search: the film route redirects a series to its player, which is refused.
    pages.set(`${origin}/63174?lang=vf`, player('Lucifer S1E1', `tv|63174|1|1|vf|${future}`));
    episode('63174', 'Lucifer', 1, 1, { vf: 'lucifer_s1e1' });
    assert.deepEqual(await provider.search(' 63174 '),
      [{ id: 'vidzy::63174', title: 'Lucifer', type: 'series', providerId: 'vidzy' }]);
    failures.set(`${origin}/1396?lang=vf`, 404);
    failures.set(`${origin}/serie/354912/1/1?lang=vf`, 404);
    assert.deepEqual((await provider.search('354912')).map(result => [result.type, result.title]), [['movie', 'Coco']]);
    pages.set('https://catalogue.test/v1/search?query=Lucifer', { results: [
      { id: '63174', type: 'series', title: 'Lucifer (2016)', providerId: 'vidzy' },
    ] });
    const searched = await catalogued.search('Lucifer');
    assert.equal(searched[0].id, 'vidzy::63174', 'Keep library identities');
    assert.equal(searched[0].providerId, 'vidzy');
    await assert.rejects(provider.search('Lucifer'), /catalogue TMDB/);

    // Parsers.
    assert.deepEqual(decodeMoviezToken(token(`tv|1396|5|16|vostfr|${future}`)),
      { type: 'tv', tmdbId: '1396', season: 5, episode: 16, language: 'vostfr', expiresAt: future });
    assert.equal(decodeMoviezToken('bW92aWV8NTUwfDB8MHx2ZnwxNzk4MTkxMzIz.sig')?.tmdbId, '550', 'Real unpadded token');
    assert.equal(decodeMoviezToken(token('movie|550|0|0|vf')), null);
    assert.equal(decodeMoviezToken(token(`show|550|0|0|vf|${future}`)), null);
    assert.equal(decodeMoviezToken('%%%.sig'), null);
    assert.equal(readMoviezPlayer('<script>window.P2 = {bad};</script>'), null);
    assert.equal(readMoviezPlayer('<script>window.P2 = {"t": "short"};</script>'), null);
    assert.equal(readMoviezPlayer(player('Coco', `movie|354912|0|0|vf|${future}`))?.title, 'Coco');
    assert.equal(isUsableMoviezHls(hls('ok')), true);
    assert.equal(isUsableMoviezHls('http://strm5.uqload.vc/hls2/a/master.m3u8'), false);
    assert.equal(isUsableMoviezHls('https://strm5.uqload.vc/v/a/n.mp4'), false);
    assert.equal(isUsableMoviezHls('https://strm5.uqload.vc/ads/master.m3u8'), false);
    assert.equal(isUsableMoviezHls(undefined), false);
    // A separate audio track far shorter than the video is a truncated upload:
    // that language is skipped and the next one is offered.
    const media = (segments: number, seconds = 5) =>
      `#EXTM3U\n#EXT-X-TARGETDURATION:${seconds}\n` +
      Array.from({ length: segments }, (_, index) => `#EXTINF:${seconds.toFixed(3)},\nseg-${index}.ts\n`).join('') +
      '#EXT-X-ENDLIST\n';
    const multiLanguage = (file: string) =>
      '#EXTM3U\n' +
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="English",LANGUAGE="en",AUTOSELECT=YES,DEFAULT=YES,URI="https://strm5.uqload.vc/hls2/01/02501/${file}/index-a1.m3u8?t=sig"\n` +
      `#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="Français",LANGUAGE="fr",AUTOSELECT=NO,DEFAULT=NO,URI="https://strm5.uqload.vc/hls2/01/02501/${file}/index-a2.m3u8?t=sig"\n` +
      '#EXT-X-STREAM-INF:BANDWIDTH=555370,RESOLUTION=640x360,AUDIO="audio0"\n' +
      `https://strm5.uqload.vc/hls2/01/02501/${file}/index-v1.m3u8?t=sig\n`;
    pages.set(`${origin}/api/check/674`, { available: true, detectedType: 'movie', tmdb_id: 674,
      title: 'Harry Potter et la Coupe de feu', languages: ['vf', 'vostfr'] });
    film('674', 'Harry Potter et la Coupe de feu', { vf: 'hp_vf', vostfr: 'hp_vostfr' });
    manifests.set('hp_vf', multiLanguage('hp_vf'));
    playlists.set('/hls2/01/02501/hp_vf/index-v1.m3u8', media(1884));
    playlists.set('/hls2/01/02501/hp_vf/index-a1.m3u8', media(503));
    playlists.set('/hls2/01/02501/hp_vf/index-a2.m3u8', media(503));
    const goblet = await provider.getStreams('vidzy::movie::674', undefined, { type: 'movie' });
    assert.deepEqual(goblet.map(stream => stream.language), ['VOSTFR'], 'Truncated VF audio is skipped');

    // Only the French track counts for VF: a complete French track is kept.
    playlists.set('/hls2/01/02501/hp_vf/index-a2.m3u8', media(1880));
    const repaired = await provider.getStreams('vidzy::movie::674', undefined, { type: 'movie' });
    assert.deepEqual(repaired.map(stream => stream.language), ['VF', 'VOSTFR']);

    // Unreadable audio playlists do not block playback.
    playlists.set('/hls2/01/02501/hp_vf/index-a2.m3u8', 503);
    const unreadable = await provider.getStreams('vidzy::movie::674', undefined, { type: 'movie' });
    assert.deepEqual(unreadable.map(stream => stream.language), ['VF', 'VOSTFR']);

    // With every language truncated, the error says why.
    playlists.set('/hls2/01/02501/hp_vf/index-a2.m3u8', media(503));
    manifests.set('hp_vostfr', multiLanguage('hp_vostfr'));
    playlists.set('/hls2/01/02501/hp_vostfr/index-v1.m3u8', media(1884));
    playlists.set('/hls2/01/02501/hp_vostfr/index-a1.m3u8', media(503));
    await assert.rejects(
      provider.getStreams('vidzy::movie::674', undefined, { type: 'movie' }),
      /Piste audio incomplète chez l’hébergeur \(42 min de son pour 2 h 37 de vidéo\)/
    );

    // Helpers.
    assert.equal(playlistDuration(media(3, 4.5)), 13.5);
    assert.equal(isAudioTruncated(2512, 9425), true);
    assert.equal(isAudioTruncated(9400, 9425), false, 'A few seconds short is normal');
    assert.equal(isAudioTruncated(500, 600), false, 'Under two minutes of gap is tolerated');
    assert.equal(isAudioTruncated(0, 9425), false, 'An empty reading is not a verdict');
    const master = multiLanguage('x');
    assert.ok(audioCheckTargets(master, hls('x'), 'vf')!.audio.endsWith('/x/index-a2.m3u8?t=sig'));
    assert.ok(audioCheckTargets(master, hls('x'), 'vostfr')!.audio.endsWith('/x/index-a1.m3u8?t=sig'));
    assert.equal(audioCheckTargets('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1\nv.m3u8\n', hls('x'), 'vf'), null,
      'Muxed audio is not checked');
  } finally {
    axios.defaults.adapter = originalAdapter;
  }
}
