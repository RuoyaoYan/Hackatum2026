// Settings values belong to the host. Emit a single requested change per gesture.
@Component
export struct ProtectionSettings {
  @Prop enabled: boolean[] = [false, false, false, false, false]
  onToggle: (index: number, enabled: boolean) => void = () => {}
  onReset: () => void = () => {}
  private labels: string[] = ['Accidental outgoing calls', 'Familiar Wi-Fi', 'Navigation help',
    'Scam warnings', 'Family call-back']

  build() {
    Column({ space: 8 }) {
      Text('Protection settings').fontSize(24).fontWeight(FontWeight.Bold)
      ForEach(this.labels, (label: string, index: number) => {
        Row({ space: 12 }) {
          Text(label).fontSize(20).layoutWeight(1)
          Toggle({ type: ToggleType.Switch, isOn: this.enabled[index] })
            .accessibilityText(label).onChange((value: boolean) => this.onToggle(index, value))
        }.width('100%').constraintSize({ minHeight: 52 })
      }, (label: string) => label)
      Button('Reset learning').fontSize(20).width('100%').constraintSize({ minHeight: 56 })
        .accessibilityDescription('Clear learned patterns and keep your protection settings.')
        .onClick(() => this.onReset())
    }.width('100%').padding(12)
  }
}
