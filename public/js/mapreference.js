// Resolve the authored reference only. Never search another era or substitute a similarly named planet.
export function mapPaths(reference, listedDir) {
  let name = String(reference ?? '')
    .trim()
    .replaceAll('\\', '/')
    .replace(/^\.\//, '');
  if (!name || /[:?#\x00-\x1f]/.test(name) || name.split('/').some(p => !p || p === '.' || p === '..')) return [];
  if (!/\.ted$/i.test(name)) name += '.ted';
  const qualified = /^(?:data\/)?(art\/maps|custommaps|maps)\/(.+)$/i.exec(name);
  if (qualified) return [(/^custommaps$/i.test(qualified[1]) ? 'Data/CustomMaps/' : 'Data/Art/Maps/') + qualified[2]];
  if (/^data\//i.test(name)) return ['Data/' + name.slice(5)]; // Explicit mod-owned virtual subdirectory.
  return listedDir ? [listedDir + name] : ['Data/Art/Maps/' + name, 'Data/CustomMaps/' + name];
}
