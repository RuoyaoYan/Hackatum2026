import { common } from '@kit.AbilityKit';
import { openPhone } from './NativeChoices';
import { enabled, generation } from './ProtectionState';

@Component
export struct FamilyCallRecovery {
  @State private confirming: boolean = false;
  @State private busy: boolean = false;
  @State private message: string = '';
  private consentGeneration: number = -1;

  aboutToDisappear(): void {
    this.consentGeneration = -1;
    this.confirming = false;
    this.message = '';
  }

  private async showPhone(): Promise<void> {
    if (!this.confirming || this.busy || !enabled('familyCallback') ||
        this.consentGeneration !== generation('familyCallback')) return;
    this.confirming = false;
    this.busy = true;
    try {
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
      await openPhone(context);
      this.message = 'Phone requested. Choose the person in your recent calls.';
    } catch {
      this.message = 'Open the Phone app and choose the person in your recent calls.';
    } finally {
      this.busy = false;
    }
  }

  build() {
    Column({ space: 8 }) {
      if (this.confirming) {
        Text('Open Phone to choose your family contact from recent calls. You decide whether to call.')
          .fontSize(17).fontColor('#314D43')
        Button('Open Phone').width('100%').height(48)
          .onClick(() => { this.showPhone(); })
        Button('Cancel').width('100%').height(48)
          .onClick(() => { this.confirming = false; })
      } else {
        Button('I accidentally declined a family call').width('100%').height(52)
          .enabled(!this.busy)
          .onClick(() => {
            if (!enabled('familyCallback')) return;
            this.message = '';
            this.consentGeneration = generation('familyCallback');
            this.confirming = true;
          })
        if (this.message.length > 0) {
          Text(this.message).fontSize(16).fontColor('#314D43')
        }
      }
    }.width('100%').alignItems(HorizontalAlign.Start)
  }
}
