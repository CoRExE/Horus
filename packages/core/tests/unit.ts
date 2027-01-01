import assert from 'node:assert/strict';
import { testAnimeSamaLanguages } from './anime-sama';
import { testVidzyMediaTypes } from './vidzy';
import { testMoviez } from './moviez';
import { testCatalogDetails } from './catalog';
import { testAccent } from './accent';
import { testLanguages } from './languages';
import {
  formatRemoteMediaTitle,
  formatDlnaTime,
  formatPlaybackTime,
  groupStreamsByLanguage,
  inferStreamFormat,
  normalizeStreamLanguage,
  parseDlnaTime,
  selectPlaybackDuration,
  sortStreamLanguages,
  sortStreamsForRemotePlayback,
  Stream,
} from '../src/types';
import { Unpacker } from '../src/utils/Unpacker';
import {
  extractFsvidHlsSource,
  isPromotionalMediaUrl,
} from '../src/utils/FsvidExtractor';
import {
  extractVidzyHlsSource,
  extractVidzyMediaSource,
  extractVidzyIframeUrl,
} from '../src/providers/Vidzy';

const streams: Stream[] = [
  { url: 'https://example.test/vf.m3u8', language: 'VF', server: 'A' },
  { url: 'https://example.test/vostfr.m3u8', language: 'VOSTFR', server: 'B' },
  { url: 'https://example.test/vf-2.m3u8', language: 'VF', server: 'C' },
];

const grouped = groupStreamsByLanguage(streams);
assert.deepEqual(Object.keys(grouped), ['VF', 'VOSTFR']);
assert.equal(grouped.VF.length, 2);
assert.equal(grouped.VOSTFR[0].server, 'B');
assert.equal(normalizeStreamLanguage('vff'), 'VF');
assert.equal(normalizeStreamLanguage('vf-2'), 'VF');
assert.equal(normalizeStreamLanguage('sub-fr'), 'VOSTFR');
assert.equal(normalizeStreamLanguage('english'), 'VO');
assert.deepEqual(sortStreamLanguages(['VO', 'VOSTFR', 'VF']), ['VF', 'VOSTFR', 'VO']);
assert.deepEqual(
  sortStreamsForRemotePlayback([
    { url: 'https://example.test/master.m3u8', language: 'VF', server: 'HLS' },
    { url: 'https://example.test/video.mp4', language: 'VF', server: 'MP4' },
  ]).map(stream => stream.server),
  ['MP4', 'HLS']
);

assert.equal(inferStreamFormat(streams[0]), 'hls');
assert.equal(
  inferStreamFormat({ url: 'https://example.test/master.m3u8?token=abc' }),
  'hls'
);
assert.equal(
  inferStreamFormat({ url: 'https://example.test/playback?id=42', format: 'hls' }),
  'hls'
);
assert.equal(
  inferStreamFormat({ url: 'https://example.test/video.mp4?token=abc' }),
  'file'
);

assert.equal(
  formatRemoteMediaTitle(
    { title: 'Dune', type: 'movie' },
    { id: 'dune::movie', number: 1, title: 'Film' }
  ),
  'Dune'
);
assert.equal(
  formatRemoteMediaTitle(
    { title: 'Loki', type: 'series' },
    { id: 'loki::4', number: 4, title: 'Saison 1 - Épisode 4' }
  ),
  'Loki - Saison 1 - Ep 4'
);
assert.equal(
  formatRemoteMediaTitle(
    { title: 'Loki - Saison 1', type: 'series' },
    { id: 'loki::4', number: 4, title: 'Épisode 4' }
  ),
  'Loki - Saison 1 - Ep 4'
);

assert.equal(parseDlnaTime('01:02:03'), 3723);
assert.equal(parseDlnaTime('NOT_IMPLEMENTED'), 0);
assert.equal(parseDlnaTime('invalid'), 0);
assert.equal(formatDlnaTime(3723.9), '01:02:03');
assert.equal(formatPlaybackTime(83), '1:23');
assert.equal(formatPlaybackTime(3723), '1:02:03');
assert.equal(selectPlaybackDuration(7_200, 42, true), 7_200);
assert.equal(selectPlaybackDuration(undefined, 42, false), 0);
assert.equal(selectPlaybackDuration(undefined, 7_200, true), 7_200);

