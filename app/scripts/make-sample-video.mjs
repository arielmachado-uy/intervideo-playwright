// Generates app/public/assets/sample.webm (~20 s, VP8 + Opus) without ffmpeg.
//
// How: Playwright opens headless Chromium, draws a test pattern + running clock
// on a <canvas>, adds a 440 Hz tone with WebAudio and records both with
// MediaRecorder. MediaRecorder WebM files have no duration/cues (duration is
// Infinity and seeking is unreliable), so we remux with Mediabunny to get a
// proper, seekable file.
//
// Usage: npm run make:video
import { chromium } from '@playwright/test';
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Input, Output, Conversion, BufferSource, BufferTarget, WebMOutputFormat, ALL_FORMATS,
} from 'mediabunny';

const DURATION_MS = 20_000;
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/assets/sample.webm');

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage();
console.log(`Recording ${DURATION_MS / 1000}s of video in real time...`);

const base64 = await page.evaluate(async (durationMs) => {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];

  const audioCtx = new AudioContext();
  const osc = audioCtx.createOscillator();
  osc.frequency.value = 440;
  const gain = audioCtx.createGain();
  gain.gain.value = 0.1;
  const dest = audioCtx.createMediaStreamDestination();
  osc.connect(gain).connect(dest);
  osc.start();

  const stream = new MediaStream([
    ...canvas.captureStream(30).getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);
  const mimeType = 'video/webm;codecs=vp8,opus';
  const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 600_000 });
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);

  const start = performance.now();
  const draw = () => {
    const t = (performance.now() - start) / 1000;
    const w = canvas.width / bars.length;
    bars.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * w, 0, w, canvas.height); });
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(170, 120, 300, 120);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 64px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`${t.toFixed(1)}s`, 320, 200);
    ctx.font = '20px sans-serif';
    ctx.fillText('INTERVIDEO DEMO', 320, 228);
  };
  draw();
  const timer = setInterval(draw, 1000 / 30);

  recorder.start(1000);
  await new Promise((r) => setTimeout(r, durationMs));
  await new Promise((r) => { recorder.onstop = r; recorder.stop(); });
  clearInterval(timer);

  const buf = await new Blob(chunks, { type: mimeType }).arrayBuffer();
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}, DURATION_MS);
await browser.close();

const raw = Buffer.from(base64, 'base64');
console.log(`Raw recording: ${(raw.length / 1024).toFixed(0)} KB. Remuxing to add duration and cues...`);

const input = new Input({ source: new BufferSource(raw), formats: ALL_FORMATS });
const output = new Output({ format: new WebMOutputFormat(), target: new BufferTarget() });
const conversion = await Conversion.init({ input, output });
if (!conversion.isValid) {
  throw new Error(`Remux not possible: ${JSON.stringify(conversion.discardedTracks)}`);
}
await conversion.execute();

await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, Buffer.from(output.target.buffer));

const check = new Input({ source: new BufferSource(output.target.buffer), formats: ALL_FORMATS });
console.log(`Wrote ${OUT} (${(output.target.buffer.byteLength / 1024).toFixed(0)} KB, ${(await check.computeDuration()).toFixed(2)}s)`);
