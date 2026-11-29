// Settings values belong to the host. Emit a single requested change per gesture.
@Component
export struct ProtectionSettings {
  @Prop enabled: boolean[] = [false, false, false, false, false]
  onToggle: (index: number, enabled: boolean) => void = () => {}
  onReset: () => void = () => {}
  private labels: string[] = ['Accidental outgoing calls', 'Familiar Wi-Fi', 'Navigation help',
    'Scam warnings', 'Family call-back']

  build() {
    Column({ space: 4 }) {
      Text('Protection settings').fontSize(24).fontWeight(600).fontColor('#18202B')
        .margin({ bottom: 8 })
      ForEach(this.labels, (label: string, index: number) => {
        Row({ space: 12 }) {
          Text(label).fontSize(20).fontColor('#18202B').layoutWeight(1)
          Toggle({ type: ToggleType.Switch, isOn: this.enabled[index] })
            .selectedColor('#0A59F7')
            .accessibilityText(label).onChange((value: boolean) => this.onToggle(index, value))
        }.width('100%').constraintSize({ minHeight: 56 })
      }, (label: string) => label)
      Button('Reset learning').fontSize(18).fontWeight(600).fontColor('#273448')
        .backgroundColor('#E9EDF2').borderRadius(28)
        .width('100%').constraintSize({ minHeight: 56 }).margin({ top: 12 })
        .accessibilityDescription('Clear learned patterns and keep your protection settings.')
        .onClick(() => this.onReset())
      Text('Reset learning keeps your switches and saved setup.').fontSize(15).fontColor('#586273')
    }.width('100%').padding(20).backgroundColor(Color.White).borderRadius(24)
  }
}
