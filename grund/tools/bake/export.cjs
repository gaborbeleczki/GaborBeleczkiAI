// node export.cjs out-dir city[:tod[:weather]]... : builds cities in a headless browser and saves their triangles for light.py
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const [out, ...ids] = process.argv.slice(2), url = process.env.GRUND_URL ?? 'http://localhost:5199/'; fs.mkdirSync(out, { recursive: true }); const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  await Promise.all(ids.map(async (q) => { const [id, tod, weather] = q.split(':'), p = await b.newPage({ viewport: { width: 320, height: 200 } }); p.on('pageerror', (e) => console.log(id, e.message)); await p.goto(url + '#dev'); await p.waitForFunction('window.ready===true', null, { timeout: 90000 });
    const r = await p.evaluate(async ({ id, tod, weather }) => { app.loop = null; app.set.quality = 'high'; app.eng.setQuality('high'); const { City } = await import('/src/world/city.ts'), { CITIES } = await import('/src/world/cities.ts'), { dump } = await import('/src/dev/bake.ts'); const c = new City(app.eng, CITIES.find((x) => x.id === id), { ...(tod ? { tod } : {}), ...(weather ? { weather } : {}) }); await c.build(); return dump(c); }, { id, tod, weather });
    const n = path.join(out, r.head.id + (tod ? '_' + r.head.tod : '')); fs.writeFileSync(n + '.json', JSON.stringify(r.head)); for (const k of ['P', 'A', 'E']) fs.writeFileSync(`${n}.${k}`, Buffer.from(r[k], 'base64')); console.log(path.basename(n), r.head.tod, r.head.tris, 'triangles', r.head.houses.length, 'houses', r.head.lamps.length, 'lamps'); await p.close(); }));
  await b.close();
})();