const packed = "eval(function(p,a,c,k,e,d){return p}('0 1',2,2,'hello|world'.split('|'),0,{}))";
assert.equal(Unpacker.unpack(packed), 'hello world');
const invalidPacked = "eval(function(p,a,c,k,e,d){return p}('0',1,1,'boom'.split('|'),0,{}))";
assert.equal(Unpacker.unpack(invalidPacked), invalidPacked);

const fsvidKey = [214, 91, 173, 44, 122, 250, 19, 88];
const fsvidRealUrl = 'https://r1.fsvid.lol/hls2/media/master.m3u8?token=valid';
const fsvidPayload = Buffer.from(
  Array.from(fsvidRealUrl, (character, index) =>
    character.charCodeAt(0) ^ fsvidKey[index % fsvidKey.length]
  )
).toString('base64');
const fsvidFixture = `
  var _fsvHls="https://s1.fsvid.lol/troll/master.m3u8";
  videojs('vjsplayer', {sources:[{src:(function(s){
    var k=[${fsvidKey.join(',')}],b=atob(s),r="";
    for(var i=0;i<b.length;i++){r+=String.fromCharCode(b.charCodeAt(i)^k[i%8])}
    return r
  })("${fsvidPayload}"),type:"application/x-mpegURL"}]});
`;
assert.equal(extractFsvidHlsSource(fsvidFixture), fsvidRealUrl);

const rotatingHostname = 'fsvid.lol';
const rotatingHostnameKey = Array.from(rotatingHostname).reduce(
  (sum, character) => (sum + character.charCodeAt(0)) & 0xff,
  0
);
const rotatingPayload = Buffer.from(
  Array.from(fsvidRealUrl, (character, index) =>
    character.charCodeAt(0) ^ ((0x3d + index * 89 + rotatingHostnameKey) & 0xff)
  ).reverse()
).toString('base64');
const rotatingFixture = [
  'videojs("vjsplayer", {sources:[{src:(function(s){',
  '  var h=(location&&location.hostname)||"",H=0;',
  '  for(var j=0;j<h.length;j++){H=(H+h.charCodeAt(j))&255}',
  '  var b=atob(s),a=b.split("").reverse().join(""),r="";',
  '  for(var i=0;i<a.length;i++){',
  '    var kk=(0x3d+i*89+H)&255;',
  '    r+=String.fromCharCode(a.charCodeAt(i)^kk)',
  '  }',
  '  return r',
  '})("' + rotatingPayload + '"),type:"application/x-mpegURL"}]});',
].join('\n');
assert.equal(
  extractFsvidHlsSource(rotatingFixture, rotatingHostname),
  fsvidRealUrl
);
assert.equal(extractFsvidHlsSource(rotatingFixture), null);

// Vidzy now includes the width of a hidden 1in element in the rotating key.
// Keep the old fixture above to cover embeds that have not switched yet.
const browserHostname = 'vidzy.cc';
const browserHostnameKey = Array.from(browserHostname).reduce(
  (sum, character) => (sum + character.charCodeAt(0)) & 0xff,
  0
);
const browserHlsUrl = 'https://v6.vidzy.cc/hls2/media/master.m3u8?token=valid';
const browserPayload = Buffer.from(
  Array.from(browserHlsUrl, (character, index) =>
    character.charCodeAt(0) ^ ((0x3d + index * 89 + browserHostnameKey + 96) & 0xff)
  ).reverse()
).toString('base64');
const browserFixture = rotatingFixture
  .replace(rotatingPayload, browserPayload)
  .replace('var b=atob(s)', [
    'var BC=0;try{var _d=document.createElement("div");',
    '_d.style.cssText="position:absolute;visibility:hidden;width:1in";',
    '(document.body||document.documentElement).appendChild(_d);',
    'BC=_d.offsetWidth|0;if(_d.parentNode)_d.parentNode.removeChild(_d);',
    '}catch(e){}var b=atob(s)',
  ].join(''))
  .replace('0x3d+i*89+H', '0x3d+i*89+H+BC')
  .replace('return r', 'return /^https?:/.test(r)?r:"https://v6.vidzy.cc/troll/master.m3u8"');
