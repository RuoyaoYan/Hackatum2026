import { browserAutoPublisher } from '../BrowserAutoPublisher';
import { REMINDER_TEXT, URGENT_TEXT } from '../integrated/PracticeText';

@Entry
@Component
struct NativePractice {
  @State private urgent: boolean = false;

  onPageShow(): void {
    browserAutoPublisher.setVisible(true);
  }

  onPageHide(): void {
    browserAutoPublisher.setVisible(false);
  }

  aboutToDisappear(): void {
    browserAutoPublisher.setVisible(false);
    browserAutoPublisher.beginNavigation();
  }

  private open(urgent: boolean): void {
    if (this.urgent === urgent) return;
    browserAutoPublisher.beginNavigation();
    this.urgent = urgent;
  }

  @Builder
  passage(urgent: boolean, text: string) {
    Text(text).width('100%').fontSize(18).fontColor('#142D25')
      .onVisibleAreaChange([0.1], (visible: boolean) => {
        if (visible && this.urgent === urgent) {
          browserAutoPublisher.loaded(() => Promise.resolve(text));
        }
      })
  }

  build() {
    Column({ space: 12 }) {
      Text('Synthetic native practice page')
        .fontSize(23).fontWeight(FontWeight.Bold).fontColor('#142D25')
      Row({ space: 8 }) {
        Button('Payment reminder').layoutWeight(1).height(48).onClick(() => this.open(false))
        Button('Urgent notice').layoutWeight(1).height(48).onClick(() => this.open(true))
      }.width('100%')
      Scroll() {
        if (this.urgent) {
          this.passage(true, URGENT_TEXT)
        } else {
          this.passage(false, REMINDER_TEXT)
        }
      }.width('100%').layoutWeight(1)
    }.width('100%').height('100%').padding(16)
      .alignItems(HorizontalAlign.Start).backgroundColor('#F5F8F6')
  }
}
