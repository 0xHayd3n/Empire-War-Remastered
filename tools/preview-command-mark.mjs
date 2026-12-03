// Compare the authored contours at fixed CSS-pixel sizes; stdout is an SVG contact sheet.
import { parseArgs } from 'node:util';
import { defectorPennant } from '../public/js/game/commandmarkdesigns.js';

const { values } = parseArgs({ options: { ink: { type: 'string', default: '#80b485' }, help: { type: 'boolean' } } });
if (values.help) {
  console.log('Usage: node tools/preview-command-mark.mjs [--ink "#RRGGBB"] > crest-preview.svg');
} else {
  const ink = values.ink;
  if (!/^#[a-f0-9]{6}$/i.test(ink)) throw Error('--ink must be #RRGGBB');
  const candidates = [
    ['Open Gate', 'M3 4h18v5h-4V8H7v10h10v-3h4v7H3z'],
    ['Signal Bars', 'M4 5h16v4H4z M6 11h12v4H6z M9 17h6v4H9z'],
    ['Split Pennant (selected)', defectorPennant.path]
  ];
  const sizes = [24, 36, 72];
  const rows = candidates.map(([label, d], i) => {
    const y = 46 + i * 104;
    return `<text x="18" y="${y + 46}">${label}</text>${sizes
      .map(
        (size, j) =>
          `<svg x="${230 + j * 110}" y="${y + (72 - size) / 2}" width="${size}" height="${size}" viewBox="0 0 24 24"><path d="${d}" fill="${ink}"/></svg>`
      )
      .join('')}`;
  });
  console.log(`<svg xmlns="http://www.w3.org/2000/svg" width="540" height="358" viewBox="0 0 540 358">
<title>Content Foundry: commander marker candidates</title>
<rect width="540" height="358" fill="#14212c"/>
<g fill="#d6e1e9" font-family="system-ui,sans-serif" font-size="14">
${sizes.map((n, i) => `<text x="${230 + i * 110}" y="28">${n} px</text>`).join('')}
${rows.join('\n')}
</g></svg>`);
}
