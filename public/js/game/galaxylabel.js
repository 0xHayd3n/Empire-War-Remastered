import { componentFont, nativeTextMask, nativeTextPixels } from '../nativefont.js';
import { dialogFontPixels, uiTextHeight } from './dialogtext.js';
import { viewOptions as prefs } from './viewpreferences.js';

export function planetNameStyle(name) {
  function pair(key, fallback) {
    const v = name
      ?.val(key)
      .split(/[\s,]+/)
      .map(parseFloat);
    return v?.length >= 2 && v.every(Number.isFinite) ? v : fallback;
  }
  return {
    font: name?.val('Font_Name') || 'EmpireAtWar-Bold',
    fonts:
      name
        ?.val('Alternate_Font_Name')
        .split(/[,\s]+/)
        .filter(Boolean) || [],
    pt: name?.num('Font_Point_Size', 7) ?? 7,
    offset: pair('Offset', [30, 0]),
    text: pair('Text_Offset', [0, 0]),
    center: /^(false|no|0)$/i.test((name?.val('Left_Justified') || '').trim()),
    scale: name?.num('Scale', 1) ?? 1,
    outline: !/^(false|no|0)$/i.test(name?.val('Text_Outline') || '')
  };
}
export function mapLabelStyle(style) {
  return prefs.labelScale === 1 && !prefs.labelOutline
    ? style
    : { ...style, scale: style.scale * prefs.labelScale, outline: style.outline || prefs.labelOutline };
}
export function drawNameGlyphs(cache, ctx, text, face, style, col, px, py, ratio) {
  const pixels = dialogFontPixels(uiTextHeight(), style.pt),
    font = componentFont(face, pixels);
  if (!font) return false;
  const key = JSON.stringify([text, face, pixels, col, style.outline]);
  let canvas = cache.get(key);
  if (!canvas) {
    const image = nativeTextPixels(nativeTextMask(font, text), {
      top: col.map(c => Math.round(c * 255)).concat(255),
      outline: style.outline
    });
    canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').putImageData(new ImageData(image.pixels, image.width, image.height), 0, 0);
    if (cache.size >= 512) cache.delete(cache.keys().next().value);
    cache.set(key, canvas);
  }
  const scale = style.scale;
  if (style.center) px -= (canvas.width * ratio * scale) / 2;
  ctx.drawImage(
    canvas,
    Math.floor(px / ratio + 0.5) * ratio,
    Math.floor(py / ratio - (canvas.height * scale) / 2 + 0.5) * ratio,
    canvas.width * ratio * scale,
    canvas.height * ratio * scale
  );
  return true;
}
