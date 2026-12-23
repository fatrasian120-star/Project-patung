// node render.js plan                       -> waktu tiap adegan + jumlah frame
// node render.js stills 1.0,5.5 keluaran/   -> gambar contoh
// node render.js frames 0 100 keluaran/     -> frame 0..99
const fs = require('fs'), path = require('path'), http = require('http'), cp = require('child_process');
const FPS = 24, WEB = path.join(__dirname, 'web');
const SC = JSON.parse(fs.readFileSync(path.join(__dirname, 'adegan.json')));
function audioFile() { return ['narasi.mp3', 'narasi.wav', 'narasi.m4a', 'narasi.ogg'].map(f => path.join(__dirname, f)).find(fs.existsSync); }
function timeline() {
  const total = SC.reduce((s, x) => s + x.words, 0), au = audioFile();
  let dur = total / 2.5, sil = [];
  if (au) {
    dur = parseFloat(cp.execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', au]).toString());
    const log = cp.spawnSync('ffmpeg', ['-i', au, '-af', 'silencedetect=noise=-35dB:d=0.18', '-f', 'null', '-']).stderr.toString();
    const s = [...log.matchAll(/silence_start: ([\d.]+)/g)].map(m => +m[1]), e = [...log.matchAll(/silence_end: ([\d.]+)/g)].map(m => +m[1]);
    sil = s.map((v, i) => [(v + (e[i] ?? v)) / 2, (e[i] ?? v) - v]);
  }
  const end = au ? dur + 0.6 : dur, cuts = [0]; let acc = 0;
  for (let i = 0; i < SC.length - 1; i++) {   // batas adegan: perkiraan dari jumlah kata, lalu ditempel ke jeda suara terdekat
    acc += SC[i].words; let t = dur * acc / total;
    const near = sil.filter(([m]) => Math.abs(m - t) < 1.4 && m > cuts[i] + 1.2).sort((x, y) => (Math.abs(x[0] - t) - x[1]) - (Math.abs(y[0] - t) - y[1]))[0];
    if (near) t = near[0];
    cuts.push(Math.round(Math.max(t, cuts[i] + 1) * FPS) / FPS);
  }
  cuts.push(Math.ceil(end * FPS) / FPS);
  return {times: SC.map((_, i) => [cuts[i], cuts[i + 1]]), frames: Math.round(cuts[SC.length] * FPS), audio: au || null};
}
async function main() {
  const [mode, ...rest] = process.argv.slice(2), tl = timeline();
  if (mode === 'plan') { console.log(JSON.stringify(tl)); return; }
  if (mode === 'sfx') { require('./sfx.js')(tl, rest[0]); return; }
  const {chromium} = require('playwright');
  const MIME = {'.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary'};
  const srv = http.createServer((q, r) => {
    const f = path.join(WEB, path.normalize(decodeURIComponent(q.url.split('?')[0])));
    if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, {'content-type': MIME[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(r);
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const br = await chromium.launch({executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']});
  const pg = await br.newPage({viewport: {width: 1080, height: 1920}});
  pg.on('pageerror', e => console.error('PAGE', e.message)); pg.on('console', m => { if (m.type() === 'error') console.error('CONSOLE', m.text()); });
  await pg.goto(`http://127.0.0.1:${srv.address().port}/index.html`);
  await pg.waitForFunction(() => window.ready, null, {timeout: 120000});
  await pg.evaluate(t => window.boot(t), tl.times);
  const shot = async (t, file) => { const u = await pg.evaluate(x => window.renderAt(x), t); fs.writeFileSync(file, Buffer.from(u.split(',')[1], 'base64')); };
  const out = rest[rest.length - 1]; fs.mkdirSync(out, {recursive: true});
  if (mode === 'stills') for (const [i, t] of rest[0].split(',').entries()) { await shot(+t, path.join(out, `still_${String(i + 1).padStart(2, '0')}.jpg`)); console.log('still', t); }
  else for (let f = +rest[0]; f < Math.min(+rest[1], tl.frames); f++) { await shot(f / FPS, path.join(out, `f_${String(f).padStart(5, '0')}.jpg`)); if (f % 20 === 0) console.log('frame', f, new Date().toISOString().slice(11, 19)); }
  await br.close(); srv.close();
}
main().catch(e => { console.error(e); process.exit(1); });
