import preferences from '@ohos.data.preferences';
import { common } from '@kit.AbilityKit';

export const features: string[] = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'];
const switches = new Map<string, boolean>();
const revisions = new Map<string, number>();
let systemBrowser = false;
let systemGeneration = 0;

export function loadProtections(context: common.Context): void {
  const db = preferences.getPreferencesSync(context, { name: 'calmguard_switches' });
  for (const feature of features) {
    switches.set(feature, db.getSync(feature, false) === true);
  }
}

export function enabled(feature: string): boolean {
  return switches.get(feature) === true;
}

// OS Accessibility consent applies only to the cooperating foreground browser.
// It never enables manual text sharing or changes the owner's in-app switches.
export function autoBrowserEnabled(): boolean { return systemBrowser; }

export function setSystemBrowserConnected(value: boolean): void {
  if (systemBrowser === value) return;
  systemBrowser = value;
  systemGeneration++;
}

export function autoBrowserGeneration(): number { return systemGeneration; }

export function generation(feature: string): number {
  return revisions.get(feature) ?? 0;
}

export function setProtectionEnabled(context: common.UIAbilityContext, feature: string, value: boolean): void {
  if (features.indexOf(feature) < 0 || enabled(feature) === value) return;
  const db = preferences.getPreferencesSync(context, { name: 'calmguard_switches' });
  if (!value) {
    switches.set(feature, false);
    revisions.set(feature, generation(feature) + 1);
  }
  db.putSync(feature, value);
  db.flushSync();
  if (value) {
    switches.set(feature, true);
    revisions.set(feature, generation(feature) + 1);
  }
}
