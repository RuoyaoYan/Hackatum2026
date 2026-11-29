import { common } from '@kit.AbilityKit';
import { enabled, features, loadProtections, setProtectionEnabled } from '../platform/ProtectionState';
import { ownerProtectionChanged, resetOwnerLearning } from '../platform/OwnerModel';
import { navigationSignals } from '../platform/NavigationSignals';
import { endCallCheck } from '../platform/CallChecks';
import { clearSharedText } from '../platform/ManualTextCheck';
import { resetWifiLearning } from '../platform/WifiCheck';
import { CallOwnerOptions } from '../platform/CallOwnerOptions';
import { SavedWifiAnchor } from '../platform/SavedWifiAnchor';
import { warningHost } from '../warning/WarningHost';

// Ruoyao's native V6 protections palette.
const BLUE = '#0A59F7';
const INK = '#18202B';
const BODY = '#586273';
const SECONDARY = '#E9EDF2';
const SECONDARY_INK = '#273448';
const SURFACE = '#F6F8FC';

const names: string[] = ['Accidental outgoing calls', 'Familiar Wi-Fi', 'Navigation help',
  'Scam warnings', 'Family callback'];
const details: string[] = [
  'Get a warning when the phone appears to be in your pocket during an outgoing call. You decide whether to end the call.',
  'Remember a Wi-Fi network, then get a reminder when it is nearby and you are disconnected.',
  'Get help going Home after going back through the same pages repeatedly in supported screens.',
  'Check supported browser pages for scam warning signs while background protections are enabled.',
  'Get a reminder after an unanswered incoming call from the family contact you choose.'
];

@Entry
@Component
struct ProtectionSettings {
  @State private flags: boolean[] = [false, false, false, false, false];
  @State private confirmingReset: boolean = false;
  @State private status: string = '';

  onPageShow(): void {
    const before = features.map((feature: string): boolean => enabled(feature));
    try {
      loadProtections(this.context(), true);
      this.flags = features.map((feature: string, index: number): boolean => {
        const value = enabled(feature);
        if (value !== before[index]) ownerProtectionChanged(feature);
        return value;
      });
    } catch {
      this.status = 'Could not read your protection settings. Reopen this page to try again.';
    }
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

  @Builder
  resetButton(label: string, primary: boolean, action: () => void) {
    Button(label)
      .width('100%').constraintSize({ minHeight: 56 })
      .fontSize(18).fontWeight(FontWeight.Medium)
      .fontColor(primary ? Color.White : SECONDARY_INK)
      .backgroundColor(primary ? BLUE : SECONDARY).borderRadius(28)
      .onClick(action)
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('CalmGuard protections')
          .fontSize(26).fontWeight(FontWeight.Medium).fontColor(INK)
          .width('100%')
        Text('Turn each protection on or off. Turning one off closes its warning and cancels pending checks.')
          .fontSize(17).fontColor(BODY)
        ForEach(features, (feature: string, index: number) => {
          Column({ space: 6 }) {
            Row({ space: 12 }) {
              Text(names[index]).fontSize(20).fontWeight(FontWeight.Medium).fontColor(INK).layoutWeight(1)
              Toggle({ type: ToggleType.Switch, isOn: this.flags[index] })
                .height(48).width(60).selectedColor(BLUE).accessibilityText(names[index])
                .accessibilityDescription(details[index]).onChange((value: boolean) => this.change(index, value))
            }.width('100%').constraintSize({ minHeight: 56 })
            Text(details[index]).fontSize(17).fontColor(BODY)
            if (this.flags[index] && (feature === 'outgoingCall' || feature === 'familyCallback')) {
              CallOwnerOptions({ feature: feature })
            }
            if (this.flags[index] && feature === 'wifi') {
              SavedWifiAnchor()
            }
          }.alignItems(HorizontalAlign.Start).width('100%')
          Divider().color(SECONDARY)
        }, (feature: string): string => feature)
        if (this.confirmingReset) {
          Text('Clear all learned patterns? Your switches and saved place will be kept.')
            .fontSize(18).fontColor(INK)
          this.resetButton('Keep learning', true, () => { this.confirmingReset = false; })
          this.resetButton('Clear learned patterns', false, () => this.reset())
        } else {
          this.resetButton('Reset learning', false, () => { this.status = ''; this.confirmingReset = true; })
        }
        if (this.status.length > 0) {
          Text(this.status).fontSize(17).fontColor(INK)
        }
      }
      .alignItems(HorizontalAlign.Start).width('100%').padding(20)
      .backgroundColor(Color.White).borderRadius(24)
    }.width('100%').height('100%').padding(16).backgroundColor(SURFACE)
  }
}
