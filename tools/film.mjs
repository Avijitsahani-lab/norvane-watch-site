// Drives the renderer in headless Chrome and writes WebP files. Runs its own private server with
// live reload off, so the site can be edited while a render is going.
//   node tools/film.mjs test   [t,t,...] [wide|tall]   quick low-cost previews into .preview/
//   node tools/film.mjs stills [test] [name,name]      the photographs into public/stills/
//   node tools/film.mjs wide | tall [k/n]              the film into .render/<name>/ (resumes if stopped;
//                                                      k/n renders every nth frame, to share work between runs)
//   node tools/film.mjs pace                      decides when each picture is taken, into tools/pace.json: many where the
//                                                      watch moves a lot, few where it hardly does. Run it after changing shots.js
//                                                      (pace tall keep: pictures already made for the same moment are kept)
//   node tools/film.mjs env [256]                      the studio reflections into src/studio.bin
//   node tools/film.mjs publish                        moves finished sets into public/film/
import puppeteer from 'puppeteer-core';
import { createServer } from 'vite';
import { mkdir, writeFile, readFile, readdir, rm, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
process.chdir(root);
const [mode = 'test', arg, arg2] = process.argv.slice(2);
// step: how far (in pixels) things may move from one picture to the next
const SETS = { wide: { w: 1920, h: 1080, step: 20, n: 32, q: 0.76 }, mid: { w: 1200, h: 1500, step: 18, n: 32, q: 0.72 }, tall: { w: 1080, h: 1920, step: 18, n: 32, q: 0.7 } };
const PACE = existsSync('tools/pace.json') ? JSON.parse(await readFile('tools/pace.json', 'utf8')) : {};

if (mode === 'publish') {
  for (const [set, { w, h }] of Object.entries(SETS)) {
    const at = PACE[set], count = at.length;
    const from = `.render/${set}`, files = existsSync(from) ? (await readdir(from)).filter((f) => f.endsWith('.webp')) : [];
    if (files.length !== count) { console.log(`${set}: ${files.length}/${count} frames, not published`); continue; }
    let bytes = 0; for (const f of files) bytes += (await stat(`${from}/${f}`)).size;
    await rm(`public/film/${set}`, { recursive: true, force: true });
    await rename(from, `public/film/${set}`);
    await writeFile(`public/film/${set}.json`, JSON.stringify({ count, w, h, at }));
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
  const save = async (file, b64) => { const b = Buffer.from(b64, 'base64'); if (b.length < 6000 && file.endsWith('.webp')) throw new Error(file + ' came out blank: the graphics chip gave up. Run the same command again to go on from here.'); await writeFile(file, b); return b.length; };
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
  } else if (mode === 'pace') {
    for (const set of (arg || 'tall,mid,wide').split(',')) {
      const n = 480, { w, h } = SETS[set], d = await page.evaluate((...a) => window.paceOf(...a), n, w, h), sum = (k) => d.reduce((a, q) => a + q[k], 0);
      // pictures per step: never fewer than 160 for the whole film, and more wherever something would move too far
      const need = d.map((q) => Math.max(160 / n, q[1] / SETS[set].step)), even = need.map((_, i) => { const s = need.slice(Math.max(0, i - 6), i + 7); return s.reduce((a, q) => a + q, 0) / s.length; });
      const total = even.reduce((a, q) => a + q, 0), count = Math.round(total) + 1, at = [0]; let done = 0;
      even.forEach((q, i) => { while (at.length < count - 1 && done + q >= (at.length * total) / (count - 1)) at.push(+((i + ((at.length * total) / (count - 1) - done) / q) / n).toFixed(5)); done += q; }); at.push(1);
      // the strap is only a small part of the watch but flies far: extra pictures between the others while it does
      for (let i = at.length - 1; i > 0; i--) {
        const a = at[i - 1], b = at[i], far = d.slice(Math.floor(a * n), Math.ceil(b * n)).reduce((s, q) => s + q[2], 0) * ((b - a) * n) / (Math.ceil(b * n) - Math.floor(a * n)), more = Math.min(3, Math.ceil(far / (SETS[set].step * 1.3)) - 1);
        if (more > 0) at.splice(i, 0, ...Array.from({ length: more }, (_, k) => +(a + ((b - a) * (k + 1)) / (more + 1)).toFixed(5)));
      }
      // pictures already made for a time that is still wanted are kept, under their new number
      const before = PACE[set] || [], from = [`.render/${set}`, `public/film/${set}`].find((q) => existsSync(q)), num = (i) => `${String(i).padStart(4, '0')}.webp`;
      if (arg2 === 'keep' && from) {
        await mkdir('.render', { recursive: true }); await rename(from, `.render/${set}-old`); await mkdir(`.render/${set}`);
        let kept = 0; for (const [i, t] of at.entries()) { const k = before.indexOf(t); if (k >= 0 && existsSync(`.render/${set}-old/${num(k)}`)) { await rename(`.render/${set}-old/${num(k)}`, `.render/${set}/${num(i)}`); kept++; } }
        const left = (await readdir(`.render/${set}-old`)).length; if (!left) await rm(`.render/${set}-old`, { recursive: true });
        console.log(set, 'kept', kept, 'of', before.length, 'left over', left, '- to make', at.length - kept);
      }
      PACE[set] = at; await writeFile('tools/pace.json', JSON.stringify(PACE));
      console.log(set, at.length, 'pictures; pixels travelled: typical', Math.round(sum(0)), 'near the top', Math.round(sum(1)), secs());
      console.log(Array.from({ length: 40 }, (_, i) => `${(i / 40).toFixed(3)}:${Math.round(d.slice(i * 12, i * 12 + 12).reduce((a, q) => a + q[0], 0))}/${Math.round(d.slice(i * 12, i * 12 + 12).reduce((a, q) => a + q[1], 0))}`).join('  '));
    }
  } else if (mode === 'env') {
    for (const size of (arg || '256').split(',')) {
      const e = await page.evaluate((s) => window.bakeStudio(s), +size);
      console.log('studio', size, 'levels', e.levels, 'graphics error', e.error, 'every level lit:', e.lit, Math.round(await save('src/studio.bin', e.b64) / 1024) + 'KB', secs());
      console.log('  difference from the calculated one', JSON.stringify(await page.evaluate((u) => window.compareStudio(u, ['midnight', 'silver', 'back']), `/src/studio.bin?${size}`)), secs());
    }
  } else {
    const { w, h, n, q } = SETS[mode], at = PACE[mode], count = at.length, dir = `.render/${mode}`, [k, of] = (arg || '0/1').split('/').map(Number);
    await mkdir(dir, { recursive: true });
    let made = 0;
    for (let i = k; i < count; i += of) {
      const file = `${dir}/${String(i).padStart(4, '0')}.webp`;
      if (existsSync(file)) continue;
      await save(file, await page.evaluate((...a) => window.renderFilm(...a), at[i], w, h, n, q));
      if (++made % 25 === 0) console.log(`${mode} ${made} made, at frame ${i + 1}/${count}`, secs());
    }
    console.log('DONE', mode, arg || '', made, 'frames', secs());
  }
} finally {
  await browser.close(); await server.close();
  await rm(`node_modules/.vite-render-${process.pid}`, { recursive: true, force: true }).catch(() => {});
}
