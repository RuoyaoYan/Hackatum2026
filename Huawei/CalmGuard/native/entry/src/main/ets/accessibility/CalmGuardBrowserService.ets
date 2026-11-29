import { AccessibilityExtensionAbility } from '@kit.AccessibilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { BROWSER_PEER, startAutoBrowser, stopAutoBrowser } from '../platform/AutoBrowserCheck';
import { initializeOwner, ownerProtectionChanged } from '../platform/OwnerModel';
import { autoBrowserEnabled, autoBrowserGeneration, setSystemBrowserConnected, watchBrowserChoice } from '../platform/ProtectionState';

// The OS controls service connection. The owner choice controls whether the connected service listens.
export default class CalmGuardBrowserService extends AccessibilityExtensionAbility {
  private connected = false;

  onConnect(): void {
    if (this.connected) return;
    initializeOwner(this.context);
    this.connected = true;
    setSystemBrowserConnected(true);
    watchBrowserChoice(() => { this.refreshBrowser(); });
    this.refreshBrowser();
    hilog.info(0, 'CalmGuardService', 'Settings connected browser protection.');
  }

  onDisconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    watchBrowserChoice();
    setSystemBrowserConnected(false);
    this.refreshBrowser();
    hilog.info(0, 'CalmGuardService', 'Settings disconnected browser protection.');
  }

  private async refreshBrowser(): Promise<void> {
    ownerProtectionChanged('scam', true);
    if (!autoBrowserEnabled()) {
      stopAutoBrowser();
      return;
    }
    const consent = autoBrowserGeneration();
    try {
      await this.context.setTargetBundleName([BROWSER_PEER]);
    } catch {
      if (autoBrowserGeneration() === consent) {
        hilog.warn(0, 'CalmGuardService', 'Could not scope accessibility to the practice browser.');
      }
      return;
    }
    if (autoBrowserEnabled() && autoBrowserGeneration() === consent) {
      startAutoBrowser(this.context, () => this.isPracticeBrowserInFront());
    }
  }

  private async isPracticeBrowserInFront(): Promise<boolean> {
    try {
      const root = await this.context.getRootInActiveWindow();
      return root.bundleName === BROWSER_PEER;
    } catch {
      return false;
    }
  }
}
