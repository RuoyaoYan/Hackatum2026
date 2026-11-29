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

export function loadProtections(context: common.Context): void {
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

function notifyBrowserChoice(retry: boolean = true): void {
  try {
    events.publish(OWNER_CHOICE_CHANGED, { bundleName: OWNER_BUNDLE }, (error: BusinessError) => {
      if (retry && error && error.code) setTimeout(() => notifyBrowserChoice(false), 150);
    });
  } catch {
    if (retry) setTimeout(() => notifyBrowserChoice(false), 150);
  }
}

export function setProtectionEnabled(context: common.UIAbilityContext, feature: string, value: boolean): void {
  if (features.indexOf(feature) < 0 || enabled(feature) === value) return;
  const db = preferences.getPreferencesSync(context, SWITCH_STORE);
  // Revoke before writing. Grant only after persistence succeeds.
  if (!value) changeChoice(feature, false);
  db.putSync(feature, value);
  if (feature === 'scam') {
    const previous = usableRevision(db.getSync(CHOICE_REVISION, 0));
    db.putSync(CHOICE_REVISION, previous >= 0 && previous < Number.MAX_SAFE_INTEGER ? previous + 1 : 1);
  }
  db.flushSync();
  if (value) changeChoice(feature, true);
  if (feature === 'scam') notifyBrowserChoice();
}
