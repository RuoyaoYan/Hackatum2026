import { common } from '@kit.AbilityKit';
import { enabled, features, setProtectionEnabled } from '../platform/ProtectionState';
import { ownerProtectionChanged, resetOwnerLearning } from '../platform/OwnerModel';
import { navigationSignals } from '../platform/NavigationSignals';
import { endCallCheck } from '../platform/CallChecks';
import { clearSharedText } from '../platform/ManualTextCheck';
import { resetWifiLearning } from '../platform/WifiCheck';
import { warningHost } from '../warning/WarningHost';

const names: string[] = ['Accidental outgoing calls', 'Familiar Wi-Fi', 'Navigation help',
  'Scam warnings', 'Family callback'];
const details: string[] = [
  'Try a pocket-call warning with the test number on the emulator. You decide whether to end the call.',
  'Save a place in CalmGuard and check whether to return to Wi-Fi there.',
  'Get help going Home if you repeatedly go back and revisit the same CalmGuard pages.',
  'Check text you share with CalmGuard. Automatic warnings in the practice browser also require the service in system Accessibility settings.',
  'If you accidentally decline a call, open Phone from CalmGuard and choose whom to call back. Automatic decline detection is unavailable.'
];

@Entry
@Component
struct ProtectionSettings {
  @State private flags: boolean[] = [false, false, false, false, false];
  @State private confirmingReset: boolean = false;
  @State private status: string = '';

  onPageShow(): void {
    this.flags = features.map((feature: string): boolean => enabled(feature));
  }

  private context(): common.UIAbilityContext {
    return this.getUIContext().getHostContext() as common.UIAbilityContext;
  }

  private change(index: number, next: boolean): void {
    const feature = features[index];
    if (enabled(feature) === next) return;
    let saved = false;
    try {
      setProtectionEnabled(this.context(), feature, next);
      saved = true;
    } catch {
      this.status = 'Could not save this setting. Please try again.';
    }
    // A failed write can still disable the protection for the current session.
    if (enabled(feature) === next) {
      ownerProtectionChanged(feature);
      if (feature === 'wifi') warningHost.setEnabled(next);
      if (!next) {
        warningHost.disableFeature(feature);
        if (feature === 'stuck') navigationSignals.reset();
        if (feature === 'scam') {
          clearSharedText();
        }
        if (feature === 'outgoingCall' || feature === 'familyCallback') endCallCheck(feature);
      }
    }
    if (saved) this.status = names[index] + (next ? ' on.' : ' off.');
    this.flags = features.map((key: string): boolean => enabled(key));
  }

  private reset(): void {
    this.confirmingReset = false;
    try {
      resetWifiLearning(this.context());
      resetOwnerLearning();
      navigationSignals.reset();
      this.status = 'Learning reset. Your switches and saved place were kept.';
    } catch {
      this.status = 'Could not finish resetting learning. Please try again.';
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('CalmGuard protections').fontSize(30).fontWeight(FontWeight.Bold).fontColor('#173A30')
        Text('Turn each protection on or off. Turning one off closes its warning and cancels pending checks.')
          .fontSize(18).fontColor('#314D43')
        ForEach(features, (feature: string, index: number) => {
          Column({ space: 6 }) {
            Row({ space: 12 }) {
              Text(names[index]).fontSize(21).fontWeight(FontWeight.Medium).fontColor('#173A30').layoutWeight(1)
              Toggle({ type: ToggleType.Switch, isOn: this.flags[index] })
                .height(48).width(60).selectedColor('#175D48').accessibilityText(names[index])
                .accessibilityDescription(details[index]).onChange((value: boolean) => this.change(index, value))
            }.width('100%')
            Text(details[index]).fontSize(17).fontColor('#314D43')
          }.alignItems(HorizontalAlign.Start).width('100%')
          Divider().color('#B9C8BE')
        }, (feature: string): string => feature)
        if (this.confirmingReset) {
          Text('Clear all learned patterns? Your switches and saved place will be kept.')
            .fontSize(18).fontColor('#173A30')
          Button('Keep learning').width('100%').constraintSize({ minHeight: 52 }).fontSize(18)
            .onClick(() => { this.confirmingReset = false; })
          Button('Clear learned patterns').width('100%').constraintSize({ minHeight: 52 }).fontSize(18)
            .onClick(() => this.reset())
        } else {
          Button('Reset learning').width('100%').constraintSize({ minHeight: 52 }).fontSize(18)
            .fontColor('#173A30').backgroundColor('#DFEBE6')
            .onClick(() => { this.status = ''; this.confirmingReset = true; })
        }
        if (this.status.length > 0) {
          Text(this.status).fontSize(17).fontColor('#173A30')
        }
      }.alignItems(HorizontalAlign.Start).width('100%').padding(20)
    }.width('100%').height('100%').backgroundColor('#F4F8F5')
  }
}
