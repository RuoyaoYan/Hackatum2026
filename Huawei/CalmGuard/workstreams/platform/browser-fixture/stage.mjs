import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPracticePages } from './render-practice.mjs';

const source = fileURLToPath(new URL('.', import.meta.url));
const repo = realpathSync(resolve(source, '../../../../..'));
const templateRevision = '5a03dbc1c89927cdb7c1ebe3c126fe7794f5f059';
const template = 'Huawei/CalmGuard/native';
const destination = process.argv[2];
const nativePractice = process.argv[3] === '--with-native';
if (!destination || (process.argv.length !== 3 && !(process.argv.length === 4 && nativePractice))) {
  throw new Error('Usage: node stage.mjs <new private directory outside the checkout> [--with-native]');
}

const absolute = resolve(destination);
const stage = join(realpathSync(dirname(absolute)), basename(absolute));
const inside = relative(repo, stage);
if (!isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + sep)) {
  throw new Error('Choose a private build directory outside the checkout.');
}

mkdirSync(stage);
const archive = join(stage, 'native-template.tar');
execFileSync('git', ['-C', repo, 'archive', '--format=tar', '--output=' + archive, templateRevision, template]);
execFileSync('tar', ['-xf', archive, '-C', stage, '--strip-components', '3']);
unlinkSync(archive);

const appJson = join(stage, 'AppScope/app.json5');
const app = JSON.parse(readFileSync(appJson, 'utf8'));
app.app.bundleName = 'org.hackatum.calmguard.browserfixture';
writeFileSync(appJson, JSON.stringify(app, null, 2) + '\n');

const strings = join(stage, 'AppScope/resources/base/element/string.json');
const values = JSON.parse(readFileSync(strings, 'utf8'));
values.string.find(({ name }) => name === 'app_name').value = 'CalmGuard test browser';
writeFileSync(strings, JSON.stringify(values, null, 2) + '\n');

const main = join(stage, 'entry/src/main');
for (const name of ['Index.ets', 'Launch.ets']) {
  copyFileSync(join(source, name), join(main, 'ets/pages', name));
}
copyFileSync(join(source, 'FixtureAbility.ets'), join(main, 'ets/entryability/EntryAbility.ets'));
copyFileSync(join(source, 'BrowserAutoPublisher.ets'), join(main, 'ets/BrowserAutoPublisher.ets'));
copyFileSync(join(repo, template, 'entry/src/main/ets/platform/BrowserEventFields.ets'), join(main, 'ets/BrowserEventFields.ets'));
const routes = ['pages/Launch', 'pages/Index'];
const scam = join(source, '../../scam');
const integrated = join(main, 'ets/integrated');
mkdirSync(integrated);
copyFileSync(join(scam, 'ets/ScamCheck.ets'), join(integrated, 'ScamCheck.ets'));
const raw = join(main, 'resources/rawfile');
mkdirSync(raw);
const pageNames = ['payment-reminder.html', 'urgent-payment.html'];
for (const name of pageNames) {
  copyFileSync(join(scam, 'pages', name), join(raw, name));
}

let practiceText = ['', ''];
if (nativePractice) {
  const rendered = renderPracticePages(raw, stage, pageNames);
  writeFileSync(join(stage, 'rendered-practice.json'), JSON.stringify(rendered, null, 2) + '\n');
  practiceText = pageNames.map(name => {
    const item = rendered[name];
    const hash = createHash('sha256').update(readFileSync(join(raw, name))).digest('hex');
    if (hash !== item?.sourceSha256 || typeof item.text !== 'string' ||
        item.text.trim().length < 12 || item.text.length > 4096 || !item.text.includes('Synthetic CalmGuard test page.')) {
      throw new Error('Practice render does not match ' + name);
    }
    return item.text;
  });
  routes.push('pages/NativePractice');
  copyFileSync(join(source, 'NativePractice.ets'), join(main, 'ets/pages/NativePractice.ets'));
}
writeFileSync(join(integrated, 'PracticeText.ets'), [
  'export const NATIVE_PRACTICE_AVAILABLE: boolean = ' + nativePractice + ';',
  'export const REMINDER_TEXT: string = ' + JSON.stringify(practiceText[0]) + ';',
  'export const URGENT_TEXT: string = ' + JSON.stringify(practiceText[1]) + ';',
].join('\n') + '\n');
writeFileSync(join(main, 'resources/base/profile/main_pages.json'), JSON.stringify({ src: routes }) + '\n');
console.log(stage);
