import preferences from '@ohos.data.preferences';
import { common } from '@kit.AbilityKit';

export const features: string[] = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'];
const switches = new Map<string, boolean>();
const revisions = new Map<string, number>();
let systemBrowser = false;
let systemGeneration = 0;
let refreshBrowser: (() => void) | undefined;

export function watchBrowserChoice(refresh?: () => void): void {
  refreshBrowser = refresh;
}

export function loadProtections(context: common.Context): void {
  const db = preferences.getPreferencesSync(context, { name: 'calmguard_switches' });
  for (const feature of features) {
    switches.set(feature, db.getSync(feature, false) === true);
  }
}

export function enabled(feature: string): boolean {
  return switches.get(feature) === true;
}

// Automatic checks need the OS service and the owner's scam choice. Manual checks use the choice alone.
export function autoBrowserEnabled(): boolean { return systemBrowser && enabled('scam'); }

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
  if (feature === 'scam') {
    systemGeneration++;
    refreshBrowser?.();
  }
}

export function setProtectionEnabled(context: common.UIAbilityContext, feature: string, value: boolean): void {
  if (features.indexOf(feature) < 0 || enabled(feature) === value) return;
  const db = preferences.getPreferencesSync(context, { name: 'calmguard_switches' });
  // Revoke before writing. Grant only after persistence succeeds.
  if (!value) changeChoice(feature, false);
  db.putSync(feature, value);
  db.flushSync();
  if (value) changeChoice(feature, true);
}