assert.equal(extractFsvidHlsSource(browserFixture, browserHostname), browserHlsUrl);
assert.equal(extractVidzyHlsSource(browserFixture, browserHostname), browserHlsUrl);
assert.equal(extractFsvidHlsSource(browserFixture), null);
assert.equal(extractFsvidHlsSource(browserFixture, 'another.vidzy.cc'), null);
assert.equal(extractFsvidHlsSource(
  browserFixture.replace('width:1in', 'width:2in'), browserHostname
), null, 'Do not guess a key for an unknown DOM measurement');
assert.equal(extractFsvidHlsSource(
  browserFixture.replaceAll('BC', 'layoutWidth'), browserHostname
), browserHlsUrl, 'The layout variable name is not part of the encoding');

// Regression: the live player observed on October 8 uses calc(1in + 43px).
// Encode independent payloads to check that offsets are read, not guessed.
for (const offset of [43, 17, -5]) {
  const payload = Buffer.from(Array.from(browserHlsUrl, (character, index) =>
    character.charCodeAt(0) ^ ((0x3d + index * 89 + browserHostnameKey + 96 + offset) & 0xff)
  ).reverse()).toString('base64');
  const fixture = browserFixture.replace(browserPayload, payload)
    .replace('width:1in', `width:calc(1in ${offset < 0 ? '-' : '+'} ${Math.abs(offset)}px)`);
  assert.equal(extractFsvidHlsSource(fixture, browserHostname), browserHlsUrl);
  assert.equal(extractVidzyHlsSource(fixture, browserHostname), browserHlsUrl);
  assert.equal(extractFsvidHlsSource(fixture, 'another.vidzy.cc'), null);
}
for (const width of ['calc(1in + 43%)', 'calc(1in + var(--offset))', 'calc(1in - 100px)', 'calc(1in + 99999px)']) {
  assert.equal(extractFsvidHlsSource(browserFixture.replace('width:1in', `width:${width}`), browserHostname), null);
}
assert.equal(extractFsvidHlsSource(browserFixture.replace('_d.offsetWidth', '_other.offsetWidth'), browserHostname), null);

// October 9: a percentage-sized child is measured, with a changing parent offset.
const childLayout = (offset: number, percent = 50) => [
  'var BC=0;try{var _p=document.createElement("div");',
  `_p.style.cssText="position:absolute;visibility:hidden;left:-9999px;padding:0;border:0;margin:0;width:calc(1in + ${offset}px)";`,
  'var _ch=document.createElement("div");',
  `_ch.style.cssText="padding:0;border:0;margin:0;height:1px;width:${percent}%";`,
  '_p.appendChild(_ch);(document.body||document.documentElement).appendChild(_p);',
  'BC=_ch.offsetWidth|0;if(_p.parentNode)_p.parentNode.removeChild(_p);',
  '}catch(e){}',
].join('');
const withLayout = (layout: string, measuredWidth: number) => {
  const payload = Buffer.from(Array.from(browserHlsUrl, (character, index) =>
    character.charCodeAt(0) ^ ((0x3d + index * 89 + browserHostnameKey + measuredWidth) & 0xff)
  ).reverse()).toString('base64');
  return browserFixture.replace(browserPayload, payload)
    .replace(/var BC=0;try\{[\s\S]*?\}catch\(e\)\{\}/, layout);
};
for (const [offset, percent] of [[80, 50], [56, 50], [174, 50], [104, 35], [104, 12.5]]) {
  const fixture = withLayout(childLayout(offset, percent), (96 + offset) * percent / 100);
  assert.equal(extractFsvidHlsSource(fixture, browserHostname), browserHlsUrl);
  assert.equal(extractVidzyHlsSource(fixture, browserHostname), browserHlsUrl);
  assert.equal(extractFsvidHlsSource(fixture.replaceAll('_p', 'container').replaceAll('_ch', 'child'), browserHostname), browserHlsUrl);
}
const nestedLayout = childLayout(104).replace('_p.appendChild(_ch);', [
  'var _middle=document.createElement("div");',
  '_middle.style.cssText="padding:0;border:0;margin:0;width:50%";',
  '_p.appendChild(_middle);_middle.appendChild(_ch);',
].join(''));
assert.equal(extractFsvidHlsSource(withLayout(nestedLayout, 50), browserHostname), browserHlsUrl);

