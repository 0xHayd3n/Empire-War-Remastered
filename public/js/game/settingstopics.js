import { el } from './commandui.js';
import { select } from './settingsfields.js';

// Only presentation changes: keep the original controls (including lazy campaign
// resources) mounted, so switching topics never writes or resets a preference.
export function topicPages(page, topics) {
  const main = el('div', 'us-topic-pages'),
    sections = {};
  const choose = key => {
    for (const [id, node] of Object.entries(sections)) node.hidden = id !== key;
  };
  const picker = select(
    page,
    'Settings group',
    topics.map(([id, label]) => [id, label]),
    topics[0][0],
    choose
  );
  picker.dataset.topicPicker = '';
  picker.closest('label').classList.add('us-topic-picker');
  for (const [id, , description] of topics) {
    const node = el('section', 'us-topic');
    node.dataset.scope = description;
    sections[id] = node;
    main.append(node);
  }
  page.append(main);
  choose(topics[0][0]);
  return sections;
}
