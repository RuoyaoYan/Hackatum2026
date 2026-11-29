import { common } from '@kit.AbilityKit';
import { features, enabled, generation, setProtectionEnabled } from '../platform/ProtectionState';
import { navigationSignals } from '../platform/NavigationSignals';
import { example, navigationLoop } from '../platform/FeatureChecks';
import { giveFeedback, ownerProtectionChanged, resetOwnerLearning } from '../platform/OwnerModel';
import { beginCallCheck, endCallCheck } from '../platform/CallChecks';
import { FamilyCallRecovery } from '../platform/FamilyCallCheck';
import { resetWifiLearning } from '../platform/WifiCheck';
import { clearSharedText } from '../platform/ManualTextCheck';
import { openAccessibilitySettings } from '../platform/NativeChoices';
import { warningHost } from '../warning/WarningHost';

const titles: string[] = ['Accidental calls', 'Familiar Wi-Fi', 'Navigation help', 'Scam warnings', 'Family callback'];
const descriptions: string[] = [
  'Check for an unintended outgoing call. The live lab check uses the reserved emulator number and two pocket sensors.',
  'Remember Wi-Fi visits at a place you choose and get help returning to Wi-Fi.',
  'CalmGuard can offer Home after two Back actions and a repeated page cycle within CalmGuard.',
  'Check text you share or paste. Automatic warnings in the practice browser also require CalmGuard browser protection in system Accessibility settings.',
  'Offer a callback after an accidental decline. Live checks require proof that you declined the selected family call.'
];
const positive: string[] = ['Pocket call', 'Usual Wi-Fi visit', 'Repeated navigation', 'Suspicious request', 'Mistaken decline'];
const negative: string[] = ['Emergency number', 'Already reconnecting', 'Reading slowly', 'Ordinary notice', 'Remote hang-up'];

@Entry
@Component
struct FeatureChecks {
  @State selected: number = -1;
  @State flags: boolean[] = [false, false, false, false, false];
  @State faceUpRoutine: boolean = false;
  @StorageLink('warningStatus') result: string = '';
  @StorageLink('canRateWarning') mayRate: boolean = false;
  @StorageLink('ivonnetStatus') ivonnetStatus: string = '';
  private revision: number = 0;

  private ctx(): common.UIAbilityContext {
    return this.getUIContext().getHostContext() as common.UIAbilityContext;
  }

  onPageShow(): void {
    this.flags = features.map((f: string): boolean => enabled(f));
    this.visit();
  }

  onPageHide(): void { this.revision++; }

  private visit(): void {
    const revision = ++this.revision;
    navigationSignals.open(this.selected < 0 ? 'home' : 'feature-' + this.selected);
    if (navigationSignals.takeLoop()) {
      navigationLoop(this.ctx(), () => this.revision === revision)
        .catch(() => { this.result = 'Navigation help is unavailable.'; });
    }
  }

  private select(index: number): void {
    this.selected = index;
    this.result = '';
    this.visit();
  }

  onBackPress(): boolean {
    navigationSignals.back();
    if (this.selected < 0) return false;
    this.select(-1);
    return true;
  }

  private toggle(): void {
    const feature = features[this.selected];
    const next = !enabled(feature);
    try {
      setProtectionEnabled(this.ctx(), feature, next);
      ownerProtectionChanged(feature);
      if (feature === 'wifi') warningHost.setEnabled(next);
      if (!next) {
        warningHost.disableFeature(feature);
        if (feature === 'stuck') navigationSignals.reset();
        if (feature === 'scam') clearSharedText();
        if (feature === 'outgoingCall' || feature === 'familyCallback') endCallCheck(feature);
      }
      this.result = next ? 'Protection enabled.' : 'Protection disabled.';
    } catch {
      this.result = 'Could not save this setting.';
    }
    this.flags = features.map((f: string): boolean => enabled(f));
  }

  private replay(quiet: boolean): void {
    const revision = ++this.revision;
    AppStorage.setOrCreate('ivonnetStatus', '');
    example(this.ctx(), features[this.selected], quiet, () => this.revision === revision)
      .catch(() => { this.result = 'This example could not be checked.'; });
  }

  private listen(): void {
    const f = features[this.selected];
    const g = generation(f);
    beginCallCheck(this.ctx(), f, g, (): boolean => enabled(f) && generation(f) === g,
      (message: string): void => { this.result = message; }, this.faceUpRoutine);
  }

