import { common } from '@kit.AbilityKit';
import { enabled, generation } from '../platform/ProtectionState';
import { navigationSignals } from '../platform/NavigationSignals';
import { attachTextPage, checkManualText, deliverSharedText, detachTextPage, TextOffer, TEXT_LIMIT } from '../platform/ManualTextCheck';
import { warningHost } from '../warning/WarningHost';

@Entry
@Component
struct CheckText {
  @State private text: string = '';
  @State private on: boolean = false;
  @State private message: string = '';
  @State private busy: boolean = false;
  @StorageLink('ivonnetStatus') private ivonnetStatus: string = '';
  private checkSerial: number = 0;
  private wipe = (): void => {
    this.checkSerial++;
    this.busy = false;
    this.on = enabled('scam');
    this.text = '';
    this.message = '';
  };

  private receiveShare = (offer: TextOffer): void => {
    this.checkSerial++;
    this.busy = false;
    this.text = offer.text;
    this.message = offer.text.length > 0 ? 'Shared text is ready. Review it and tap Check this text.' :
      'This share had no supported plain text. Paste a passage below.';
  };

  onPageShow(): void {
    navigationSignals.open('text');
    this.on = enabled('scam');
    attachTextPage(this.wipe, this.receiveShare);
    deliverSharedText();
  }

  onPageHide(): void {
    this.wipe();
    detachTextPage(this.wipe);
  }

  aboutToDisappear(): void {
    this.wipe();
    detachTextPage(this.wipe);
  }

  onBackPress(): boolean {
    navigationSignals.back();
    return false;
  }

  private async check(): Promise<void> {
    if (this.busy) return;
    this.on = enabled('scam');
    if (!this.on) {
      this.wipe();
      return;
    }
    const serial = ++this.checkSerial;
    const consent = generation('scam');
    const current = (): boolean => serial === this.checkSerial && enabled('scam') && generation('scam') === consent;
    this.busy = true;
    this.message = 'Checking this message…';
    AppStorage.setOrCreate('ivonnetStatus', '');
    try {
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
      const pending = checkManualText(context, this.text, current);
      this.text = '';
      const decision = await pending;
      if (!current()) return;
      if (!decision) {
        this.message = 'Include at least 12 letters in a passage of up to 4,096 characters.';
        return;
      }
      if (decision.kind === 'quiet') {
        this.message = 'No matching combination of warning signs found in this text. The message could still be unsafe.';
        return;
      }
      this.message = 'Several warning signs matched. Verify the request through a contact method you already know.';
      warningHost.presentDecision(context, decision, false, current, async (choice: string): Promise<string> => {
        return choice === 'verifySeparately' ? 'Use a known number or the organisation’s official app to check the request.' :
          'Text warning dismissed.';
      });
    } catch {
      if (current()) this.message = 'The check could not finish. The text was cleared.';
    } finally {
      if (serial === this.checkSerial) this.busy = false;
    }
  }

  build() {
    Scroll() {
      Column({ space: 16 }) {
        Text('Check a message')
          .fontSize(30).fontWeight(FontWeight.Bold).fontColor('#142D25')
        if (this.on) {
          Text('Paste or share an English or German passage. Tap Check this text to look for urgency, requests for credentials and unusual payment instructions. The check runs on this device.')
            .fontSize(17).fontColor('#314D43')
          TextArea({ text: this.text, placeholder: 'Message to check' })
            .width('100%').height(128).fontSize(18)
            .enableAutoFill(false)
            .maxLength(TEXT_LIMIT)
            .onChange((value: string) => { this.text = enabled('scam') ? value : ''; })
          Button('Check this text')
            .width('100%').height(48).backgroundColor('#17674D')
            .enabled(!this.busy && this.text.trim().length >= 12)
            .onClick(() => this.check())
        } else {
          Text('Scam checks are off. Turn them on in protection settings, then paste or share the passage again.')
            .fontSize(17).fontColor('#314D43')
          Button('Open protection settings')
            .width('100%').height(48)
            .onClick(() => { this.getUIContext().getRouter().pushUrl({ url: 'pages/FeatureChecks' }); })
        }
        if (this.message.length > 0) {
          Text(this.message).width('100%').fontSize(17).fontColor('#314D43')
        }
        if (this.ivonnetStatus.length > 0) {
          Text(this.ivonnetStatus).width('100%').fontSize(16).fontColor('#314D43')
        }
      }.width('100%').padding(24).alignItems(HorizontalAlign.Start)
    }.width('100%').height('100%').backgroundColor('#F5F8F6')
  }
}
