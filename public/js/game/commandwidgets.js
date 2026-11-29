import { widgetLabels } from './interfacelayout.js';

// Dock the owners, not their cards. Native refresh routines can still replace the
// children as heroes arrive, research finishes, weather changes or a tray closes.
export function commandWidgets(bar, mode, dock, strip) {
  const document = bar.root.ownerDocument, widgets = new Map(),
    titles = widgetLabels(mode);
  function add(key, nodes) {
    const sources = nodes.filter(node => node?.parentElement);
    if (!sources.length) return;
    const section = document.createElement('section'),
      heading = document.createElement('h3');
    section.className = 'deck-widget';
    section.dataset.widget = key;
    heading.textContent = titles[key];
    section.append(heading);
    widgets.set(key, { section, sources, homes: [] });
  }
  add(
    'heroes',
    Object.values(bar.heroBars).map(row => row.el)
  );
  if (mode !== 'galaxy') {
    add('activity', [document.getElementById('sidebar')]);
    add('reserves', [document.getElementById('reinforceWin')]);
  }
  function undock({ homes, section }) {
    for (const [home, node] of homes) home.replaceWith(node);
    homes.length = 0;
    section.remove();
  }
  return {
    reserveSection: () => widgets.get('reserves')?.section,
    update(layout) {
      for (const [key, widget] of widgets) {
        const target = layout[key] === 'dock' ? dock : layout[key] === 'strip' ? strip : null;
        if (!target) {
          if (widget.homes.length) undock(widget);
          continue;
        }
        if (!widget.homes.length) {
          for (const node of widget.sources) {
            const home = document.createComment(key + ' position');
            node.before(home);
            widget.homes.push([home, node]);
            widget.section.append(node);
          }
        }
        if (widget.section.parentElement !== target) target.append(widget.section);
      }
    },
    restore() {
      for (const widget of widgets.values()) undock(widget);
    }
  };
}
