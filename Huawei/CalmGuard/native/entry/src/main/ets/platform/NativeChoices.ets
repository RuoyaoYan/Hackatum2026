import { common } from '@kit.AbilityKit';
import { display, window } from '@kit.ArkUI';

export async function openPhone(context: common.UIAbilityContext): Promise<string> {
  try {
    await context.startAbility({ action: 'ohos.want.action.dial' });
  } catch {
    // The Oniro OEM Contacts package exports its Phone UI without a tel: skill.
    await context.startAbility({ bundleName: 'com.ohos.contacts', abilityName: 'com.ohos.contacts.MainAbility' });
  }
  return 'Opened Phone. Choose the contact or call controls there.';
}

export async function userChoice(context: common.UIAbilityContext, choice: string): Promise<string> {
  switch (choice) {
    case 'turnOnWifi':
    case 'useKnownWifi':
      await context.startAbility({ action: 'action.settings.external_wifi' });
      return 'Opened Wi-Fi settings.';
    case 'goHome':
      await window.minimizeAll(display.getDefaultDisplaySync().id);
      return 'Returned to Home.';
    case 'openCallControls':
    case 'callBack':
      return openPhone(context);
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
