import { common } from '@kit.AbilityKit';
import { settings } from '@kit.BasicServicesKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import deviceInfo from '@ohos.deviceInfo';
import power from '@ohos.power';
import screenLock from '@ohos.screenLock';
import { enabled, generation } from './ProtectionState';

export const HOME_GESTURE = 'Swipe up from the bottom edge to go Home. If you see a Home button, tap it.';
export const WLAN_GUIDE = 'In Settings, choose WLAN to pick a network. You can also stay on mobile data.';
// Manual steps for targets where CalmGuard cannot verify that Phone reached the front.
// CalmGuard never places or ends a call for these choices; the owner decides in Phone.
export const PHONE_CALLBACK_GUIDE = 'Open the Phone app, tap Recents, then tap the person to call back.';
export const PHONE_CONTROLS_GUIDE = 'Your call is still on. To end it, open the Phone app and tap the red End button.';

export function phoneGuide(choice: string): string {
  return choice === 'openCallControls' ? PHONE_CONTROLS_GUIDE : PHONE_CALLBACK_GUIDE;
}

export async function openWifiSettings(context: common.UIAbilityContext): Promise<string> {
  const consent = generation('wifi');
  const allowed = (): boolean => enabled('wifi') && generation('wifi') === consent &&
    power.isActive() && !screenLock.isLocked();
  if (!allowed()) return 'Wi-Fi request cancelled.';
  if (deviceInfo.productModel === 'ohos') {
    try {
      // The OEM Settings app publishes this exact Want for its WLAN launcher shortcut.
      await context.startAbility({ bundleName: 'com.ohos.settings', moduleName: 'phone',
        abilityName: 'com.ohos.settings.MainAbility', parameters: { shortcutUri: 'wifi_entry' } });
      return 'Settings requested. On the main Settings page, choose WLAN.';
    } catch {
      if (!allowed()) return 'Wi-Fi request cancelled.';
    }
  }
  try {
    if (await settings.openNetworkManagerSettings(context)) {
      return deviceInfo.productModel === 'ohos' ? 'Settings requested. On the main Settings page, choose WLAN.' :
        'Wi-Fi settings requested.';
    }
  } catch {
    // Some images expose WLAN through the ordinary Settings ability.
  }
  if (!allowed()) {
    return 'Wi-Fi request cancelled.';
  }
  const bundle = deviceInfo.productModel === 'ADY-AL00' ? 'com.huawei.hmos.settings' : 'com.ohos.settings';
  try {
    await context.startAbility({ bundleName: bundle, abilityName: bundle + '.MainAbility',
      action: 'ohos.want.action.viewData', uri: 'wifi_entry' });
    return 'Requested the Wi-Fi page in Settings.';
  } catch {
    return 'Wi-Fi settings are unavailable on this device.';
  }
}

// Ask the OS for Phone. A resolved request does not prove Phone reached the front (measured on
// Oniro: the card closed and Settings kept focus), so the result always includes the manual step.
// Never throws; never dials a number.
export async function openPhone(context: common.UIAbilityContext, choice: string = 'callBack'): Promise<string> {
  const manual = phoneGuide(choice);
  try {
    await context.startAbility({ action: 'ohos.want.action.dial' });
    return 'Phone was requested. If you do not see it: ' + manual;
  } catch {
    // The Oniro OEM Contacts package exports its Phone UI without a tel: skill.
  }
  try {
    await context.startAbility({ bundleName: 'com.ohos.contacts', abilityName: 'com.ohos.contacts.MainAbility' });
    return 'Phone was requested. If you do not see it: ' + manual;
  } catch (error) {
    hilog.warn(0x0000, 'CalmGuard', 'Phone request failed: %{public}d', (error as BusinessError).code);
    return 'CalmGuard could not open Phone here. ' + manual;
  }
}

export async function userChoice(context: common.UIAbilityContext, choice: string): Promise<string> {
  switch (choice) {
    case 'turnOnWifi':
    case 'useKnownWifi':
      return openWifiSettings(context);
    case 'goHome':
      return HOME_GESTURE;
    case 'openCallControls':
    case 'callBack':
      return openPhone(context, choice);
    case 'verifySeparately':
      return 'Use a phone number or website you already trust to check this request.';
    case 'keepCall':
      return 'Kept the call.';
    case 'keepMobileData':
      return 'Kept mobile data.';
    case 'keepGoing':
      return 'Kept the current screen.';
    case 'dismiss':
      return 'Dismissed.';
    default:
      return 'This action is unavailable on this target.';
  }
}
