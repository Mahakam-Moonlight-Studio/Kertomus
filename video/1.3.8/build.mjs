// Builds the Kertomus 1.3.8 launch video package from the raw OBS recording.
//
//   node video/1.3.8/build.mjs                # build, then remove .work/
//   node video/1.3.8/build.mjs --keep-work    # keep .work/ for inspection
//   node video/1.3.8/build.mjs --only=short   # one film: trailer | trailer-id | short | demo
//   node video/1.3.8/build.mjs --remux       # re-encode only the score into finished films
//
// Every frame comes from `2027-01-02 08-05-09.mp4`. The score is synthesised by
// music.mjs (original, no samples, copyright-free). No stock footage, no voice.
// Outputs live next to this file; a full run also refreshes the web copies in docs/.
// Needs ffmpeg with libass, libx264, libfreetype and libmp3lame.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { renderMusic } from './music.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, '../..');
const SRC = path.join(ROOT, '2027-01-02 08-05-09.mp4');
const WORK = path.join(DIR, '.work');
const SHOTS = path.join(WORK, 'shots');
const VSHOTS = path.join(WORK, 'vshots');
const STILLS = path.join(WORK, 'stills');

const FPS = 30;
const W16 = 1920;
const H16 = 878;
const VW = 1080;
const VH = 980;
const INK = '15110D';
const GOLD = 'E3AE43';
const TRACK = '2A2118';

const args = process.argv.slice(2);
const KEEP_WORK = args.includes('--keep-work');
const REMUX = args.includes('--remux');
const ONLY = (args.find((a) => a.startsWith('--only=')) || '').split('=')[1];

if (!fs.existsSync(SRC)) {
  console.error(`Missing source recording: ${SRC}`);
  process.exit(1);
}

for (const dir of [WORK, SHOTS, VSHOTS, STILLS]) fs.mkdirSync(dir, { recursive: true });

function runFfmpeg(argv) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-v', 'error', '-y', ...argv], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error('ffmpeg failed:\n' + (result.stderr || ''));
    process.exit(1);
  }
}

