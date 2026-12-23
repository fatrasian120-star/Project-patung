// Menyusun jalur SFX mengikuti waktu adegan:  node render.js sfx sfx.wav
const path = require('path'), cp = require('child_process'), fs = require('fs');
module.exports = (tl, out) => {
  const SC = JSON.parse(fs.readFileSync(path.join(__dirname, 'adegan.json'))), ev = [];
  SC.forEach((s, i) => {
    const [a, b] = tl.times[i], d = b - a;
    const at = (k, name, db, extra = {}) => ev.push({t: a + k * d, name, db, ...extra});
    const amb = (name, db) => ev.push({t: a, name, db, dur: d, loop: true});
    const dig = (phase, k0, k1) => { for (let t = (((0.55 - phase) % 1) + 1) % 1 / 1.5; t < k1 * d; t += 1 / 1.5) if (t >= k0 * d) { ev.push({t: a + t, name: 'thud', db: -13}); ev.push({t: a + t + .1, name: 'dirt', db: -17}); } };
    if (i) ev.push({t: a - .06, name: 'cloth', db: -17});           // perpindahan adegan
    switch (s.id) {
      case 'gali': amb('amb_siang', -17); dig(0, 0, .55); dig(.45, 0, .55); at(.55, 'hit', -7); at(.57, 'pop', -10); break;
      case 'patung': amb('amb_siang', -17); at(0, 'boom', -8); at(.06, 'shimmer', -12); at(.45, 'pop', -14); break;
      case 'tenda': amb('amb_siang', -19); at(.04, 'cloth', -10); at(.28, 'coinspin', -11); at(.62, 'coindrop', -10); at(.78, 'register', -11); break;
      case 'antre': amb('amb_siang', -19); at(.03, 'clap', -18, {dur: d * .9}); for (const k of [.22, .45, .68, .86]) at(k, 'coindrop', -12); break;
      case 'rahasia': amb('amb_malam', -15); at(.02, 'woodslide', -12); at(.12, 'wood', -14); at(.22, 'woodslide', -13); dig(0, .4, .9); dig(.5, .4, .9); at(.93, 'ding', -18); break;
      case 'barnum': amb('amb_siang', -20); at(.15, 'coins', -11); at(.65, 'hit', -9); at(.7, 'pop', -10); break;
      case 'tiruan': at(.03, 'cloth', -9); at(.45, 'boom', -10); at(.46, 'popper', -11); at(.5, 'clap', -15, {dur: d * .48}); break;
      case 'penonton': at(.02, 'clapbig', -11, {dur: d * .96}); break;
      case 'sidang': at(.03, 'wood', -12); for (const k of [.55, .86]) { at(k, 'gavel', -5); at(k, 'wood', -8); } at(.89, 'clap', -18, {dur: d * .1}); break;
      case 'penutup': at(.1, 'coindrop', -11); at(.55, 'coins', -9); at(.7, 'clap', -17, {dur: d * .3}); at(.93, 'ding', -12); break;
    }
  });
  const total = tl.frames / 24, args = ['-v', 'error', '-y', '-f', 'lavfi', '-t', String(total), '-i', 'anullsrc=r=48000:cl=stereo'], chains = [], labels = ['[0:a]'];
  ev.forEach((e, i) => {
    if (e.loop) args.push('-stream_loop', '-1');
    args.push('-i', path.join(__dirname, 'sfx', e.name + '.ogg'));
    const f = ['aformat=sample_rates=48000:channel_layouts=stereo'];
    if (e.dur) f.push(`atrim=0:${e.dur.toFixed(3)}`, 'afade=t=in:d=0.12', `afade=t=out:st=${Math.max(0, e.dur - .35).toFixed(3)}:d=0.35`);
    f.push(`volume=${e.db}dB`, `adelay=${Math.round(Math.max(0, e.t) * 1000)}:all=1`);
    chains.push(`[${i + 1}:a]${f.join(',')}[s${i}]`); labels.push(`[s${i}]`);
  });
  chains.push(`${labels.join('')}amix=inputs=${labels.length}:duration=first:normalize=0,alimiter=limit=0.89:level=false[o]`);
  cp.execFileSync('ffmpeg', [...args, '-filter_complex', chains.join(';'), '-map', '[o]', '-c:a', 'pcm_s16le', out], {stdio: 'inherit'});
  console.log('sfx:', ev.length, 'suara,', total.toFixed(1), 'detik ->', out);
};
