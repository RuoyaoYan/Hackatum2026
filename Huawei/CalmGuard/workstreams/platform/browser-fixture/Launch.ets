import { NATIVE_PRACTICE_AVAILABLE } from '../integrated/PracticeText';

@Entry
@Component
struct Launch {
  build() {
    Column({ space: 16 }) {
      Text('CalmGuard test browser').fontSize(24).fontWeight(FontWeight.Bold)
      Button('Open practice pages')
        .height(56)
        .onClick(() => { this.getUIContext().getRouter().pushUrl({ url: 'pages/Index' }); })
      if (NATIVE_PRACTICE_AVAILABLE) {
        Button('Open native practice pages')
          .height(56)
          .onClick(() => { this.getUIContext().getRouter().pushUrl({ url: 'pages/NativePractice' }); })
      }
    }.width('100%').height('100%').justifyContent(FlexAlign.Center)
      .backgroundColor('#F5F8F6')
  }
}
