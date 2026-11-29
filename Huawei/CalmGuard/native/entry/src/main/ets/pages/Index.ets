import { common } from '@kit.AbilityKit';
import { warningHost } from '../warning/WarningHost';
import { enabled, setProtectionEnabled } from '../platform/ProtectionState';
import { ownerProtectionChanged } from '../platform/OwnerModel';
import { SavedWifiAnchor } from '../platform/SavedWifiAnchor';
import { navigationSignals } from '../platform/NavigationSignals';

@Entry
@Component
struct Index {
  @StorageLink('wifiEnabled') checksEnabled: boolean = false;
  @StorageLink('wifiBusy') busy: boolean = false;
  @StorageLink('wifiStatus') status: string = 'Development build. Protections are off.';

  onPageShow(): void {
    navigationSignals.open('wifi');
  }

  onBackPress(): boolean {
    navigationSignals.back();
    return false;
  }

  private toggle(): void {
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    setProtectionEnabled(context, 'wifi', !enabled('wifi'));
    ownerProtectionChanged('wifi');
    warningHost.setEnabled(enabled('wifi'));
  }

  private check(fixture: boolean): void {
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    warningHost.check(context, fixture);
  }

  private place(operation: string): void {
    const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
    warningHost.changePlace(context, operation);
  }

  build() {
    Scroll() {
      Column({ space: 14 }) {
        Text('CalmGuard')
          .fontSize(32)
          .fontWeight(FontWeight.Bold)
          .fontColor('#142D25')
        Text('Wi-Fi protection · development build')
          .fontSize(18)
          .fontColor('#314D43')
        Button(this.checksEnabled ? 'Disable Wi-Fi checks' : 'Enable Wi-Fi checks')
          .width('100%')
          .height(48)
          .backgroundColor('#17674D')
          .onClick(() => this.toggle())
        if (this.checksEnabled) {
          Text('Save a visit while connected to Wi-Fi at one place you choose. After two separate visits around this time of day, check here while using mobile data.')
            .fontSize(16)
            .fontColor('#314D43')
          Button('Check at my saved place')
            .width('100%')
            .height(48)
            .enabled(!this.busy)
            .onClick(() => this.check(false))
          Button('Save this Wi-Fi visit')
            .width('100%')
            .height(48)
            .enabled(!this.busy)
            .onClick(() => this.place('save'))
          Button('I left my saved place')
            .width('100%')
            .height(48)
            .enabled(!this.busy)
            .onClick(() => this.place('leave'))
          Button('Forget saved place')
            .width('100%')
            .height(48)
            .enabled(!this.busy)
            .onClick(() => this.place('forget'))
          SavedWifiAnchor()
          Button('Show demo over Settings')
            .width('100%')
            .height(48)
            .enabled(!this.busy)
            .onClick(() => this.check(true))
        }
        Text(this.status)
          .width('100%')
          .fontSize(17)
          .fontColor('#314D43')
      }
      .width('100%')
      .padding(24)
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#F5F8F6')
  }
}
