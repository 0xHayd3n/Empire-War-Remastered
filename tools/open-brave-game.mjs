import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import path from 'node:path';
import { resolveBraveExecutable } from './brave-browser.cjs';

function gameProfile() {
  const home = homedir();
  const appData = process.platform === 'win32'
    ? process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    : process.platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support')
      : process.env.XDG_DATA_HOME || path.join(home, '.local', 'share');
  return path.resolve(appData, 'EaWBrowserUniversal', 'brave-profile');
}

export function openBraveGame(url) {
  const warn = error => console.warn(`Could not open Brave: ${error.message.split('\n')[0]}. Game address: ${url}`);
  try {
    // Reuse only the project's own profile so game saves/settings survive
    // relaunch, without joining an already running personal Brave session.
    const browser = spawn(resolveBraveExecutable(), [
      `--user-data-dir=${gameProfile()}`,
      '--disable-extensions',
      '--disable-component-extensions-with-background-pages',
      '--disable-background-mode',
      '--no-first-run',
      '--no-default-browser-check',
      url
    ], { detached: true, stdio: 'ignore', windowsHide: true });
    browser.on('error', warn);
    browser.unref();
  } catch (error) {
    warn(error);
  }
}