// October 16: the measured child uses calc(100% - Npx), not a plain percentage.
// Independently encode the expected integer width for changing parent/child offsets.
for (const [offset, width, measured] of [
  [50, 'calc(100% - 57px)', 89],
  [104, 'calc(100% - 32px)', 168],
  [80, 'calc(50% + 7px)', 95],
  [104, 'calc(12.5% - 5px)', 20],
] as const) {
  const fixture = withLayout(childLayout(offset).replace('width:50%', `width:${width}`), measured);
  assert.equal(extractFsvidHlsSource(fixture, browserHostname), browserHlsUrl);
  assert.equal(extractVidzyHlsSource(fixture, browserHostname), browserHlsUrl);
  assert.equal(extractFsvidHlsSource(fixture.replaceAll('_p', 'container').replaceAll('_ch', 'child'), browserHostname), browserHlsUrl);
  assert.equal(extractFsvidHlsSource(fixture, 'another.vidzy.cc'), null);
}
assert.equal(extractFsvidHlsSource(withLayout(
  nestedLayout.replace('_middle.style.cssText="padding:0;border:0;margin:0;width:50%"',
    '_middle.style.cssText="padding:0;border:0;margin:0;width:calc(100% - 30px)"'), 85
), browserHostname), browserHlsUrl);
for (const [width, measured] of [
  ['calc(100% - var(--offset))', 89], ['calc(100% - 57%)', 89], ['calc(100% - 99999px)', -99853],
  ['calc(150% - 57px)', 162], ['calc(0% + 89px)', 89], ['calc(100% - 146px)', 0],
  ['calc(100% - 147px)', -1], ['calc(100% + 9999px)', 10145], ['calc(12.5% - 5px)', 13.25],
] as const) {
  const layout = childLayout(50).replace('width:50%', `width:${width}`);
  assert.equal(extractFsvidHlsSource(withLayout(layout, measured), browserHostname), null);
}
for (const layout of [
  childLayout(50).replace('_p.appendChild(_ch);', ''),
  childLayout(50).replace('_p.appendChild(_ch);', '_p.appendChild(_ch);_other.appendChild(_ch);'),
  childLayout(50).replace('border:0', 'border:1px solid black'),
  childLayout(50).replace('padding:0', 'padding:2px'),
  childLayout(50).replace('width:50%', 'width:50%;min-width:200px'),
]) {
  assert.equal(extractFsvidHlsSource(withLayout(layout.replace('width:50%', 'width:calc(100% - 57px)'), 89), browserHostname), null);
}
for (const layout of [
  childLayout(43), // Fractional widths require browser layout/rounding; fail closed.
  childLayout(80).replace('_p.appendChild(_ch);', ''),
  childLayout(80).replace('_p.appendChild(_ch);', '_p.appendChild(_ch);_other.appendChild(_ch);'),
  childLayout(80).replace('border:0', 'border:1px solid black'),
  childLayout(80).replace('padding:0', 'padding:2px'),
  childLayout(80).replace('width:50%', 'width:50%;min-width:200px'),
  childLayout(80).replace('_p.appendChild(_ch);', '_ch.appendChild(_p);_p.appendChild(_ch);').replace('calc(1in + 80px)', '50%'),
]) assert.equal(extractFsvidHlsSource(withLayout(layout, 88), browserHostname), null);

assert.equal(
  extractFsvidHlsSource(
    `videojs('vjsplayer',{sources:[{src:"${fsvidRealUrl}",type:"application/x-mpegURL"}]})`
  ),
  fsvidRealUrl
);
assert.equal(
  extractFsvidHlsSource(
    'videojs("vjsplayer",{sources:[{src:"https://s1.fsvid.lol/troll/master.m3u8",type:"application/x-mpegURL"}]})'
  ),
  null
);
assert.equal(isPromotionalMediaUrl('https://cdn.example/ad/master.m3u8'), true);
assert.equal(isPromotionalMediaUrl(fsvidRealUrl), false);

