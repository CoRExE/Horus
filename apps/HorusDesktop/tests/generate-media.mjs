import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const directory = fileURLToPath(new URL("./.media-fixtures/", import.meta.url));
mkdirSync(directory, { recursive: true });
function ffmpeg(args) {
  const result = spawnSync(
    "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-y", ...args],
    { encoding: "utf8" },
  );
  if (result.error || result.status !== 0)
    throw new Error(result.error?.message || result.stderr);
  return result.stdout;
}

// The embedded LGPL FFmpeg has no libx264. The media tests only copy streams,
// so its built-in MPEG-4 encoder is enough: macOS releases use it because
// Homebrew no longer ships an FFmpeg bottle for Intel Macs.
const x264 = /^\s*V\S*\s+libx264\s/m.test(ffmpeg(["-encoders"]));
const video = x264
  ? ["-c:v", "libx264", "-preset", "ultrafast"]
  : ["-c:v", "mpeg4", "-q:v", "5"];
// MP4 keeps the MPEG-4 headers out of band; repeat them on each keyframe so
// the MPEG-TS segments stay readable on their own.
const segmentFilters = x264 ? [] : ["-bsf:v", "dump_extra=freq=keyframe"];

// Generated colour bars and silent audio: no external media or network access.
ffmpeg([
  "-f",
  "lavfi",
  "-i",
  "testsrc2=size=320x180:rate=10",
  "-f",
  "lavfi",
  "-i",
  "anullsrc=r=44100:cl=stereo",
  "-t",
  "6",
  ...video,
  "-pix_fmt",
  "yuv420p",
  "-g",
  "10",
  "-c:a",
  "aac",
  "-movflags",
  "+faststart",
  join(directory, "sample.mp4"),
]);
// .mpegts also prevents Vite from treating video segments as TypeScript sources.
ffmpeg([
  "-i",
  join(directory, "sample.mp4"),
  "-c",
  "copy",
  ...segmentFilters,
  "-hls_time",
  "1",
  "-hls_list_size",
  "0",
  "-hls_segment_filename",
  join(directory, "segment%02d.mpegts"),
  join(directory, "sample.m3u8"),
]);

// Multi-language master shaped like Moviez/uqload: the lowest variant comes
// first and English is listed first as DEFAULT, while French is wanted.
// Channel counts tell the tracks apart: English stereo, French mono.
const hls = (name, args) =>
  ffmpeg([
    ...args,
    "-hls_time",
    "1",
    "-hls_list_size",
    "0",
    "-hls_segment_filename",
    join(directory, `${name}%02d.mpegts`),
    join(directory, `${name}.m3u8`),
  ]);
hls("multi-low", [
  "-i",
  join(directory, "sample.mp4"),
  "-vf",
  "scale=160:90",
  ...video,
  "-pix_fmt",
  "yuv420p",
  "-g",
  "10",
  "-c:a",
  "copy",
  ...segmentFilters,
]);
for (const [language, frequency, channels] of [
  ["en", 440, 2],
  ["fr", 880, 1],
]) {
  hls(`audio-${language}`, [
    "-f",
    "lavfi",
    "-i",
    `sine=frequency=${frequency}:sample_rate=44100:duration=6`,
    "-ac",
    String(channels),
    "-c:a",
    "aac",
  ]);
}
writeFileSync(
  join(directory, "multi.m3u8"),
  [
    "#EXTM3U",
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="English",LANGUAGE="en",AUTOSELECT=YES,DEFAULT=YES,URI="audio-en.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="audio0",NAME="Français",LANGUAGE="fr",AUTOSELECT=NO,DEFAULT=NO,URI="audio-fr.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=200000,RESOLUTION=160x90,AUDIO="audio0"',
    "multi-low.m3u8",
    '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=320x180,AUDIO="audio0"',
    "sample.m3u8",
    "",
  ].join("\n"),
);
console.log(`Fixtures média générées dans ${directory}`);