  private resetLearning(): void {
    try {
      resetWifiLearning(this.ctx());
      resetOwnerLearning();
      navigationSignals.reset();
      this.result = 'Learning reset. Your saved place and protection settings were kept.';
    } catch {
      this.result = 'Could not reset learning.';
    }
  }

  private rate(correct: boolean): void {
    try {
      this.result = giveFeedback(correct) ? 'Your answer was saved on this device.' : 'That warning has expired.';
    } catch {
      this.result = 'Could not save your answer.';
    }
  }

  @Builder
  control(label: string, action: () => void, primary: boolean = false) {
    Button(label).width('100%').constraintSize({ minHeight: 48 })
      .fontSize(18).fontColor(primary ? Color.White : '#173A30')
      .backgroundColor(primary ? '#175D48' : '#DFEBE6')
      .onClick(action)
  }

  build() {
    Scroll() {
      Column({ space: 12 }) {
        if (this.selected < 0) {
          Text('CalmGuard').fontSize(34).fontWeight(FontWeight.Bold).fontColor('#173A30')
          Text('Your protections').fontSize(22).fontColor('#293E36')
          ForEach(this.flags, (on: boolean, i: number) => {
            this.control(titles[i] + (on ? ' · On' : ' · Off'), () => this.select(i))
          }, (on: boolean, i: number): string => features[i] + (on ? '-on' : '-off'))
          this.control('Reset learning', () => this.resetLearning())
        } else {
          this.control('All protections', () => { navigationSignals.back(); this.select(-1); })
          Text(titles[this.selected]).fontSize(29).fontWeight(FontWeight.Bold).fontColor('#173A30')
          Text(descriptions[this.selected]).fontSize(17).fontColor('#293E36')
          if (this.flags[this.selected]) {
            this.control('Turn protection off', () => this.toggle(), true)
          } else {
            this.control('Turn protection on', () => this.toggle(), true)
          }
          if (this.selected === 3) {
            this.control('Open system Accessibility settings', () => {
              openAccessibilitySettings(this.ctx())
                .catch(() => { this.result = 'Open Settings, then Accessibility, and select CalmGuard browser protection.'; });
            })
            this.control('Open practice browser', () => {
              this.ctx().startAbility({ bundleName: 'org.hackatum.calmguard.browserfixture', abilityName: 'EntryAbility' })
                .catch(() => { this.result = 'Install the companion practice browser to try the two sample pages.'; });
            })
          }
          if (this.flags[this.selected]) {
            if (this.selected === 1 || this.selected === 3) {
              this.control(this.selected === 1 ? 'My saved place' : 'Check message text', () => {
                this.getUIContext().getRouter().pushUrl({ url: this.selected === 1 ? 'pages/Index' : 'pages/CheckText' })
                  .catch(() => { this.result = 'Could not open this page.'; });
              })
            }
            if (this.selected === 0 || this.selected === 4) {
              if (this.selected === 4) {
                FamilyCallRecovery()
              }
              if (this.selected === 0) {
                Row({ space: 10 }) {
                  Text('I usually dial with my screen face up').fontSize(17).layoutWeight(1)
                  Toggle({ type: ToggleType.Switch, isOn: this.faceUpRoutine }).accessibilityText('I usually dial face up')
                    .onChange((value: boolean) => { this.faceUpRoutine = value; })
                }
              }
              this.control('Check live call support', () => this.listen())
            }
            Text('Simulated examples').fontSize(17).fontWeight(FontWeight.Medium)
            this.control(positive[this.selected], () => this.replay(false))
            this.control(negative[this.selected], () => this.replay(true))
          }
        }
        if (this.result.length > 0) {
          Text(this.result).fontSize(17).fontColor('#173A30').width('100%')
        }
        if (this.ivonnetStatus.length > 0) {
          Text(this.ivonnetStatus).fontSize(16).fontColor('#173A30').width('100%')
        }
        if (this.mayRate) {
          Text('Was the last prediction right?').fontSize(18).fontColor('#173A30')
          Row({ space: 12 }) {
            Button('Yes').height(48).onClick(() => this.rate(true))
            Button('No').height(48).onClick(() => this.rate(false))
          }
        }
      }.width('100%').padding(20).alignItems(HorizontalAlign.Start)
    }.width('100%').height('100%').backgroundColor('#F4F8F5')
  }
}