assert.equal(
  extractVidzyIframeUrl(
    '<iframe src="https://vidzy.cc/embed-safe.html"></iframe>'
  ),
  'https://vidzy.cc/embed-safe.html'
);
assert.equal(
  extractVidzyIframeUrl(
    '<iframe src="https://v6.vidzy.cc/embed-safe.html"></iframe>'
  ),
  'https://v6.vidzy.cc/embed-safe.html'
);
assert.equal(
  extractVidzyIframeUrl(
    '<iframe src="https://v6.vidzy.org/embed-safe.html"></iframe>'
  ),
  'https://v6.vidzy.org/embed-safe.html'
);
assert.equal(
  extractVidzyIframeUrl(
    '<iframe src="https://vidzy.cc.attacker.example/embed.html"></iframe>'
  ),
  null
);
assert.equal(
  extractVidzyIframeUrl(
    '<iframe src="https://vidzy.org.attacker.example/embed.html"></iframe>'
  ),
  null
);
assert.equal(
  extractVidzyIframeUrl('<iframe src="https://evilvidzy.org/embed.html"></iframe>'),
  null
);

const vidzyHlsUrl =
  'https://u14.vidzy.cc/hls2/08/00019/video/master.m3u8?token=valid';
assert.equal(
  extractVidzyHlsSource(
    `videojs('vjsplayer',{sources:[{src:"${vidzyHlsUrl}",type:"application/x-mpegURL"}]})`,
    'vidzy.cc'
  ),
  vidzyHlsUrl
);
// HLS URLs on vidzy.org subdomains are accepted too.
const vidzyOrgHlsUrl =
  'https://u14.vidzy.org/hls2/08/00019/video/master.m3u8?token=valid';
assert.equal(
  extractVidzyHlsSource(
    `videojs('vjsplayer',{sources:[{src:"${vidzyOrgHlsUrl}",type:"application/x-mpegURL"}]})`,
    'vidzy.cc'
  ),
  vidzyOrgHlsUrl
);
assert.equal(
  extractVidzyHlsSource(
    'videojs("vjsplayer",{sources:[{src:"https://evil.example/video/master.m3u8",type:"application/x-mpegURL"}]})',
    'vidzy.cc'
  ),
  null
);

// Since 15/11/2026 the player declares a direct MP4 next to the plain-text HLS decoy.
const vidzyMp4 = 'https://u14.vidzy.org/v/08/00013/abc_n/n.mp4?t=sig&s=1794705951&e=14400&f=66376&sp=200&i=0.0';
const mp4Player = `var _fsvHls="https://s1.fsvid.lol/troll/master.m3u8";player = videojs('vjsplayer', {` +
  `sources: [{src: "${vidzyMp4}", type: "video/mp4"}] });`;
assert.equal(extractVidzyHlsSource(mp4Player, 'vidzy.cc'), null, 'The decoy is never an HLS source');
assert.equal(extractVidzyMediaSource(mp4Player, 'vidzy.cc'), vidzyMp4);
assert.equal(
  extractVidzyMediaSource(mp4Player.replace('u14.vidzy.org', 'u14.vidzy.org.evil.test'), 'vidzy.cc'),
  null,
  'An MP4 outside Vidzy is rejected'
);
assert.equal(
  extractVidzyMediaSource(
    `videojs('v',{sources:[{src:"${vidzyHlsUrl}",type:"application/x-mpegURL"},{src:"${vidzyMp4}",type:"video/mp4"}]})`,
    'vidzy.cc'
  ),
  vidzyHlsUrl,
  'HLS is preferred: it carries the separate audio tracks'
);

testAnimeSamaLanguages().then(testVidzyMediaTypes).then(testMoviez).then(testCatalogDetails).then(testAccent).then(testLanguages).then(() => {
  console.log('Core unit tests passed (including Anime-sama languages, Vidzy media types and Moviez).');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
