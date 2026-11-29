import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import contact from '@ohos.contact';
import { enabled, generation } from './ProtectionState';
import { selectedFamily, setSelectedFamily, setUsuallyFaceUp, subscriberNumber, usuallyFaceUp } from './CallOwnerState';

@Component
export struct CallOwnerOptions {
  @Prop feature: string = '';
  @State private faceUp: boolean = false;
  @State private saved: boolean = false;
  @State private numbers: string[] = [];
  @State private message: string = '';
  private visible: boolean = false;
  private ctx(): common.UIAbilityContext { return this.getUIContext().getHostContext() as common.UIAbilityContext; }
  aboutToAppear(): void {
    this.visible = true;
    try {
      this.faceUp = usuallyFaceUp(this.ctx());
      this.saved = selectedFamily(this.ctx());
    } catch { this.message = 'Call preferences unavailable.'; }
  }
  aboutToDisappear(): void { this.visible = false; this.numbers = []; }
  private async pick(): Promise<void> {
    const revision = generation(this.feature);
    this.numbers = [];
    try {
      const permission = await abilityAccessCtrl.createAtManager().requestPermissionsFromUser(this.ctx(), ['ohos.permission.READ_CALL_LOG']);
      if (!this.visible || !enabled(this.feature) || revision !== generation(this.feature)) return;
      if (permission.authResults.length !== 1 || permission.authResults[0] !== 0) {
        this.message = 'Allow call history to confirm missed calls from your selected contact.';
        return;
      }
      const selected = await contact.selectContacts({ isMultiSelect: false });
      if (!this.visible || !enabled(this.feature) || revision !== generation(this.feature)) return;
      if (selected.length !== 1) return;
      this.numbers = (selected[0].phoneNumbers ?? []).map((entry: contact.PhoneNumber): string => entry.phoneNumber)
        .filter((number: string): boolean => !!subscriberNumber(number));
      this.message = this.numbers.length ? 'Choose the number for family callback reminders.' : 'This contact has no supported phone number.';
    } catch { this.message = 'The system contact picker is unavailable.'; }
  }
  private saveNumber(number: string): void {
    if (!this.visible || !enabled(this.feature)) return;
    try {
      setSelectedFamily(this.ctx(), number);
      this.saved = !!number;
      this.message = number ? 'Family number selected.' : 'Family number forgotten.';
    } catch { this.message = 'Could not save the selection.'; }
    this.numbers = [];
  }
  @Builder
  option(label: string, action: () => void) {
    Button(label).width('100%').constraintSize({ minHeight: 56 }).borderRadius(28)
      .backgroundColor('#E9EDF2').fontColor('#273448').fontSize(18).onClick(action)
  }
  build() {
    Column({ space: 8 }) {
      if (this.feature === 'outgoingCall') {
        Text('Is dialing with the phone facing up your usual routine?')
        this.option(this.faceUp ? 'Usually face up, yes' : 'Usually face up, no', () => {
          try { setUsuallyFaceUp(this.ctx(), !this.faceUp); this.faceUp = !this.faceUp; }
          catch { this.message = 'Could not save this choice.'; }
        })
      } else if (this.feature === 'familyCallback') {
        this.option(this.saved ? 'Choose another family contact' : 'Choose family contact', () => { this.pick(); })
        ForEach(this.numbers, (number: string) => {
          this.option(number, () => { this.saveNumber(number); })
        })
        if (this.saved) { this.option('Forget family contact', () => { this.saveNumber(''); }) }
      }
      if (this.message) { Text(this.message) }
    }.width('100%')
  }
}
