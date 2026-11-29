import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

function installedChromium() {
  if (process.env.CALMGUARD_CHROMIUM) return process.env.CALMGUARD_CHROMIUM;
  if (process.platform === 'win32') {
    return join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');
  }
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  return 'chromium';
}

const capture = `<script>
const pageBytes = new TextEncoder().encode(document.body.innerText);
const practiceText = document.createElement('meta');
practiceText.name = 'calmguard-rendered-text';
practiceText.content = btoa(Array.from(pageBytes, (byte) => String.fromCharCode(byte)).join(''));
document.head.append(practiceText);
</script>`;

export function renderPracticePages(raw, stage, names) {
  const browser = installedChromium();
  return Object.fromEntries(names.map(name => {
    const original = readFileSync(join(raw, name));
    const html = original.toString('utf8');
    if (!/<\/body>/i.test(html)) throw new Error('Expected a bounded practice page: ' + name);
    const page = join(stage, 'render-' + name);
    writeFileSync(page, html.replace(/<\/body>/i, capture + '</body>'));
    try {
      let dump;
      try {
        dump = execFileSync(browser, [
          '--headless', '--dump-dom', '--no-first-run', '--disable-gpu', '--disable-background-networking',
          '--disable-component-update', '--disable-sync', '--host-resolver-rules=MAP * ~NOTFOUND',
          '--user-data-dir=' + join(stage, 'render-browser-profile-' + name), '--window-size=420,812',
          pathToFileURL(page).href,
        ], { encoding: 'utf8', timeout: 30000, maxBuffer: 1024 * 1024, windowsHide: true });
      } catch (error) {
        if (error.code !== 'ETIMEDOUT' || typeof error.stdout !== 'string' || !/<\/html>\s*$/i.test(error.stdout)) {
          throw new Error('Chrome or Chromium could not render ' + name + '. Check CALMGUARD_CHROMIUM.');
        }
        dump = error.stdout;
      }
      const encoded = dump.match(/<meta name="calmguard-rendered-text" content="([A-Za-z0-9+/=]+)">/)?.[1];
      if (!encoded) throw new Error('Could not read Chromium practice render: ' + name);
      const text = Buffer.from(encoded, 'base64').toString('utf8');
      return [name, { sourceSha256: createHash('sha256').update(original).digest('hex'), text }];
    } finally {
      unlinkSync(page);
    }
  }));
}
