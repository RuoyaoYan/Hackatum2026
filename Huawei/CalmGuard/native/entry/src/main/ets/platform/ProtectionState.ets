import preferences from '@ohos.data.preferences';
import { common } from '@kit.AbilityKit';

export const features: string[] = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'];
const switches = new Map<string, boolean>();
const revisions = new Map<string, number>();

export function loadProtections(context: common.UIAbilityContext): void {
  const db = preferences.getPreferencesSync(context, { name: 'calmguard_switches' });
  for (const feature of features) {
    switches.set(feature, db.getSync(feature, false) === true);
  }
}

export function enabled(feature: string): boolean {
  return switches.get(feature) === true;
}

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
