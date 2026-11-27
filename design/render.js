const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8');
// Variants: full icon; android foreground (transparent, mark only, scaled into safe zone); monochrome; splash mark.
const mark = svg.replace(/<rect[^>]*\/>/, '');
const scaled = (s, scale) => s.replace('<g transform="translate(512 512)"', `<g transform="translate(512 512) scale(${scale})"`);
const mono = scaled(mark, 0.62).replace(/stroke="(url\(#em\)|#FBBF24|#F4F6F8|#1D232B)"/g, 'stroke="#FFFFFF"');
const jobs = [
  ['icon.png', svg, false],
  ['android-icon-foreground.png', scaled(mark, 0.62), true],
  ['android-icon-monochrome.png', mono, true],
  ['splash-icon.png', mark, true],
];
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1024, height: 1024 }, deviceScaleFactor: 1 });
  for (const [name, s, transparent] of jobs) {
    await p.setContent(`<html><body style="margin:0;background:transparent">${s}</body></html>`);
    await p.screenshot({ path: path.join(__dirname, '..', 'assets', name), omitBackground: transparent, clip: { x: 0, y: 0, width: 1024, height: 1024 } });
  }
  await b.close();
})();
