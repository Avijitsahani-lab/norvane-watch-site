// Drives the renderer in headless Chrome and writes WebP files. Runs its own private server with
// live reload off, so the site can be edited while a render is going.
//   node tools/film.mjs test   [t,t,...] [wide|tall]   quick low-cost previews into .preview/
//   node tools/film.mjs stills [test] [name,name]      the photographs into public/stills/
//   node tools/film.mjs wide | tall [k/n]              the film into .render/<name>/ (resumes if stopped;
//                                                      k/n renders every nth frame, to share work between runs)
//   node tools/film.mjs env [256]                      the studio reflections into src/studio.bin
//   node tools/film.mjs publish                        moves finished sets into public/film/
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { mkdir, writeFile, readdir, rm, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const [mode = 'test', arg, arg2] = process.argv.slice(2);
const SETS = { wide: { w: 1920, h: 1080, count: 300, n: 32, q: 0.78 }, mid: { w: 1200, h: 1500, count: 240, n: 32, q: 0.76 }, tall: { w: 1080, h: 1920, count: 240, n: 32, q: 0.74 } };

if (mode === 'publish') {
  for (const [set, { w, h, count }] of Object.entries(SETS)) {
    const from = `.render/${set}`, files = existsSync(from) ? (await readdir(from)).filter((f) => f.endsWith('.webp')) : [];
    if (files.length !== count) { console.log(`${set}: ${files.length}/${count} frames, not published`); continue; }
    let bytes = 0; for (const f of files) bytes += (await stat(`${from}/${f}`)).size;
    await rm(`public/film/${set}`, { recursive: true, force: true });
    await rename(from, `public/film/${set}`);
    await writeFile(`public/film/${set}.json`, JSON.stringify({ count, w, h }));
    console.log(`${set}: published ${count} frames, ${(bytes / 1048576).toFixed(1)} MB`);
  }
  process.exit(0);
}

const CHROME = process.env.CHROME_PATH || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(existsSync);
const server = await createServer({
  root, configFile: false, logLevel: 'error', cacheDir: `node_modules/.vite-render-${process.pid}`,
  server: { port: 4300 + (process.pid % 500), hmr: false, watch: null },
  optimizeDeps: { entries: ['tools/render.html'] },
});
await server.listen();
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 600000,
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && console.log(m.type(), m.text().slice(0, 400)));
  await page.goto(`${server.resolvedUrls.local[0]}tools/render.html`);
  await page.waitForFunction('window.ready', { timeout: 60000 });
  const save = async (file, b64) => { const b = Buffer.from(b64, 'base64'); await writeFile(file, b); return b.length; };
  const t0 = Date.now(), secs = () => ((Date.now() - t0) / 1000).toFixed(1) + 's';

  if (mode === 'test') {
    await mkdir('.preview', { recursive: true });
    const set = SETS[arg2] ? arg2 : 'wide', k = 2;
    for (const t of (arg || '0,0.13,0.27,0.39,0.52,0.62,0.72,0.82,1').split(',')) {
      const b = await page.evaluate((t, w, h) => window.renderFilm(t, w, h, 8, 0.85), +t, SETS[set].w / k, SETS[set].h / k);
      await save(`.preview/${set}-${t}.webp`, b);
    }
    console.log('test frames', secs());
  } else if (mode === 'stills') {
    const test = arg === 'test', dir = test ? '.preview' : 'public/stills', only = (test ? arg2 : arg)?.split(',');
    await mkdir(dir, { recursive: true });
    for (const name of await page.evaluate('window.stillNames')) {
      if (only && !only.includes(name)) continue;
      const b = await page.evaluate((s, n) => window.renderStill(s, n, 0.84), name, test ? 5 : 48);
      console.log(name, Math.round(await save(`${dir}/${name}.webp`, b) / 1024) + 'KB', secs());
    }
    if (!only || only.includes('stack')) console.log('POINTS', JSON.stringify(await page.evaluate(() => window.layerPoints('stack'))));
  } else if (mode === 'frame') {
    // the watch's place in the picture at the times that matter: as filmed, or (plain) before FRAME is applied
    for (const [set, { w, h }] of Object.entries(SETS)) for (const t of (arg2 || '0,0.13,0.3,0.4,0.93,1').split(',')) console.log(set, t, JSON.stringify(await page.evaluate((...a) => window.boxOf(...a), +t, w / 4, h / 4, arg === 'plain')));
    console.log('parts', (await page.evaluate('window.partNames')).join(' '), secs());
  } else if (mode === 'env') {
    for (const size of (arg || '256').split(',')) {
      const e = await page.evaluate((s) => window.bakeStudio(s), +size);
      console.log('studio', size, 'levels', e.levels, 'graphics error', e.error, 'every level lit:', e.lit, Math.round(await save('src/studio.bin', e.b64) / 1024) + 'KB', secs());
      console.log('  difference from the calculated one', JSON.stringify(await page.evaluate((u) => window.compareStudio(u, ['midnight', 'silver', 'back']), `/src/studio.bin?${size}`)), secs());
    }
  } else {
    const { w, h, count, n, q } = SETS[mode], dir = `.render/${mode}`, [k, of] = (arg || '0/1').split('/').map(Number);
    await mkdir(dir, { recursive: true });
    let made = 0;
    for (let i = k; i < count; i += of) {
      const file = `${dir}/${String(i).padStart(4, '0')}.webp`;
      if (existsSync(file)) continue;
      await save(file, await page.evaluate((...a) => window.renderFilm(...a), i / (count - 1), w, h, n, q));
      if (++made % 25 === 0) console.log(`${mode} ${made} made, at frame ${i + 1}/${count}`, secs());
    }
    console.log('DONE', mode, arg || '', made, 'frames', secs());
  }
} finally {
  await browser.close(); await server.close();
  await rm(`node_modules/.vite-render-${process.pid}`, { recursive: true, force: true }).catch(() => {});
}
