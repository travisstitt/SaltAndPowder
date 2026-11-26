// The 3D sea (stage 1): it turns on, lines up with the 2D game, tilts, takes clicks through the tilted view, and falls back to 2D without WebGL.
// Run: node tests/view3d.js [--update]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html') + '#test', BASE = path.join(__dirname, 'baseline'), UPDATE = process.argv.includes('--update');
const results = [], check = (name, ok, detail) => results.push({ name, ok: !!ok, detail: detail === undefined ? '' : JSON.stringify(detail) });
const scene = () => { const g = __sp; g.freeze(false); g.seed(11); g.setDiff('normal'); g.setStart('Kingston'); g.newGame(); g.state = 'play'; g.setCalm(true); g.setPaused(false); g.setChart(false); g.closeMenu(); document.getElementById('title').hidden = true;
  const w = g.weather; w.kind = 'clear'; w.k = 0; w.left = 1e7; w.next = null; g.clock = 60; g.wind.dir = g.wind.tDir = 1; g.wind.timer = 1e6; g.ships.forEach(s => { if (s.owner !== 'player') s.gone = true; }); g.update(.001);
  g.p.x = g.X(-75); g.p.y = g.Y(15); g.p.h = 0; g.p.speed = 0; g.addFleet({ cls: 'brig', hf: .7, sails: 80, crew: 60, name: 'Sea Hind', cap: { name: 'Anne Morrow', gun: 4, sea: 3 } }, g.p.x - 150, g.p.y - 120, 0); g.setZoom(1); g.update(.02); g.freeze(true); g.setTime(10); };
