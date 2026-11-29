import { copyFileSync, cpSync, mkdirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Assemble only the product and its reviewed lane modules. Sign the private copy.
const calmGuard = fileURLToPath(new URL('../../', import.meta.url));
const repo = realpathSync(resolve(calmGuard, '../..'));
const requested = process.argv[2];
if (process.argv.length !== 3 || !requested) {
  throw new Error('Usage: node stage-native.mjs <new private directory outside the checkout>');
}
const absolute = resolve(requested);
const stage = join(realpathSync(dirname(absolute)), basename(absolute));
const inside = relative(repo, stage);
if (!isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + sep)) {
  throw new Error('Choose a private build directory outside the checkout.');
}
mkdirSync(stage); // Refuse to mix builds or overwrite a previous signing configuration.
const source = join(calmGuard, 'native');
for (const name of ['AppScope', 'hvigor', 'build-profile.json5', 'hvigorfile.ts', 'oh-package.json5',
  'entry/src', 'entry/build-profile.json5', 'entry/hvigorfile.ts', 'entry/oh-package.json5']) {
  cpSync(join(source, name), join(stage, name), { recursive: true });
}
const integrated = join(stage, 'entry/src/main/ets/integrated');
mkdirSync(integrated, { recursive: true });
copyFileSync(join(calmGuard, 'workstreams/profile/ets/CalmGuardModel.ets'), join(integrated, 'CalmGuardModel.ets'));
copyFileSync(join(calmGuard, 'workstreams/scam/ets/ScamCheck.ets'), join(integrated, 'ScamCheck.ets'));
const cards = join(integrated, 'warnings');
mkdirSync(cards);
for (const name of ['WarningCard.ets', 'CardCopy.ts']) {
  copyFileSync(join(calmGuard, 'workstreams/warnings/ets', name), join(cards, name));
}
const resources = join(stage, 'entry/src/main/resources/rawfile');
mkdirSync(resources, { recursive: true });
copyFileSync(join(calmGuard, 'workstreams/profile/ets/native-cases.json'), join(resources, 'native-cases.json'));
console.log(stage);
