import { AccessibilityExtensionAbility } from '@kit.AccessibilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { startAutoBrowser, stopAutoBrowser } from '../platform/AutoBrowserCheck';
import { initializeOwner, ownerProtectionChanged } from '../platform/OwnerModel';
import { setSystemBrowserConnected } from '../platform/ProtectionState';

// The switch in OS Settings is the consent signal. This service needs no accessibility
// events, window content, gestures, or self-configuration to listen to its cooperating peer.
export default class CalmGuardBrowserService extends AccessibilityExtensionAbility {
  private connected = false;

  onConnect(): void {
    if (this.connected) return;
    initializeOwner(this.context);
    this.connected = true;
    setSystemBrowserConnected(true);
    ownerProtectionChanged('scam', true);
    startAutoBrowser(this.context);
    hilog.info(0, 'CalmGuardService', 'Settings connected browser protection.');
  }

  onDisconnect(): void {
    if (!this.connected) return;
    this.connected = false;
    setSystemBrowserConnected(false);
    stopAutoBrowser();
    ownerProtectionChanged('scam', true);
    hilog.info(0, 'CalmGuardService', 'Settings disconnected browser protection.');
  }
}