(async () => {
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1280, height: 760 } }), errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL); await page.waitForFunction(() => window.__sp); await page.evaluate(() => document.fonts.ready); const ev = (f, a) => page.evaluate(f, a);
  let r = await ev(() => ({ three: !!window.THREE, off: !__sp.gfx3, hidden: document.getElementById('sea3d').hidden, btn: getComputedStyle(document.getElementById('tiltBtn')).display }));
  check('2D is the default: the 3D sea is off and its tilt button is hidden', r.three && r.off && r.hidden && r.btn === 'none', r);
  await ev(scene); await page.keyboard.press('KeyZ'); await page.waitForTimeout(200); r = await ev(() => ({ tilt: __sp.tiltGoal, toast: document.getElementById('toast').textContent }));
  check('2D: Z explains that the tilted view needs the 3D sea', r.tilt === 0 && /3D sea/.test(r.toast), r);
  r = await ev(() => { const g = __sp; g.setGfx(true, true); g.setTilt(0); return { on: g.gfx3, shown: !document.getElementById('sea3d').hidden, btn: getComputedStyle(document.getElementById('tiltBtn')).display !== 'none' }; }); await page.waitForTimeout(1200);
  check('3D: the sea turns on and the tilt button appears on the binnacle', r.on && r.shown && r.btn, r);
  r = await ev(() => { const g = __sp, s = g.squad()[0], a = g.w2s(s.x, s.y), b = g.s2w(a[0], a[1]), R = g.g3rect, c = [g.s2w(0, 0), g.s2w(innerWidth, innerHeight)]; return { a, flat: [(s.x - g.p.x - 30)*g.scale + innerWidth/2, (s.y - g.p.y)*g.scale + innerHeight/2], back: [b[0] - s.x, b[1] - s.y],
    covers: c.every(v => v[0] >= R.x && v[0] <= R.x + R.s && v[1] >= R.y && v[1] <= R.y + R.s) }; });
  check('3D from above: a place on the sea falls on the same pixel as in the 2D game', Math.abs(r.a[0] - r.flat[0]) < .6 && Math.abs(r.a[1] - r.flat[1]) < .6 && Math.abs(r.back[0]) < .01 && r.covers, r);
  const shoot = async name => { const shot = (await page.screenshot({ type: 'jpeg', quality: 80 })).toString('base64'), file = path.join(BASE, name + '.jpg'); if (UPDATE || !fs.existsSync(file)){ fs.writeFileSync(file, Buffer.from(shot, 'base64')); check('picture ' + name + ': baseline written', true); return; }
    const d = await page.evaluate(async ([a, b]) => { const load = s => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = 'data:image/jpeg;base64,' + s; }); const [ia, ib] = await Promise.all([load(a), load(b)]); if (ia.width !== ib.width || ia.height !== ib.height) return { size: true };
      const c = document.createElement('canvas'); c.width = ia.width; c.height = ia.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(ia, 0, 0); const da = x.getImageData(0, 0, c.width, c.height).data; x.drawImage(ib, 0, 0); const db = x.getImageData(0, 0, c.width, c.height).data;
      let bad = 0; for (let i = 0; i < da.length; i += 4) if (Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i+1] - db[i+1]), Math.abs(da[i+2] - db[i+2])) > 48) bad++; return { pct: +(bad/(da.length/4)*100).toFixed(2) }; }, [shot, fs.readFileSync(file).toString('base64')]);
    if (d.size || !(d.pct < 5)) fs.writeFileSync(path.join(BASE, name + '.new.jpg'), Buffer.from(shot, 'base64')); check('picture ' + name + ' matches its baseline', !d.size && d.pct < 5, d); };
  await page.waitForTimeout(600); await shoot('sea3d-above');
  r = await ev(() => { const el = document.getElementById('sea'), k = el.width/innerWidth; return { clear: el.getContext('2d').getImageData(Math.round((innerWidth/2 + 250)*k), Math.round((innerHeight/2 + 30)*k), 1, 1).data[3] }; }); /* a spot of open water near the middle, clear of the shading at the screen's edge */
  check('3D: the 2D canvas is clear where there is only water, so the 3D sea shows through', r.clear < 40, r);
  await ev(() => __sp.freeze(false)); await page.keyboard.press('KeyZ'); await page.waitForTimeout(2500); r = await ev(() => ({ goal: __sp.tiltGoal, tilt: __sp.tilt, label: document.getElementById('tiltBtn').textContent, pressed: document.getElementById('tiltBtn').getAttribute('aria-pressed') }));
  check('3D: Z leans the view toward the horizon, with a glide', r.goal > .9 && Math.abs(r.tilt - r.goal) < .02 && r.label === 'Tilted' && r.pressed === 'true', r);
  r = await ev(() => { const g = __sp, s = g.squad()[0], a = g.w2s(s.x, s.y), b = g.s2w(a[0], a[1]), sky = g.s2w(innerWidth/2, 2), top = g.w2s(g.p.x, g.p.y - 400), near = g.w2s(g.p.x, g.p.y + 100); return { a, err: Math.hypot(b[0] - s.x, b[1] - s.y), north: top[1] < near[1], skyFinite: isFinite(sky[0]) && isFinite(sky[1]) }; });
  check('3D tilted: screen and sea still map onto each other, north stays up, and a click on the sky is harmless', r.err < .5 && r.north && r.skyFinite && r.a[2], r);
  await page.mouse.click(r.a[0], r.a[1]); await page.waitForTimeout(400); r = await ev(() => ({ sel: __sp.orderSel === __sp.squad()[0], panel: !document.getElementById('orders').hidden }));
  check('3D tilted: clicking one of your ships through the tilted view opens her orders', r.sel && r.panel, r); await ev(() => __sp.closeOrders());
  await ev(() => { __sp.freeze(true); __sp.setTime(10); }); await page.waitForTimeout(900); await shoot('sea3d-tilted');
  await ev(() => __sp.freeze(false)); await page.click('#tiltBtn'); await page.waitForTimeout(300); r = { btn: await ev(() => __sp.tiltGoal) }; await ev(() => { __sp.setZoom(1.9); }); r.zoomIn = await ev(() => __sp.tiltGoal); await ev(() => { __sp.setZoom(.8); }); r.zoomOut = await ev(() => __sp.tiltGoal);
  check('3D: the binnacle button returns to the view from above, and zooming in leans the view while zooming out levels it', r.btn === 0 && r.zoomIn > .9 && r.zoomOut === 0, r);
  r = await ev(() => { const g = __sp; g.setZoom(1); g.setTilt(.98); const before = [g.p.x, g.p.y, g.gold, g.ships.length]; g.seed(5); const a = []; for (let i = 0; i < 40; i++) g.update(.05); a.push(g.p.x, g.p.y, g.roll()); g.setGfx(false, true); return { a, off: !g.gfx3, hidden: document.getElementById('sea3d').hidden, tilt: g.tilt }; });
  await page.waitForTimeout(300); const px = await ev(() => document.getElementById('sea').getContext('2d').getImageData(10, 300, 1, 1).data[3]);
  check('3D off again: the game is back on its 2D sea', r.off && r.hidden && r.tilt === 0 && px === 255, [r, px]);
  await ev(() => { __sp.setGfx(true, true); __sp.setTilt(.5); __sp.setChart(true); }); await page.waitForTimeout(500); await page.keyboard.press('Escape'); await ev(() => __sp.openPort(__sp.ports[0])); await page.waitForTimeout(500); r = await ev(() => { const a = __sp.state; __sp.closePort(); return a; });
  check('3D: the chart and a port open and close over it', r === 'port', r);
  check('3D: no page errors', errors.length === 0, errors.slice(0, 4)); await page.close(); await browser.close();
  // ---------- without WebGL the game stays on its 2D drawing
  const b2 = await chromium.launch({ args: ['--disable-3d-apis'] }), p2 = await b2.newPage({ viewport: { width: 1280, height: 760 } }), e2 = []; p2.on('pageerror', e => e2.push(e.message));
  await p2.goto(URL); await p2.waitForFunction(() => window.__sp); r = await p2.evaluate(() => { const g = __sp; g.newGame(); g.state = 'play'; g.setGfx(true); return { on: g.gfx3, toast: document.getElementById('toast').textContent, hidden: document.getElementById('sea3d').hidden, label: document.getElementById('gfxBtn').textContent }; }); await p2.waitForTimeout(400);
  r.px = await p2.evaluate(() => document.getElementById('sea').getContext('2d').getImageData(10, 300, 1, 1).data[3]);
  check('no WebGL: asking for the 3D sea leaves the game on 2D, and says so', !r.on && r.hidden && /cannot show the 3D view/.test(r.toast) && r.label === 'Graphics: 2D' && r.px === 255 && e2.length === 0, [r, e2]); await b2.close();
  const fails = results.filter(x => !x.ok); for (const x of results) console.log((x.ok ? 'PASS  ' : 'FAIL  ') + x.name + (x.ok ? '' : '   -> ' + x.detail));
  console.log('\n' + (results.length - fails.length) + ' of ' + results.length + ' 3D view checks passed.'); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('3D view run crashed:', e); process.exit(2); });
