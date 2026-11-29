@Entry
@Component
struct Index {
  build() {
    Column({ space: 12 }) {
      Text('CalmGuard')
        .fontSize(32)
        .fontWeight(FontWeight.Bold)
        .fontColor('#142D25')
      Text('Development build. Protections are off.')
        .fontSize(18)
        .fontColor('#314D43')
        .textAlign(TextAlign.Center)
    }
    .width('100%')
    .height('100%')
    .padding(24)
    .justifyContent(FlexAlign.Center)
    .backgroundColor('#F5F8F6')
  }
}