function ffprobe(file) {
  const result = spawnSync(
    'ffprobe',
    ['-v', 'error', '-show_entries', 'format=duration,size:stream=codec_type,codec_name,width,height,avg_frame_rate,channels,sample_rate', '-of', 'json', file],
    { cwd: ROOT, encoding: 'utf8' }
  );
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

const frames = (seconds) => Math.round(seconds * FPS);
const even = (n) => (n % 2 === 0 ? n : n + 1);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

function extractStill(time, name) {
  const out = path.join(STILLS, `${name}.png`);
  if (!fs.existsSync(out)) {
    runFfmpeg(['-ss', String(time), '-i', SRC, '-frames:v', '1', out]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// ASS helpers
// ---------------------------------------------------------------------------

const C = {
  cream: '&H00DCECF4',
  sand: '&H00B8CDD9',
  gold: '&H0043AEE3',
  muted: '&H006C7F8C',
  ink: '&H000D1115'
};

function assTime(seconds) {
  const total = Math.round(seconds * 100);
  const h = Math.floor(total / 360000);
  const m = Math.floor(total / 6000) % 60;
  const s = Math.floor(total / 100) % 60;
  const cs = total % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function assText(text) {
  return text.replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\n/g, '\\N');
}

const STYLE_FORMAT =
  'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding';

function style(name, font, size, color, { bold = false, spacing = 0, align = 7, ml = 64, mr = 64 } = {}) {
  return `Style: ${name},${font},${size},${color},${color},&H00000000,&H00000000,${bold ? -1 : 0},0,0,0,100,100,${spacing},0,1,0,0,${align},${ml},${mr},0,1`;
}

function assDoc(playW, playH, styles, events) {
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${playW}
PlayResY: ${playH}
WrapStyle: 2
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709

[V4+ Styles]
${STYLE_FORMAT}
${styles.join('\n')}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}

function dialogue(start, end, styleName, pos, text, { align, fadeIn = 200 } = {}) {
  const tags = [`\\pos(${pos[0]},${pos[1]})`];
  if (align) tags.unshift(`\\an${align}`);
  if (fadeIn > 0) tags.push(`\\fad(${fadeIn},0)`);
  return `Dialogue: 0,${assTime(start)},${assTime(end)},${styleName},,0,0,0,,{${tags.join('')}}${assText(text)}`;
}

const STYLES_16 = [
  style('Kick', 'Segoe UI', 22, C.gold, { bold: true, spacing: 1.8 }),
  style('Head', 'Georgia', 60, C.cream, { bold: true }),
  style('Sub', 'Segoe UI', 28, C.sand),
  style('Step', 'Segoe UI', 22, C.muted, { bold: true, spacing: 1.5, align: 9 }),
  style('EndKick', 'Segoe UI', 26, C.gold, { bold: true, spacing: 2.2, align: 5 }),
  style('EndTitle', 'Georgia', 140, C.cream, { bold: true, align: 5 }),
  style('EndLine', 'Georgia', 46, C.cream, { bold: true, align: 5 }),
  style('EndInfo', 'Segoe UI', 29, C.sand, { align: 5 }),
  style('EndGold', 'Segoe UI', 26, C.gold, { bold: true, spacing: 0.6, align: 5 }),
  style('EndUrl', 'Segoe UI', 28, C.cream, { align: 5 }),
  style('EndSmall', 'Segoe UI', 22, C.muted, { align: 5 })
];

function buildAss16(file, film) {
  const events = [];
  for (const c of film.captions) {
    events.push(dialogue(c.start, c.end, 'Step', [1856, 24], c.step));
    events.push(dialogue(c.start, c.end, 'Kick', [64, 22], c.kick));
    events.push(dialogue(c.start, c.end, 'Head', [64, 52], c.head));
    events.push(dialogue(c.start, c.end, 'Sub', [64, 126], c.sub));
  }
  const e = film.end;
  events.push(dialogue(e.start, film.duration, 'EndKick', [960, 258], e.kick, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'EndTitle', [960, 392], 'Kertomus', { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'EndLine', [960, 560], e.line, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'EndInfo', [960, 640], e.info, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'EndGold', [960, 710], e.gold, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'EndUrl', [960, 764], e.url, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'EndSmall', [960, 818], e.small, { align: 5, fadeIn: 260 }));
  fs.writeFileSync(file, assDoc(1920, 1080, STYLES_16, events));
}

const STYLES_V = [
  style('VKick', 'Segoe UI', 24, C.gold, { bold: true, spacing: 1.6, align: 8, ml: 60, mr: 60 }),
  style('VStep', 'Segoe UI', 20, C.muted, { bold: true, spacing: 1.2, align: 9, ml: 40, mr: 40 }),
  style('VHead', 'Georgia', 66, C.cream, { bold: true, align: 8, ml: 40, mr: 40 }),
  style('VSub', 'Segoe UI', 31, C.sand, { align: 8, ml: 60, mr: 60 }),
  style('VFootGold', 'Segoe UI', 28, C.gold, { bold: true, spacing: 0.5, align: 5, ml: 60, mr: 60 }),
  style('VFootUrl', 'Segoe UI', 26, C.cream, { align: 5, ml: 60, mr: 60 }),
  style('VFootSmall', 'Segoe UI', 23, C.muted, { align: 5, ml: 60, mr: 60 }),
  style('VEndKick', 'Segoe UI', 26, C.gold, { bold: true, spacing: 2, align: 5, ml: 60, mr: 60 }),
  style('VEndTitle', 'Georgia', 140, C.cream, { bold: true, align: 5 }),
  style('VEndLine', 'Georgia', 46, C.cream, { bold: true, align: 5, ml: 60, mr: 60 }),
  style('VEndInfo', 'Segoe UI', 27, C.sand, { align: 5, ml: 60, mr: 60 }),
  style('VEndGold', 'Segoe UI', 26, C.gold, { bold: true, spacing: 0.5, align: 5, ml: 60, mr: 60 }),
  style('VEndUrl', 'Segoe UI', 28, C.cream, { align: 5, ml: 60, mr: 60 }),
  style('VEndSmall', 'Segoe UI', 22, C.muted, { align: 5, ml: 60, mr: 60 })
];

function buildAssV(file, film) {
  const events = [];
  for (const c of film.captions) {
    events.push(dialogue(c.start, c.end, 'VStep', [1040, 48], c.step, { align: 9 }));
    events.push(dialogue(c.start, c.end, 'VKick', [540, 102], c.kick, { align: 8 }));
    events.push(dialogue(c.start, c.end, 'VHead', [540, 156], c.head, { align: 8 }));
    events.push(dialogue(c.start, c.end, 'VSub', [540, 256], c.sub, { align: 8 }));
  }
  const footEnd = film.end.start;
  events.push(dialogue(0, footEnd, 'VFootGold', [540, 1560], 'Kertomus 1.3.8  ·  Free and open source', { align: 5, fadeIn: 300 }));
  events.push(dialogue(0, footEnd, 'VFootUrl', [540, 1612], film.url, { align: 5, fadeIn: 300 }));
  events.push(dialogue(0, footEnd, 'VFootSmall', [540, 1664], 'No account  ·  No telemetry  ·  Bring any model', { align: 5, fadeIn: 300 }));
  const e = film.end;
  events.push(dialogue(e.start, film.duration, 'VEndKick', [540, 552], e.kick, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'VEndTitle', [540, 690], 'Kertomus', { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'VEndLine', [540, 888], e.line, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'VEndInfo', [540, 1010], e.info, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'VEndGold', [540, 1088], e.gold, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'VEndUrl', [540, 1158], e.url, { align: 5, fadeIn: 260 }));
  events.push(dialogue(e.start, film.duration, 'VEndSmall', [540, 1220], e.small, { align: 5, fadeIn: 260 }));
  fs.writeFileSync(file, assDoc(1080, 1920, STYLES_V, events));
}

// ---------------------------------------------------------------------------
// Shot rendering
// ---------------------------------------------------------------------------

function renderStill16(spec) {
  const out = path.join(SHOTS, `${spec.name}.mp4`);
  const N = frames(spec.outDur);
  const img = extractStill(spec.still, `still-${spec.still}`);
  const [x, y, w, h] = spec.crop;
  const z0 = spec.zoomFrom ?? 1;
  const z1 = spec.zoomTo ?? 1.05;
  const filter =
    `[0:v]crop=${w}:${h}:${x}:${y},scale=iw*2:ih*2:flags=lanczos,` +
    `zoompan=z='${z0}+(${(z1 - z0).toFixed(4)})*on/${N - 1}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${N}:s=${W16}x${H16}:fps=${FPS},` +
    `trim=end_frame=${N},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v]`;
  runFfmpeg([
    '-i', img, '-filter_complex', filter, '-map', '[v]', '-frames:v', String(N),
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out
  ]);
  return out;
}

function renderShot16(spec) {
  const out = path.join(SHOTS, `${spec.name}.mp4`);
  if (!fs.existsSync(out)) {
    if (spec.still != null) return renderStill16(spec);
    const outDur = spec.outDur ?? spec.srcDur;
    const N = frames(outDur);
    const [x, y, w, h] = spec.crop;
    const hold = spec.hold ?? 0;
    const factor = (outDur - hold) / spec.srcDur;
    const speed = Math.abs(factor - 1) > 1e-6 ? `,setpts=PTS*${factor.toFixed(6)},fps=${FPS}` : '';
    const delogo = spec.delogo ? `,${spec.delogo}` : '';
    const filter =
      `[0:v]trim=duration=${spec.srcDur},setpts=PTS-STARTPTS${delogo},crop=${w}:${h}:${x}:${y},` +
      `scale=${W16}:${H16}:flags=lanczos,fps=${FPS}${speed},` +
      (hold > 0 ? `tpad=stop_mode=clone:stop_duration=${(hold + 0.25).toFixed(3)},` : '') +
      `trim=end_frame=${N},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v]`;
    runFfmpeg([
      '-ss', String(spec.start), '-t', (spec.srcDur + 0.6).toFixed(3), '-i', SRC,
      '-filter_complex', filter, '-map', '[v]', '-frames:v', String(N),
      '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out
    ]);
  }
  return out;
}

function renderStillV(spec) {
  const out = path.join(VSHOTS, `${spec.name}.mp4`);
  const N = frames(spec.outDur);
  const img = extractStill(spec.still, `still-${spec.still}`);
  const [x, y, w, h] = spec.crop;
  const fgH = even(Math.round((VW * h) / w));
  const fgY = Math.floor((VH - fgH) / 2);
  const z0 = spec.zoomFrom ?? 1;
  const z1 = spec.zoomTo ?? 1.05;
  const filter =
    `[0:v]crop=${w}:${h}:${x}:${y},scale=2160:${fgH * 2}:flags=lanczos,` +
    `zoompan=z='${z0}+(${(z1 - z0).toFixed(4)})*on/${N - 1}':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=${N}:s=${VW}x${fgH}:fps=${FPS},` +
    `trim=end_frame=${N},setpts=PTS-STARTPTS[fg];` +
    `[1:v]crop=${w}:${h}:${x}:${y},scale=${VW}:${VH}:force_original_aspect_ratio=increase,crop=${VW}:${VH},` +
    `gblur=sigma=26,eq=brightness=-0.28:saturation=0.85,trim=end_frame=${N},setpts=PTS-STARTPTS[bg];` +
    `[bg][fg]overlay=x=0:y=${fgY}:shortest=1,setsar=1,format=yuv420p[v]`;
  runFfmpeg([
    '-i', img, '-loop', '1', '-framerate', '30', '-t', (spec.outDur + 0.5).toFixed(3), '-i', img,
    '-filter_complex', filter, '-map', '[v]', '-frames:v', String(N),
    '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out
  ]);
  return out;
}

function renderShotV(spec) {
  const out = path.join(VSHOTS, `${spec.name}.mp4`);
  if (!fs.existsSync(out)) {
    if (spec.still != null) return renderStillV(spec);
    const outDur = spec.outDur ?? spec.srcDur;
    const N = frames(outDur);
    const [x, y, w, h] = spec.crop;
    const hold = spec.hold ?? 0;
    const factor = (outDur - hold) / spec.srcDur;
    const speed = Math.abs(factor - 1) > 1e-6 ? `,setpts=PTS*${factor.toFixed(6)},fps=${FPS}` : '';
    const delogo = spec.delogo ? `,${spec.delogo}` : '';
    const fgH = even(Math.round((VW * h) / w));
    const fgY = Math.floor((VH - fgH) / 2);
    const tail =
      (hold > 0 ? `,tpad=stop_mode=clone:stop_duration=${(hold + 0.25).toFixed(3)}` : '') +
      `,trim=end_frame=${N},setpts=PTS-STARTPTS,setsar=1,format=yuv420p[v]`;
    const filter =
      `[0:v]trim=duration=${spec.srcDur},setpts=PTS-STARTPTS${delogo},crop=${w}:${h}:${x}:${y},fps=${FPS}${speed},split=2[bgs][fgs];` +
      `[bgs]scale=${VW}:${VH}:force_original_aspect_ratio=increase,crop=${VW}:${VH},gblur=sigma=26,eq=brightness=-0.28:saturation=0.85[bg];` +
      `[fgs]scale=${VW}:${fgH}:flags=lanczos[fg];` +
      `[bg][fg]overlay=x=0:y=${fgY}:shortest=1${tail}`;
    runFfmpeg([
      '-ss', String(spec.start), '-t', (spec.srcDur + 0.6).toFixed(3), '-i', SRC,
      '-filter_complex', filter, '-map', '[v]', '-frames:v', String(N),
      '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out
    ]);
  }
  return out;
}

function renderInk(name, width, height, duration) {
  const out = path.join(SHOTS, `${name}.mp4`);
  const N = frames(duration);
  if (!fs.existsSync(out)) {
    runFfmpeg([
      '-f', 'lavfi', '-i', `color=c=0x${INK}:s=${width}x${height}:r=${FPS}:d=${(duration + 0.5).toFixed(2)}`,
      '-vf', 'setsar=1', '-frames:v', String(N), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out
    ]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Film assembly
// ---------------------------------------------------------------------------

function progressFilters(width, y, height, duration) {
  const step = 0.5;
  const steps = Math.round(duration / step);
  const list = [`drawbox=x=0:y=${y}:w=${width}:h=${height}:color=0x${TRACK}:t=fill`];
  for (let i = 0; i < steps; i += 1) {
    const x0 = Math.round((width * i) / steps);
    const x1 = Math.round((width * (i + 1)) / steps);
    list.push(
      `drawbox=x=${x0}:y=${y}:w=${x1 - x0}:h=${height}:color=0x${GOLD}:t=fill:enable='gte(t,${(i * step).toFixed(2)})'`
    );
  }
  return list.join(',');
}

function assemble16(film, assFile, outFile) {
  const clipFiles = film.shots.map((s) => renderShot16(s));
  const endDur = +(film.duration - film.end.start).toFixed(3);
  clipFiles.push(renderInk(`ink-16-${frames(endDur)}`, W16, H16, endDur));
  const stages = clipFiles.map((f) => rel(f));
  const inputs = stages.flatMap((f) => ['-i', f]);
  const labels = stages.map((_, i) => `[${i}:v]`).join('');
  const ruleY = 494;
  const filter =
    `${labels}concat=n=${stages.length}:v=1:a=0[cat];` +
    `[cat]pad=1920:1080:0:178:color=0x${INK},` +
    `drawbox=x=0:y=176:w=1920:h=2:color=0x${GOLD}:t=fill,` +
    progressFilters(1920, 1066, 6, film.duration) +
    `,drawbox=x=890:y=${ruleY}:w=140:h=4:color=0x${GOLD}:t=fill:enable='gte(t,${film.end.start})',` +
    `ass=${rel(assFile)},` +
    `fade=t=in:st=0:d=0.3:color=0x${INK},fade=t=out:st=${(film.duration - 0.5).toFixed(2)}:d=0.5:color=0x${INK},format=yuv420p[v]`;
  runFfmpeg([
    ...inputs, '-filter_complex', filter, '-map', '[v]',
    '-r', String(FPS), '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
    '-profile:v', 'high', '-level', '4.1', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile
  ]);
}

function assembleV(film, assFile, outFile) {
  const clipFiles = film.shots.map((s) => renderShotV(s));
  const endDur = +(film.duration - film.end.start).toFixed(3);
  clipFiles.push(renderInk(`ink-v-${frames(endDur)}`, VW, VH, endDur));
  const stages = clipFiles.map((f) => rel(f));
  const inputs = stages.flatMap((f) => ['-i', f]);
  const labels = stages.map((_, i) => `[${i}:v]`).join('');
  const filter =
    `${labels}concat=n=${stages.length}:v=1:a=0[cat];` +
    `[cat]pad=1080:1920:0:500:color=0x${INK},` +
    `drawbox=x=0:y=498:w=1080:h=2:color=0x${TRACK}:t=fill,` +
    `drawbox=x=0:y=1480:w=1080:h=2:color=0x${TRACK}:t=fill,` +
    `drawbox=x=480:y=800:w=120:h=4:color=0x${GOLD}:t=fill:enable='gte(t,${film.end.start})',` +
    progressFilters(1080, 1868, 8, film.duration) +
    `,ass=${rel(assFile)},` +
    `fade=t=in:st=0:d=0.3:color=0x${INK},fade=t=out:st=${(film.duration - 0.5).toFixed(2)}:d=0.5:color=0x${INK},format=yuv420p[v]`;
  runFfmpeg([
    ...inputs, '-filter_complex', filter, '-map', '[v]',
    '-r', String(FPS), '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '19',
    '-profile:v', 'high', '-level', '4.1', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outFile
  ]);
}

function musicFor(duration) {
  const seconds = Math.round(duration);
  const wav = path.join(WORK, `music-${seconds}s.wav`);
  const mp3 = path.join(DIR, `music-${seconds}s.mp3`);
  if (!fs.existsSync(wav) || !fs.existsSync(mp3)) {
    let info;
    if (!fs.existsSync(wav)) {
      info = renderMusic(duration, wav);
      console.log(`score: ${path.basename(wav)}  ${info.bars} bars  peak ${info.peak.toFixed(2)}`);
    }
    runFfmpeg([
      '-i', rel(wav), '-af',
      `volume=1.2dB,alimiter=limit=0.82:attack=5:release=80:level=0:latency=1,afade=t=in:st=0:d=0.2,afade=t=out:st=${(duration - 0.9).toFixed(2)}:d=0.9,aresample=48000`,
      '-c:a', 'libmp3lame', '-b:a', '160k', '-ar', '48000', '-ac', '2',
      '-metadata', 'title=Kertomus 1.3.8 — Original Score',
      '-metadata', 'comment=Original score generated by video/1.3.8/music.mjs (MIT). No samples, no third-party recordings.',
      mp3
    ]);
    console.log(`score: ${path.basename(mp3)}`);
  }
  return wav;
}

function muxMusic(videoFile, musicFile, duration, outFile) {
  const fadeOutStart = Math.max(0, duration - 1.4).toFixed(2);
  runFfmpeg([
    '-i', rel(videoFile), '-i', rel(musicFile),
    '-filter_complex',
    `[1:a]atrim=duration=${duration.toFixed(3)},asetpts=PTS-STARTPTS,volume=1.2dB,` +
    `alimiter=limit=0.82:attack=5:release=80:level=0:latency=1,` +
    `afade=t=in:st=0:d=0.4,afade=t=out:st=${fadeOutStart}:d=1.4,aresample=48000[a]`,
    '-map', '0:v:0', '-map', '[a]', '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2',
    '-t', duration.toFixed(3), '-movflags', '+faststart', outFile
  ]);
}

// ---------------------------------------------------------------------------
// Shared crops and delogo rectangles (full-frame 1920x1080 coordinates)
// ---------------------------------------------------------------------------

const CROP = {
  writing: [424, 352, 1480, 677], // paragraph 2 diff + AI editor panel
  actions: [432, 300, 1476, 675], // chapter rail, paragraph 1, ten actions
  slop: [424, 396, 1480, 677], // Preview tab, slop panel, slop chip
  dump: [432, 90, 1476, 675], // Text Dump header + cards
  map: [440, 300, 1440, 659], // Story Bible Map
  agentThink: [432, 288, 1476, 675],
  agentAnswer: [432, 342, 1476, 675],
  providers: [432, 345, 1476, 675], // Google..Groq + Free & local
  combos: [440, 250, 1476, 675],
  chapters: [432, 62, 1476, 675],
  revision: [430, 90, 1476, 675],
  stats: [430, 90, 1476, 675],
  data: [432, 235, 1476, 675]
};

const DELOGO = {
  actions: 'delogo=x=1370:y=394:w=520:h=60', // hides the local model chip in the AI editor
  answer: 'delogo=x=464:y=336:w=480:h=46,delogo=x=1275:y=990:w=390:h=46' // hides the local model chip above the answer and in the composer
};

const END_EN = {
  kick: 'KERTUMUS 1.3.8  ·  THE NEW STUDIO EDITION',
  line: 'Write a novel with AI. Then take the slop out.',
  info: 'Chat  ·  Agent  ·  Writing  ·  Story Bible  ·  Text Dump',
  gold: 'Free and open source  ·  Windows  ·  macOS  ·  Linux',
  url: 'mahakam-moonlight-studio.github.io/Kertomus',
  small: 'No account  ·  No telemetry  ·  Bring any model'
};

const END_ID = {
  kick: 'KERTUMUS 1.3.8  ·  THE NEW STUDIO EDITION',
  line: 'Tulis novel dengan AI. Lalu hapus slop-nya.',
  info: 'Chat  ·  Agent  ·  Writing  ·  Story Bible  ·  Text Dump',
  gold: 'Gratis dan open source  ·  Windows  ·  macOS  ·  Linux',
  url: 'mahakam-moonlight-studio.github.io/Kertomus',
  small: 'Tanpa akun  ·  Tanpa telemetri  ·  Bawa model apa pun'
};

// ---------------------------------------------------------------------------
// Trailer 30 s (EN + ID share the same cut)
// ---------------------------------------------------------------------------

const TRAILER_SHOTS = [
  { name: 't-hook', start: 201.0, srcDur: 3.4, crop: CROP.writing },
  { name: 't-actions', start: 70.2, srcDur: 3.1, crop: CROP.actions, delogo: DELOGO.actions },
  { name: 't-slop', start: 220.0, srcDur: 3.8, crop: CROP.slop },
  { name: 't-dump', start: 502.5, srcDur: 4.4, crop: CROP.dump },
  { name: 't-map', still: 479.0, outDur: 3.4, crop: CROP.map, zoomFrom: 1.0, zoomTo: 1.05 },
  { name: 't-agent1', start: 539.2, srcDur: 2.4, crop: CROP.agentThink },
  { name: 't-agent2', start: 546.3, srcDur: 2.8, crop: CROP.agentAnswer, delogo: DELOGO.answer },
  { name: 't-providers', still: 420.35, outDur: 3.1, crop: CROP.providers, zoomFrom: 1.0, zoomTo: 1.04 }
];

const TRAILER_CUTS = [0, 3.4, 6.5, 10.3, 14.7, 18.1, 20.5, 23.3, 26.4, 30.0];

const TRAILER_EN_CAPTIONS = [
  {
    step: '01 / 07',
    kick: 'KERTUMUS 1.3.8  ·  THE NEW STUDIO EDITION',
    head: 'Write a novel with AI.',
    sub: 'Then take the slop out.'
  },
  {
    step: '02 / 07',
    kick: 'WRITING  ·  PARAGRAPH AI EDITOR',
    head: 'Ten actions. One paragraph at a time.',
    sub: 'Critique, Humanize, De-slop, Rephrase, Concise, Expand, Shrink, Dramatic, Polish, Continue.'
  },
  {
    step: '03 / 07',
    kick: 'WRITING  ·  PREVIEW',
    head: 'An honest AI Slop score.',
    sub: '60% slop words · 25% contrast · 15% trigrams. Computed on your machine.'
  },
  {
    step: '04 / 07',
    kick: 'TEXT DUMP',
    head: 'AI deleted your paragraph.',
    sub: 'Kertomus gives it back. Preview, copy, or restore the old text.'
  },
  {
    step: '05 / 07',
    kick: 'STORY BIBLE  ·  MAP',
    head: 'Your canon, as a map.',
    sub: 'Worlds, characters, locations, items and lore — linked, searchable, readable by the Agent.'
  },
  {
    step: '06 / 07',
    kick: 'AGENT  ·  WORKING WITH TOOLS',
    head: 'It reads your book.',
    sub: 'Chapters and Story Bible, read with tools before it answers.'
  },
  {
    step: '06 / 07',
    kick: 'AGENT  ·  SHOWS ITS WORK',
    head: 'Thought for 10.4s. Tools used 2.',
    sub: 'Every reply gets a local slop score. De-slop stays one click away.'
  },
  {
    step: '07 / 07',
    kick: 'BRING YOUR OWN MODEL',
    head: 'Any model. Even a local one.',
    sub: 'OpenAI, Anthropic, Google, DeepSeek, Mistral, Groq, OpenRouter, Ollama, LM Studio, or any endpoint.'
  }
];

const TRAILER_ID_CAPTIONS = [
  {
    step: '01 / 07',
    kick: 'KERTUMUS 1.3.8  ·  THE NEW STUDIO EDITION',
    head: 'Tulis novel dengan AI.',
    sub: 'Lalu hapus slop-nya.'
  },
  {
    step: '02 / 07',
    kick: 'WRITING  ·  EDITOR PARAGRAF AI',
    head: 'Sepuluh aksi. Satu paragraf sekaligus.',
    sub: 'Critique, Humanize, De-slop, Rephrase, Concise, Expand, Shrink, Dramatic, Polish, Continue.'
  },
  {
    step: '03 / 07',
    kick: 'WRITING  ·  PREVIEW',
    head: 'Skor AI Slop yang jujur.',
    sub: '60% slop words · 25% contrast · 15% trigrams. Dihitung lokal di komputermu.'
  },
  {
    step: '04 / 07',
    kick: 'TEXT DUMP',
    head: 'AI menghapus paragrafmu.',
    sub: 'Kertomus mengembalikannya. Pratinjau, salin, atau pulihkan teks lama.'
  },
  {
    step: '05 / 07',
    kick: 'STORY BIBLE  ·  MAP',
    head: 'Kanonmu, dalam satu peta.',
    sub: 'World, karakter, lokasi, item, dan lore — tertaut, bisa di-zoom, dan dibaca Agent.'
  },
  {
    step: '06 / 07',
    kick: 'AGENT  ·  BEKERJA DENGAN TOOLS',
    head: 'Agent membaca bukumu.',
    sub: 'Bab dan Story Bible dibaca dengan tools sebelum menjawab.'
  },
  {
    step: '06 / 07',
    kick: 'AGENT  ·  MENUNJUKKAN PROSESNYA',
    head: 'Berpikir 10,4 detik. 2 tools.',
    sub: 'Setiap balasan dapat skor slop lokal. De-slop tinggal satu klik.'
  },
  {
    step: '07 / 07',
    kick: 'BAWA MODEL SENDIRI',
    head: 'Model apa pun. Bahkan yang lokal.',
    sub: 'OpenAI, Anthropic, Google, DeepSeek, Mistral, Groq, OpenRouter, Ollama, LM Studio, atau endpoint apa pun.'
  }
];

function withTimes(texts, cuts) {
  return texts.map((t, i) => ({ ...t, start: cuts[i], end: cuts[i + 1] }));
}

function trailerFilm(captions, end) {
  return {
    duration: 30.0,
    shots: TRAILER_SHOTS,
    captions: withTimes(captions, TRAILER_CUTS),
    end: { start: 26.4, ...end }
  };
}

// ---------------------------------------------------------------------------
// Demo 90 s — 8 chapters, each >= 10 s so YouTube accepts them as chapters
// ---------------------------------------------------------------------------

const DEMO_SHOTS = [
  // 01 Writing & the AI editor — 0:00..0:12
  { name: 'd-hook', start: 201.0, srcDur: 3.4, crop: CROP.writing },
  { name: 'd-actions', start: 70.2, srcDur: 3.2, crop: CROP.actions, delogo: DELOGO.actions },
  { name: 'd-diff', start: 214.2, srcDur: 5.4, crop: CROP.writing },
  // 02 AI Slop score & De-slop — 0:12..0:23
  { name: 'd-slop', start: 268.4, srcDur: 4.4, crop: CROP.slop },
  { name: 'd-actiondiff', start: 260.0, srcDur: 6.6, crop: CROP.writing },
  // 03 Text Dump — 0:23..0:33
  { name: 'd-dump', start: 500.4, srcDur: 6.8, outDur: 10.0, hold: 0.3, crop: CROP.dump },
  // 04 Story Bible Map — 0:33..0:44
  { name: 'd-map', still: 479.0, outDur: 11.0, crop: CROP.map, zoomFrom: 1.0, zoomTo: 1.08 },
  // 05 Model Combos & AI Providers — 0:44..0:55
  { name: 'd-combos', start: 424.5, srcDur: 2.5, outDur: 5.0, hold: 0.2, crop: CROP.combos },
  { name: 'd-providers', still: 420.35, outDur: 6.0, crop: CROP.providers, zoomFrom: 1.0, zoomTo: 1.06 },
  // 06 Chapters, Revision Desk & Statistics — 0:55..1:07
  { name: 'd-chapters', start: 485.2, srcDur: 2.2, outDur: 4.0, hold: 0.2, crop: CROP.chapters },
  { name: 'd-revision', start: 493.8, srcDur: 3.4, outDur: 4.0, hold: 0.0, crop: CROP.revision },
  { name: 'd-stats', start: 510.8, srcDur: 2.0, outDur: 4.0, hold: 0.1, crop: CROP.stats },
  // 07 Agent with tools — 1:07..1:20
  { name: 'd-agent1', start: 538.4, srcDur: 4.6, crop: CROP.agentThink },
  { name: 'd-agent1b', start: 543.0, srcDur: 4.4, crop: CROP.agentThink, delogo: DELOGO.answer },
  { name: 'd-agent2', start: 545.8, srcDur: 4.0, crop: CROP.agentAnswer, delogo: DELOGO.answer },
  // 08 Local-first & free — 1:20..1:30
  { name: 'd-data', still: 450.8, outDur: 4.0, crop: CROP.data, zoomFrom: 1.03, zoomTo: 1.0 }
];

const DEMO_CUTS = [0, 3.4, 6.6, 12.0, 16.4, 23.0, 28.0, 33.0, 38.5, 44.0, 49.0, 55.0, 59.0, 63.4, 67.0, 71.6, 76.0, 80.0, 84.0, 90.0];

const DEMO_TEXTS = [
  {
    step: '01 / 08',
    kick: 'KERTUMUS 1.3.8  ·  THE NEW STUDIO EDITION',
    head: 'Write a novel with AI.',
    sub: 'Then take the slop out.'
  },
  {
    step: '01 / 08',
    kick: 'WRITING  ·  PARAGRAPH AI EDITOR',
    head: 'Ten actions. One paragraph at a time.',
    sub: 'Critique, Humanize, De-slop, Rephrase, Concise, Expand, Shrink, Dramatic, Polish, Continue.'
  },
  {
    step: '01 / 08',
    kick: 'WRITING  ·  WORD DIFF',
    head: 'See exactly what changed.',
    sub: 'A live word diff in the paragraph. The displaced prose stays in Text Dump.'
  },
  {
    step: '02 / 08',
    kick: 'AI SLOP SCORE',
    head: 'An honest score, computed locally.',
    sub: '60% slop words · 25% contrast · 15% trigrams — with the exact hits.'
  },
  {
    step: '02 / 08',
    kick: 'WRITING  ·  ONE MORE PASS',
    head: 'Run an action. Watch the diff.',
    sub: 'Replace paragraph, Insert after, or Copy — after the live word diff.'
  },
  {
    step: '03 / 08',
    kick: 'TEXT DUMP',
    head: 'AI deleted your paragraph. Kertomus gives it back.',
    sub: 'Every AI rewrite and manual save leaves the displaced prose here.'
  },
  {
    step: '03 / 08',
    kick: 'TEXT DUMP  ·  RECOVERY BIN',
    head: 'Preview it. Copy it. Restore it.',
    sub: 'If newer prose is already in that spot, Kertomus asks before it overwrites.'
  },
  {
    step: '04 / 08',
    kick: 'STORY BIBLE  ·  MAP',
    head: 'Your canon, as a map.',
    sub: 'Worlds, characters, locations, items and lore — real records with tags and links.'
  },
  {
    step: '04 / 08',
    kick: 'STORY BIBLE  ·  LIST AND MAP',
    head: 'Link it. Zoom it. Ask the Agent.',
    sub: 'Root, kind hubs and entries on one canvas — and every entry is readable with tools.'
  },
  {
    step: '05 / 08',
    kick: 'MODEL COMBOS',
    head: 'Group models under one name.',
    sub: 'Fallback tries them in order. Round Robin rotates requests across them.'
  },
  {
    step: '05 / 08',
    kick: 'AI PROVIDERS',
    head: 'Bring your own model.',
    sub: 'OpenAI, Anthropic, Google, DeepSeek, Mistral, Groq, OpenRouter, Ollama, LM Studio, or any endpoint.'
  },
  {
    step: '06 / 08',
    kick: 'CHAPTERS',
    head: 'Your manuscript, in order.',
    sub: 'Draft, revising, done, with word counts, reading order and version history.'
  },
  {
    step: '06 / 08',
    kick: 'REVISION DESK',
    head: 'Catch what continuity misses.',
    sub: 'A continuity audit and a guided revision pass, offline.'
  },
  {
    step: '06 / 08',
    kick: 'WRITING STATISTICS',
    head: 'See the habit, not just the word count.',
    sub: 'Daily goal, streaks, a 90-day heatmap and per-project progress.'
  },
  {
    step: '07 / 08',
    kick: 'AGENT  ·  WORKING WITH TOOLS',
    head: 'Ask. It reads your book.',
    sub: 'Chapters and Story Bible, read with tools before it answers.'
  },
  {
    step: '07 / 08',
    kick: 'AGENT  ·  WORKING WITH TOOLS',
    head: 'It shows its work.',
    sub: 'Every chapter and Story Bible read is listed as it happens.'
  },
  {
    step: '07 / 08',
    kick: 'AGENT  ·  SHOWS ITS WORK',
    head: 'Tools used 2. Slop 31/100.',
    sub: 'Thought for 10.4s, and a local slop score on every reply.'
  },
  {
    step: '08 / 08',
    kick: 'LOCAL-FIRST',
    head: 'Your library stays on your disk.',
    sub: 'SQLite database. Keys in the OS credential vault. No account. No telemetry.'
  }
];

function demoFilm() {
  return {
    duration: 90.0,
    shots: DEMO_SHOTS,
    captions: withTimes(DEMO_TEXTS, DEMO_CUTS),
    end: { start: 84.0, ...END_EN }
  };
}

// ---------------------------------------------------------------------------
// Short 30 s — vertical 1080x1920
// ---------------------------------------------------------------------------

const SHORT_CUTS = [0, 3.4, 6.4, 10.2, 14.7, 18.1, 20.5, 23.5, 26.7, 30.0];

const SHORT_SHOTS = [
  { name: 'v-hook', start: 201.0, srcDur: 3.4, crop: [424, 290, 1480, 790] },
  { name: 'v-actions', start: 70.2, srcDur: 3.0, crop: [432, 240, 1476, 840], delogo: DELOGO.actions },
  { name: 'v-slop', start: 268.4, srcDur: 3.8, crop: [424, 396, 920, 677] },
  { name: 'v-dump', start: 502.2, srcDur: 4.5, crop: [432, 150, 1470, 850] },
  { name: 'v-map', still: 479.0, outDur: 3.4, crop: [520, 380, 1200, 650], zoomFrom: 1.0, zoomTo: 1.05 },
  { name: 'v-agent1', start: 539.0, srcDur: 2.4, crop: [432, 288, 1476, 700] },
  { name: 'v-agent2', start: 546.3, srcDur: 3.0, crop: [432, 310, 1470, 605], delogo: DELOGO.answer },
  { name: 'v-providers', still: 420.35, outDur: 3.2, crop: [880, 180, 1020, 900], zoomFrom: 1.0, zoomTo: 1.04 }
];

const SHORT_TEXTS = [
  {
    step: '01 / 09',
    kick: 'KERTUMUS 1.3.8',
    head: 'Write a novel with AI.',
    sub: 'Then take the slop out.'
  },
  {
    step: '02 / 09',
    kick: 'WRITING',
    head: 'Ten paragraph actions.',
    sub: 'Critique, Humanize, De-slop,\nRephrase, and more.'
  },
  {
    step: '03 / 09',
    kick: 'AI SLOP SCORE',
    head: 'An honest slop score.',
    sub: 'Slop words, contrast, trigrams.\nComputed on your machine.'
  },
  {
    step: '04 / 09',
    kick: 'TEXT DUMP',
    head: 'AI deleted your paragraph.',
    sub: 'Kertomus gives it back.'
  },
  {
    step: '05 / 09',
    kick: 'STORY BIBLE MAP',
    head: 'Your canon, as a map.',
    sub: 'Linked, zoomable, readable\nby the Agent.'
  },
  {
    step: '06 / 09',
    kick: 'AGENT  ·  WITH TOOLS',
    head: 'It reads your book.',
    sub: 'Chapters and Story Bible,\nread with tools.'
  },
  {
    step: '07 / 09',
    kick: 'AGENT  ·  SHOWS ITS WORK',
    head: 'It shows its work.',
    sub: 'Tools used 2.\nSlop 31/100 on the reply.'
  },
  {
    step: '08 / 09',
    kick: 'BRING YOUR OWN MODEL',
    head: 'Any model. Even local.',
    sub: 'Ollama, LM Studio, or any\ncompatible endpoint.'
  }
];

const SHORT_END = {
  kick: 'KERTUMUS 1.3.8',
  line: 'Write a novel with AI.\nThen take the slop out.',
  info: 'Chat  ·  Agent  ·  Writing  ·  Story Bible  ·  Text Dump',
  gold: 'Free and open source  ·  Windows  ·  macOS  ·  Linux',
  url: 'mahakam-moonlight-studio.github.io/Kertomus',
  small: 'No account  ·  No telemetry  ·  Bring any model'
};

function shortFilm() {
  return {
    duration: 30.0,
    shots: SHORT_SHOTS,
    captions: withTimes(SHORT_TEXTS, SHORT_CUTS),
    end: { start: 26.7, ...SHORT_END },
    url: SHORT_END.url
  };
}

// ---------------------------------------------------------------------------
// Covers (YouTube thumbnails)
// ---------------------------------------------------------------------------

const COVER_STYLES = [
  style('CTag', 'Segoe UI', 24, C.gold, { bold: true, spacing: 1.8 }),
  style('CTitle', 'Georgia', 86, C.cream, { bold: true }),
  style('CTagline', 'Georgia', 46, C.gold, { bold: true }),
  style('CItem', 'Segoe UI', 30, C.sand),
  style('CGold', 'Segoe UI', 26, C.gold, { bold: true, spacing: 0.5 }),
  style('CSmall', 'Segoe UI', 22, C.muted)
];

function buildCoverAss(file, c) {
  const events = [];
  events.push(dialogue(0, 1, 'CTag', [72, 92], c.kick, { fadeIn: 0 }));
  events.push(dialogue(0, 1, 'CTitle', [72, 146], c.title[0], { fadeIn: 0 }));
  events.push(dialogue(0, 1, 'CTitle', [72, 244], c.title[1], { fadeIn: 0 }));
  events.push(dialogue(0, 1, 'CTagline', [72, 390], c.tagline, { fadeIn: 0 }));
  c.items.forEach((item, i) => {
    events.push(dialogue(0, 1, 'CItem', [72, 500 + i * 46], item, { fadeIn: 0 }));
  });
  events.push(dialogue(0, 1, 'CGold', [72, 678], c.gold, { fadeIn: 0 }));
  events.push(dialogue(0, 1, 'CSmall', [72, 722], c.small, { fadeIn: 0 }));
  fs.writeFileSync(file, assDoc(1920, 1080, COVER_STYLES, events));
}

function renderDemoCover(ass) {
  const top = extractStill(202.0, 'still-202');
  const bottom = extractStill(504.5, 'still-504.5');
  const out = path.join(DIR, 'cover-demo-90s.png');
  const filter =
    `[1:v]crop=1160:560:760:340,scale=1120:540:force_original_aspect_ratio=increase,crop=1120:540[top];` +
    `[2:v]crop=1455:650:465:430,scale=1120:540:force_original_aspect_ratio=increase,crop=1120:540[bot];` +
    `[0:v][top]overlay=x=800:y=0[t0];[t0][bot]overlay=x=800:y=540[t1];` +
    `[t1]drawbox=x=800:y=0:w=4:h=1080:color=0x${GOLD}:t=fill,` +
    `drawbox=x=800:y=538:w=1120:h=4:color=0x${GOLD}:t=fill,` +
    `drawbox=x=72:y=462:w=120:h=4:color=0x${GOLD}:t=fill,` +
    `ass=${rel(ass)},scale=1280:720:flags=lanczos,format=rgb24[out]`;
  runFfmpeg([
    '-f', 'lavfi', '-i', `color=c=0x${INK}:s=1920x1080:r=30:d=1`, '-i', top, '-i', bottom,
    '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', out
  ]);
  return out;
}

function renderCover16({ name, ass, still, crop, ruleY = 462 }) {
  const img = extractStill(still, `still-${still}`);
  const [x, y, w, h] = crop;
  const out = path.join(DIR, `${name}.png`);
  const filter =
    `[1:v]crop=${w}:${h}:${x}:${y},scale=1120:1080:force_original_aspect_ratio=increase,crop=1120:1080[shot];` +
    `[0:v][shot]overlay=x=800:y=0,` +
    `drawbox=x=800:y=0:w=4:h=1080:color=0x${GOLD}:t=fill,` +
    `drawbox=x=72:y=${ruleY}:w=120:h=4:color=0x${GOLD}:t=fill,` +
    `ass=${rel(ass)},scale=1280:720:flags=lanczos,format=rgb24[out]`;
  runFfmpeg([
    '-f', 'lavfi', '-i', `color=c=0x${INK}:s=1920x1080:r=30:d=1`, '-i', img,
    '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', out
  ]);
  return out;
}

const COVER_V_STYLES = [
  style('CTag', 'Segoe UI', 26, C.gold, { bold: true, spacing: 1.8, align: 5, ml: 60, mr: 60 }),
  style('CTitle', 'Georgia', 86, C.cream, { bold: true, align: 5, ml: 50, mr: 50 }),
  style('CTagline', 'Georgia', 64, C.gold, { bold: true, align: 5, ml: 50, mr: 50 }),
  style('CLine', 'Segoe UI', 36, C.sand, { align: 5, ml: 60, mr: 60 }),
  style('CGold', 'Segoe UI', 32, C.gold, { bold: true, spacing: 0.5, align: 5, ml: 60, mr: 60 }),
  style('CUrl', 'Segoe UI', 32, C.cream, { align: 5, ml: 60, mr: 60 }),
  style('CSmall', 'Segoe UI', 28, C.muted, { align: 5, ml: 60, mr: 60 })
];

function buildCoverV() {
  const assFile = path.join(WORK, 'cover-short.ass');
  const events = [
    dialogue(0, 1, 'CTag', [540, 150], 'KERTUMUS 1.3.8  ·  30-SECOND SHORT', { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CTitle', [540, 258], 'Write a novel with AI.', { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CTagline', [540, 366], 'Then take the slop out.', { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CLine', [540, 1400], 'Ten paragraph actions · AI Slop score', { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CLine', [540, 1456], 'Text Dump · Story Bible Map · Agent', { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CGold', [540, 1552], 'Free and open source · Windows · macOS · Linux', { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CUrl', [540, 1622], END_EN.url, { align: 5, fadeIn: 0 }),
    dialogue(0, 1, 'CSmall', [540, 1692], 'No account · No telemetry · Bring any model', { align: 5, fadeIn: 0 })
  ];
  fs.writeFileSync(assFile, assDoc(1080, 1920, COVER_V_STYLES, events));
  const img = extractStill(270.5, 'still-270.5');
  const [x, y, w, h] = [424, 396, 920, 677];
  const out = path.join(DIR, 'cover-short-30s.png');
  const filter =
    `[0:v]drawbox=x=0:y=0:w=1080:h=1920:color=0x${INK}:t=fill[bg];` +
    `[1:v]crop=${w}:${h}:${x}:${y},scale=1000:-2:flags=lanczos,pad=1004:ih+4:2:2:color=0x${GOLD}[shot];` +
    `[bg][shot]overlay=x=38:y=548,` +
    `ass=${rel(assFile)},format=rgb24[out]`;
  runFfmpeg([
    '-f', 'lavfi', '-i', `color=c=0x${INK}:s=1080x1920:r=30:d=1`, '-i', img,
    '-filter_complex', filter, '-map', '[out]', '-frames:v', '1', out
  ]);
  return out;
}

// ---------------------------------------------------------------------------
// Build
// ---------------------------------------------------------------------------

const films = [];
const trailerEn = trailerFilm(TRAILER_EN_CAPTIONS, END_EN);
const trailerId = trailerFilm(TRAILER_ID_CAPTIONS, END_ID);
const demo = demoFilm();
const short = shortFilm();

for (const [key, film, kind, base, endDefault] of [
  ['trailer', trailerEn, '16', 'kertomus-1.3.8-trailer-30s', '26.4'],
  ['trailer-id', trailerId, '16', 'kertomus-1.3.8-trailer-30s-id', '26.4'],
  ['short', short, 'v', 'kertomus-1.3.8-short-30s', '26.7'],
  ['demo', demo, '16', 'kertomus-1.3.8-demo-90s', '84.0']
]) {
  films.push({ key, film, kind, base, endDefault });
}

function reportFilm(base, film, outFile) {
  const info = ffprobe(outFile);
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const dur = Number(info.format.duration).toFixed(3);
  console.log(`${base}.mp4  ${v.width}x${v.height}  ${dur}s  ${(Number(info.format.size) / 1048576).toFixed(1)} MB  audio: ${a ? `${a.codec_name} ${a.channels}ch ${a.sample_rate}Hz` : 'none'}  frames: ${film.shots.length}+end`);
  if (!a) {
    console.error(`Missing audio stream in ${base}.mp4`);
    process.exit(1);
  }
}

function buildFilm(entry) {
  const { key, film, kind, base } = entry;
  const assFile = path.join(WORK, `${key}.ass`);
  if (kind === '16') buildAss16(assFile, film);
  else buildAssV(assFile, film);
  const outFile = path.join(DIR, `${base}.mp4`);
  const silent = path.join(WORK, `${base}.video.mp4`);
  if (kind === '16') assemble16(film, assFile, silent);
  else assembleV(film, assFile, silent);
  muxMusic(silent, musicFor(film.duration), film.duration, outFile);
  reportFilm(base, film, outFile);
}

// Re-encode only the score into the finished masters (video stream copied).
function remuxFilm(entry) {
  const { film, base } = entry;
  const outFile = path.join(DIR, `${base}.mp4`);
  const temp = path.join(WORK, `${base}.remux.mp4`);
  muxMusic(outFile, musicFor(film.duration), film.duration, temp);
  fs.renameSync(temp, outFile);
  reportFilm(base, film, outFile);
}

for (const entry of films) {
  if (ONLY && entry.key !== ONLY) continue;
  if (REMUX) remuxFilm(entry);
  else buildFilm(entry);
}

if (!ONLY || ONLY === 'trailer' || ONLY === 'short' || ONLY === 'trailer-id' || ONLY === 'demo') {
  // Covers are cheap; rebuild them with every full run or when a film was requested.
  const coverTrailerAss = path.join(WORK, 'cover-trailer.ass');
  buildCoverAss(coverTrailerAss, {
    kick: 'KERTUMUS 1.3.8  ·  30-SECOND TRAILER',
    title: ['Write a novel', 'with AI.'],
    tagline: 'Then take the slop out.',
    items: ['Ten paragraph actions.', 'Local AI Slop score & De-slop.', 'Text Dump · Story Bible Map · Agent'],
    gold: 'Free and open source',
    small: 'Windows  ·  macOS  ·  Linux'
  });
  const coverIdAss = path.join(WORK, 'cover-trailer-id.ass');
  buildCoverAss(coverIdAss, {
    kick: 'KERTUMUS 1.3.8  ·  TRAILER 30 DETIK',
    title: ['Tulis novel', 'dengan AI.'],
    tagline: 'Lalu hapus slop-nya.',
    items: ['Sepuluh aksi paragraf.', 'Skor AI Slop lokal & De-slop.', 'Text Dump · Story Bible Map · Agent'],
    gold: 'Gratis dan open source',
    small: 'Windows  ·  macOS  ·  Linux'
  });
  const coverDemoAss = path.join(WORK, 'cover-demo.ass');
  buildCoverAss(coverDemoAss, {
    kick: 'KERTUMUS 1.3.8  ·  90-SECOND DEMO',
    title: ['One story.', 'Every desk.'],
    tagline: 'The 90-second tour.',
    items: ['Writing · AI Slop score · De-slop', 'Text Dump · Story Bible Map · Combos', 'Chapters · Revision Desk · Stats · Agent'],
    gold: 'Free and open source',
    small: 'Windows  ·  macOS  ·  Linux'
  });
  const c1 = renderCover16({
    name: 'cover-trailer-30s',
    ass: coverTrailerAss,
    still: 202.0,
    crop: [800, 130, 1120, 950]
  });
  const c2 = renderCover16({
    name: 'cover-trailer-30s-id',
    ass: coverIdAss,
    still: 202.0,
    crop: [800, 130, 1120, 950]
  });
  const c3 = renderDemoCover(coverDemoAss);
  const c4 = buildCoverV();
  for (const c of [c1, c2, c3, c4]) console.log(`cover: ${path.basename(c)}`);
}

// Web copies for the README and GitHub Pages (docs/). Full runs only, because
// they are derived from all four finished masters and the four covers.
function exportWeb() {
  const DOCS = path.join(ROOT, 'docs');
  const filmsWeb = [
    ['kertomus-1.3.8-trailer-30s.mp4', 'kertomus-1.3.8-trailer-720.mp4', 'scale=1280:720:flags=lanczos', 23],
    ['kertomus-1.3.8-trailer-30s-id.mp4', 'kertomus-1.3.8-trailer-id-720.mp4', 'scale=1280:720:flags=lanczos', 23],
    ['kertomus-1.3.8-demo-90s.mp4', 'kertomus-1.3.8-demo-720.mp4', 'scale=1280:720:flags=lanczos', 24],
    ['kertomus-1.3.8-short-30s.mp4', 'kertomus-1.3.8-short-540.mp4', 'scale=540:960:flags=lanczos', 24]
  ];
  for (const [src, dst, vf, crf] of filmsWeb) {
    const out = path.join(DOCS, dst);
    runFfmpeg([
      '-i', rel(path.join(DIR, src)), '-vf', vf, '-c:v', 'libx264', '-preset', 'slow', '-crf', String(crf),
      '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2',
      '-movflags', '+faststart', out
    ]);
    console.log(`web: docs/${dst}  ${(fs.statSync(out).size / 1048576).toFixed(1)} MB`);
  }
  const posters = [
    ['cover-trailer-30s.png', 'kertomus-1.3.8-trailer-poster.jpg', 1280, 720],
    ['cover-trailer-30s-id.png', 'kertomus-1.3.8-trailer-id-poster.jpg', 1280, 720],
    ['cover-demo-90s.png', 'kertomus-1.3.8-demo-poster.jpg', 1280, 720],
    ['cover-short-30s.png', 'kertomus-1.3.8-short-poster.jpg', 540, 960]
  ];
  for (const [src, dst, w, h] of posters) {
    const out = path.join(DOCS, dst);
    runFfmpeg(['-i', rel(path.join(DIR, src)), '-vf', `scale=${w}:${h}:flags=lanczos`, '-frames:v', '1', '-q:v', '3', out]);
    console.log(`poster: docs/${dst}  ${Math.round(fs.statSync(out).size / 1024)} KB`);
  }
}

if (!ONLY) exportWeb();

if (!KEEP_WORK) fs.rmSync(WORK, { recursive: true, force: true });
console.log('done');
