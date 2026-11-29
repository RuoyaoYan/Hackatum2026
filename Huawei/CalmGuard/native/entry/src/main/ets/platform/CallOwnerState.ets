import { common } from '@kit.AbilityKit';
import preferences from '@ohos.data.preferences';
import crypto from '@ohos.security.cryptoFramework';
import util from '@ohos.util';

const STORE: preferences.Options = { name: 'calmguard_call_choices' };
function store(context: common.Context, fresh: boolean): preferences.Preferences {
  if (fresh) preferences.removePreferencesFromCacheSync(context, STORE);
  return preferences.getPreferencesSync(context, STORE);
}

export function subscriberNumber(number: string): string {
  const clean = number.replace(/[ ()\-.]/g, '');
  return /^\+?[0-9]{3,15}$/.test(clean) ? clean : '';
}

function fingerprint(number: string, salt: string): string {
  const normalized = subscriberNumber(number);
  if (!normalized || !salt) return '';
  const digest = crypto.createMd('SHA256');
  digest.updateSync({ data: new util.TextEncoder().encodeInto(salt + '|' + normalized) });
  return new util.Base64Helper().encodeToStringSync(digest.digestSync().data);
}

export function callChoiceRevision(context: common.Context, feature: string): number {
  const value = store(context, true).getSync(feature + 'Revision', 0);
  return typeof value === 'number' && Number.isSafeInteger(value) ? value : -1;
}

function bump(db: preferences.Preferences, feature: string): void {
  const old = db.getSync(feature + 'Revision', 0);
  db.putSync(feature + 'Revision', typeof old === 'number' && old < Number.MAX_SAFE_INTEGER ? old + 1 : 1);
}

export function usuallyFaceUp(context: common.Context): boolean {
  return store(context, true).getSync('usuallyFaceUp', false) === true;
}

export function setUsuallyFaceUp(context: common.Context, value: boolean): void {
  const db = store(context, true);
  db.putSync('usuallyFaceUp', value);
  bump(db, 'outgoingCall');
  db.flushSync();
}

export function selectedFamily(context: common.Context, number?: string): boolean {
  const db = store(context, true);
  const saved = db.getSync('familyFingerprint', '');
  if (typeof saved !== 'string' || !saved) return false;
  if (number === undefined) return true;
  const salt = db.getSync('familySalt', '');
  return typeof salt === 'string' && fingerprint(number, salt) === saved;
}

export function setSelectedFamily(context: common.Context, number: string): void {
  const db = store(context, true);
  if (number) {
    if (!subscriberNumber(number)) throw new Error('Invalid contact number');
    const salt = new util.Base64Helper().encodeToStringSync(crypto.createRandom().generateRandomSync(24).data);
    db.putSync('familySalt', salt);
    db.putSync('familyFingerprint', fingerprint(number, salt));
  } else {
    db.deleteSync('familyFingerprint');
    db.deleteSync('familySalt');
  }
  bump(db, 'familyCallback');
  db.flushSync();
}
