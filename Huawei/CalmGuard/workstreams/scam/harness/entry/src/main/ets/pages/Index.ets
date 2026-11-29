import { BusinessError, commonEventManager } from '@kit.BasicServicesKit';
import { CHECK_EVENT } from '../common/Events';
import { SAFE_NEXT_STEP } from '../scam/ScamCheck';

@Entry
@Component
struct Index {
  @StorageLink('scamHeadline') headline: string = 'No screen checked yet.';
  @StorageLink('scamDetail') detail: string = '';
  @State status: string = 'Tap the button, then switch to the screen you want to check.';

  build() {
    Column({ space: 20 }) {
      Text('Check this screen')
        .fontSize(30)
        .fontWeight(FontWeight.Bold)
      Text(this.status)
        .fontSize(20)
      Button('Check the next screen in 3 seconds')
        .fontSize(22)
        .height(72)
        .width('100%')
        .onClick(() => {
          this.status = 'Switch to the screen now. Checking in 3 seconds.';
          setTimeout(() => {
            commonEventManager.publish(CHECK_EVENT, (err: BusinessError) => {
              this.status = err ? 'The check could not start (' + err.code + ').' : 'Checked. The result is below.';
            });
          }, 3000);
        })
      Text(this.headline)
        .fontSize(24)
        .fontWeight(FontWeight.Medium)
      Text(SAFE_NEXT_STEP)
        .fontSize(20)
      Text(this.detail)
        .fontSize(14)
        .fontColor('#555555')
    }
    .padding(24)
    .width('100%')
    .height('100%')
  }
}
