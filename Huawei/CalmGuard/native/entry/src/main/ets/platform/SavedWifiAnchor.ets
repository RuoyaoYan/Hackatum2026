import { common } from '@kit.AbilityKit';
import { enabled } from './ProtectionState';
import { forgetAccessPoint, rememberAccessPoint } from './WifiAnchor';

@Component
export struct SavedWifiAnchor {
  @State private result: string = '';

  private change(remember: boolean): void {
    if (!enabled('wifi')) return;
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    try {
      this.result = remember ? rememberAccessPoint(context) : forgetAccessPoint(context);
    } catch {
      this.result = 'The access point could not be read or saved on this device.';
    }
  }

  build() {
    Column({ space: 8 }) {
      Text('Remember the connected access point at your chosen place. CalmGuard can offer Wi-Fi settings when it sees this access point nearby while you use mobile data or the emulator is offline.')
        .fontSize(16).width('100%')
      Button('Remember connected Wi-Fi').width('100%').constraintSize({ minHeight: 56 }).borderRadius(28)
        .fontSize(18).fontColor(Color.White).backgroundColor('#0A59F7').onClick(() => this.change(true))
      Button('Forget remembered Wi-Fi').width('100%').constraintSize({ minHeight: 56 }).borderRadius(28)
        .fontSize(18).fontColor('#273448').backgroundColor('#E9EDF2').onClick(() => this.change(false))
      if (this.result.length > 0) { Text(this.result).fontSize(16).width('100%') }
    }.width('100%')
  }
}
