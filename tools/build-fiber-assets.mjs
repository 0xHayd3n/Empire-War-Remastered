import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';

// Build recoverably from a clean checkout. Dev bundles under public are not shipping inputs.
export function buildFiberAssets(root, output) {
  const stack = path.join(root, 'renderer-stack');
  if (!existsSync(path.join(stack, 'node_modules', 'esbuild', 'package.json'))) {
    execFileSync('npm', ['ci', '--prefix', 'renderer-stack', '--ignore-scripts', '--no-audit', '--no-fund'], {
      cwd: root, stdio: 'inherit', shell: process.platform === 'win32'
    });
  }
  execFileSync(process.execPath, [path.join(stack, 'build.mjs'), path.join(output, 'vendor', 'fiber'), '--minify'], {
    cwd: root, stdio: 'inherit'
  });
}
