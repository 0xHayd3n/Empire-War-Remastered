// Native/mod dialog layout adapted from Glenn332/Empire-At-War-Browser-Edition @ 194bb41.
import { loadDialogs } from './dialogs.js';
import { campaignCaps, capText } from './campaigncaps.js';

const POP_ROWS = campaignCaps.map(r => ({ ...r, id: 'IDC_SWR_' + (r.key === 'landPopCap' ? 'LAND' : 'SPACE') + '_POP_CAP' }));

export const campaignCapsLayout = async id => popCapRowsLayout((await loadDialogs())?.dialogs.get(id));

// Grows a slider dialog by two rows for the land and space pop cap sliders. Everything is measured from the dialog's
// own controls, so a mod that rearranges the dialog keeps its layout: the rows copy a slider row of the dialog when it
// has one with its label and value beside the slider, else they get plain rows across the dialog's width. They go
// under the lowest settings control, and every group box that spans that line grows with them.
export function popCapRowsLayout(def) {
  if (!def?.controls?.length) return {};
  const cs = def.controls,
    isText = c => /^(LTEXT|RTEXT|CTEXT)$/.test(c.kind),
    isSlider = c => /trackbar/i.test(c.cls || ''),
    isButton = c => /BUTTON$/.test(c.kind) || (c.kind === 'CONTROL' && /^button$/i.test(c.cls || ''));
  const rowOf = slider => {
    const near = c => c !== slider && isText(c) && Math.abs(c.y - slider.y) <= 6;
    const label = cs.filter(c => near(c) && c.x + c.w <= slider.x + 4).sort((a, b) => b.x - a.x)[0],
      value = cs.filter(c => near(c) && c.x >= slider.x + slider.w - 4).sort((a, b) => a.x - b.x)[0];
    return label && value ? { label, slider, value } : null;
  };
  const sliders = ['IDC_SKIRMISH_CREDITS_SLIDER', 'IDC_SKIRMISH_STARTING_TECH_LEVEL_SLIDER', 'IDC_SKIRMISH_MAX_TECH_LEVEL_SLIDER']
    .map(id => cs.find(c => c.id === id))
    .filter(Boolean);
  const template = sliders.map(rowOf).find(Boolean);
  const ys = sliders.map(c => c.y).sort((a, b) => a - b),
    gaps = ys.slice(1).map((y, i) => y - ys[i]).filter(d => d >= 20 && d <= 60);
  const step = gaps.length ? Math.min(...gaps) : 36;
  // the dialog's bottom row of buttons, and the tightest group box around the settings
  const buttons = cs.filter(c => c.kind.endsWith('PUSHBUTTON') && c.y > def.h / 2),
    floor = buttons.length ? Math.min(...buttons.map(c => c.y)) : def.h;
  const anchor = template?.slider || sliders[0];
  const box = anchor
    ? cs
        .filter(c => c.kind === 'GROUPBOX' && c.x <= anchor.x && c.x + c.w >= anchor.x + anchor.w && c.y <= anchor.y && c.y + c.h >= anchor.y)
        .sort((a, b) => a.w * a.h - b.w * b.h)[0]
    : null;
  const settings = cs.filter(
    c => c.kind !== 'GROUPBOX' && !isButton(c) && c.y < floor && (!box || (c.y >= box.y && c.y < box.y + box.h)) && c.y > (box ? box.y : def.h * 0.15)
  );
  if (!settings.length) return {};
  const lowest = settings.reduce((a, c) => (c.y > a.y ? c : a)),
    line = lowest.y + Math.min(lowest.h, 20);
  const W = def.w,
    h = template?.slider.h || 11;
  const parts = template
    ? [
        { ...template.label, dy: template.label.y - template.slider.y },
        { ...template.slider, dy: 0 },
        { ...template.value, dy: template.value.y - template.slider.y }
      ]
    : [
        { kind: 'RTEXT', x: Math.round(W * 0.04), w: Math.round(W * 0.32), h: 14, dy: -1 },
        { kind: 'CONTROL', cls: 'msctls_trackbar32', style: 'TBS_HORZ', x: Math.round(W * 0.38), w: Math.round(W * 0.42), h, dy: 0 },
        { kind: 'LTEXT', x: Math.round(W * 0.82), w: Math.round(W * 0.16), h: 14, dy: -1 }
      ];
  // judged by the slider: the stock labels start a little left of their own box
  const left = parts[1].x,
    right = parts[1].x + parts[1].w;
  // a box across the new line grows when the rows fit inside it; a side panel the rows would cut through keeps its
  // size, and the rows start under it
  const spans = cs.filter(c => c.kind === 'GROUPBOX' && c.y < line && c.y + c.h >= line),
    grows = new Set(spans.filter(c => c.x <= left && c.x + c.w >= right)),
    below = Math.max(0, ...spans.filter(c => !grows.has(c)).map(c => c.y + c.h + 8));
  const top = Math.min(0, ...parts.map(c => c.dy)),
    first = Math.max(lowest.y + step, line + 6, below - top),
    grow = first - lowest.y + step * (POP_ROWS.length - 1);
  const extra = POP_ROWS.flatMap((r, i) =>
    parts.map(({ dy, ...c }, k) => ({ ...c, id: r.id + ['_TEXT', '', '_VALUE'][k], text: '', y: first + step * i + dy }))
  );
  const ours = c => POP_ROWS.some(r => c.id.startsWith(r.id));
  return {
    size: { w: def.w, h: def.h + grow },
    extra,
    adjust: c =>
      ours(c) || (c.kind === 'GROUPBOX' && spans.includes(c) && !grows.has(c))
        ? null
        : grows.has(c)
          ? { ...c, h: c.h + grow }
          : c.y >= line
            ? { ...c, y: c.y + grow }
            : null
  };
}

export function bindCampaignCaps(dlg, state) {
  for (const r of POP_ROWS) {
    if (!dlg.ctl(r.id)) continue;
    dlg.setText(r.id + '_TEXT', r.label);
    const show = () => dlg.setText(r.id + '_VALUE', capText(state[r.key]));
    dlg.slider(r.id, (state[r.key] || 0) / r.max, v => {
      state[r.key] = Math.round(v * r.max / r.step) * r.step;
      show();
    }, r.max / r.step + 1);
    show();
  }
}
