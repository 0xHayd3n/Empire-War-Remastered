const assert = require('node:assert/strict');
exports.topic = (settings, value) => settings.getByRole('combobox', { name: 'Settings group', exact: true }).selectOption(value);
// Drive the real range input but keep test cases expressed in player values.
exports.stepTo = async (settings, name, value) => {
  const control = settings.getByRole('slider', { name, exact: true }),
    stops = JSON.parse(await control.getAttribute('data-stops'));
  const i = stops.indexOf(value);
  assert(i >= 0, `${name} has no stop for ${value}`);
  await control.fill(String(i));
};
