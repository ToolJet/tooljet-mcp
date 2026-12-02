import { execFileSync } from 'node:child_process';

/** Only a ToolJet personal access token is ever taken off the clipboard and sent anywhere. */
export const TOKEN_SHAPE = /^tj_pat_\S+$/;

type Command = [file: string, args: string[]];

/** None over SSH: this machine's clipboard is not the person's. */
function tools(): Array<{ read: Command; clear: Command }> {
  if (process.env.SSH_CONNECTION || process.env.SSH_TTY) return [];
  if (process.platform === 'darwin') return [{ read: ['pbpaste', []], clear: ['pbcopy', []] }];
  if (process.platform === 'win32') {
    const ps = (script: string): Command => ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]];
    return [{ read: ps('Get-Clipboard -Raw'), clear: ps('Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Clipboard]::Clear()') }];
  }
  const found: Array<{ read: Command; clear: Command }> = [];
  if (process.env.WAYLAND_DISPLAY) found.push({ read: ['wl-paste', ['--no-newline']], clear: ['wl-copy', ['--clear']] });
  if (process.env.DISPLAY) {
    found.push({ read: ['xclip', ['-selection', 'clipboard', '-o']], clear: ['xclip', ['-selection', 'clipboard', '-i', '/dev/null']] });
    found.push({ read: ['xsel', ['--clipboard', '--output']], clear: ['xsel', ['--clipboard', '--clear']] });
  }
  return found;
}

/** The clipboard's text ('' when empty), or undefined when this process has no clipboard it can read. */
export function readClipboard(): string | undefined {
  for (const { read: [file, args] } of tools()) {
    try {
      return execFileSync(file, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] });
    } catch {}
  }
  return undefined;
}

export function tokenOnClipboard(): string | undefined {
  const text = readClipboard()?.trim();
  return text && TOKEN_SHAPE.test(text) ? text : undefined;
}

/** Empty the clipboard if it still holds this token; the person may have copied something else since. */
export function clearClipboard(token: string): void {
  if (readClipboard()?.trim() !== token) return;
  for (const { clear: [file, args] } of tools()) {
    try {
      // Output ignored: xclip leaves a process serving the selection, which would hold a pipe open.
      execFileSync(file, args, { timeout: 3000, input: '', stdio: ['pipe', 'ignore', 'ignore'] });
      return;
    } catch {}
  }
}
