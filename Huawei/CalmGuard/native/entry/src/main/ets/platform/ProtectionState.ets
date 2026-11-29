import preferences from '@ohos.data.preferences';
import { common } from '@kit.AbilityKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import events from '@ohos.commonEventManager';

export const features: string[] = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'];
const switches = new Map<string, boolean>();
const revisions = new Map<string, number>();
const SWITCH_STORE: preferences.Options = { name: 'calmguard_switches' };
const CHOICE_REVISION = 'scam_choice_revision';
export const OWNER_BUNDLE = 'org.hackatum.calmguard.wifi';
export const OWNER_CHOICE_CHANGED = 'org.hackatum.calmguard.owner.scamChoiceChanged';
let systemBrowser = false;
let systemGeneration = 0;
let browserChoice = false;
let browserChoiceRevision = -1;
const serviceRevisions = new Map<string, number>();

function revisionKey(feature: string): string {
  return feature === 'scam' ? CHOICE_REVISION : feature + '_choice_revision';
}

// Check the stored grant at an observation or warning boundary, without consuming the
// change notification that will restart listeners. Re-enabling cannot revive an old episode.
export function serviceChoiceCurrent(context: common.Context, feature: string): boolean {
  if (!enabled(feature) || !systemBrowser) return false;
  try {
    preferences.removePreferencesFromCacheSync(context, SWITCH_STORE);
    const db = preferences.getPreferencesSync(context, SWITCH_STORE);
    const revision = usableRevision(db.getSync(revisionKey(feature), 0));
    return revision >= 0 && revision === serviceRevisions.get(feature) && db.getSync(feature, false) === true;
  } catch { return false; }
}

// Reload from disk in the OS extension's process. A missed notification must not keep
// an old listener or action alive after an off/on transition in the Settings process.
export function reloadServiceChoices(context: common.Context): string[] {
  const changed: string[] = [];
  let db: preferences.Preferences | undefined;
  try {
    preferences.removePreferencesFromCacheSync(context, SWITCH_STORE);
    db = preferences.getPreferencesSync(context, SWITCH_STORE);
  } catch { /* Treat unreadable settings as disabled. */ }
  for (const feature of features) {
    let revision = -1;
    let value = false;
    try {
      if (db) {
        revision = usableRevision(db.getSync(revisionKey(feature), 0));
        value = revision >= 0 && db.getSync(feature, false) === true;
      }
    } catch { revision = -1; }
    if (serviceRevisions.get(feature) !== revision || enabled(feature) !== value) {
      serviceRevisions.set(feature, revision);
      changeChoice(feature, value);
      changed.push(feature);
    }
  }
  return changed;
}

function usableRevision(value: preferences.ValueType): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : -1;
}

// Only the owner UI writes these preferences. The separate accessibility process bypasses its cached copy.
export function reloadBrowserChoice(context: common.Context): boolean {
  let choice = false;
  let revision = -1;
  try {
    preferences.removePreferencesFromCacheSync(context, SWITCH_STORE);
    const db = preferences.getPreferencesSync(context, SWITCH_STORE);
    revision = usableRevision(db.getSync(CHOICE_REVISION, 0));
    choice = revision >= 0 && db.getSync('scam', false) === true;
  } catch {
    // A failed durable read revokes active consent until the choice can be confirmed again.
  }
  if (browserChoice === choice && browserChoiceRevision === revision) return false;
  browserChoice = choice;
  browserChoiceRevision = revision;
  systemGeneration++;
  return true;
}

export function loadProtections(context: common.Context, fresh: boolean = false): void {
  if (fresh) preferences.removePreferencesFromCacheSync(context, SWITCH_STORE);
  const db = preferences.getPreferencesSync(context, SWITCH_STORE);
  for (const feature of features) {
    switches.set(feature, db.getSync(feature, false) === true);
  }
}

export function enabled(feature: string): boolean {
  return switches.get(feature) === true;
}

// Automatic checks need the OS service and the owner's scam choice. Manual checks use the choice alone.
export function autoBrowserEnabled(): boolean { return systemBrowser && browserChoice; }

export function setSystemBrowserConnected(value: boolean): void {
  if (systemBrowser === value) return;
  systemBrowser = value;
  systemGeneration++;
}

export function autoBrowserGeneration(): number { return systemGeneration; }

export function generation(feature: string): number {
  return revisions.get(feature) ?? 0;
}

function changeChoice(feature: string, value: boolean): void {
  switches.set(feature, value);
  revisions.set(feature, generation(feature) + 1);
}

export function notifyOwnerChoice(retry: boolean = true): void {
  try {
    events.publish(OWNER_CHOICE_CHANGED, { bundleName: OWNER_BUNDLE }, (error: BusinessError) => {
      if (retry && error && error.code) setTimeout(() => notifyOwnerChoice(false), 150);
    });
  } catch {
    if (retry) setTimeout(() => notifyOwnerChoice(false), 150);
  }
}

export function setProtectionEnabled(context: common.Context, feature: string, value: boolean): void {
  if (features.indexOf(feature) < 0 || enabled(feature) === value) return;
  const db = preferences.getPreferencesSync(context, SWITCH_STORE);
  // Revoke before writing. Grant only after persistence succeeds.
  if (!value) changeChoice(feature, false);
  db.putSync(feature, value);
  const key = revisionKey(feature);
  const previous = usableRevision(db.getSync(key, 0));
  db.putSync(key, previous >= 0 && previous < Number.MAX_SAFE_INTEGER ? previous + 1 : 1);
  db.flushSync();
  if (value) changeChoice(feature, true);
  notifyOwnerChoice();
}
