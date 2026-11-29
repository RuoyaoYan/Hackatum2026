import { WarningDecision, WarningGuidance, cardTitle, cardMessage, choiceLabel } from './CardCopy'

// Mount one card per incident. The platform host owns input readiness and teardown.
@Component
export struct WarningCard {
  title: string = ''
  @Prop message: string = ''
  first: string = ''
  second: string = ''
  onChoice: (index: number) => void = () => {}
  onVisibility: (bothVisible: boolean) => void = () => {}
  onLost: () => void = () => {}
  private firstVisible: boolean = false
  private secondVisible: boolean = false

  aboutToDisappear(): void { this.onLost() }

  @Builder
  action(label: string, index: number) {
    Button({ type: ButtonType.Normal }) {
      Text(label).fontSize(22).fontWeight(FontWeight.Medium).fontColor(Color.White)
        .textAlign(TextAlign.Center).padding(12)
    }
    .width('100%').constraintSize({ minHeight: 56 }).borderRadius(12)
    .backgroundColor(index === 0 ? '#154C40' : '#344052')
    .accessibilityText(label).focusable(true)
    .onVisibleAreaChange([0, 1], (visible: boolean, ratio: number) => {
      if (index === 0) this.firstVisible = visible && ratio >= 1
      else this.secondVisible = visible && ratio >= 1
      this.onVisibility(this.firstVisible && this.secondVisible)
    })
    .onClick(() => this.onChoice(index))
  }

  build() {
    Column({ space: 10 }) {
      Text(this.title).fontSize(26).fontWeight(FontWeight.Bold).fontColor('#18291F')
      Text(this.message).fontSize(20).fontColor('#18291F')
      this.action(this.first, 0)
      this.action(this.second, 1)
    }.width('100%').padding(16).backgroundColor(Color.White).borderRadius(16)
  }
}

// The host mounts a new instance for every (feature, incidentId, generation).
@Component
export struct DecisionCard {
  decision: WarningDecision = {
    version: 1, kind: 'quiet', feature: 'wifi', incidentId: 'idle', generation: 0, mode: 'none', choices: []
  }
  @Prop @Watch('updateReadiness') hostAcceptsInput: boolean = false
  guidance?: WarningGuidance
  onOperable: (decision: WarningDecision) => void = () => {}
  onChoice: (decision: WarningDecision, choice: string) => void = () => {}
  onLost: (decision: WarningDecision) => void = () => {}
  @State private visibleControls: boolean = false
  private acknowledged: boolean = false
  private finished: boolean = false

  private updateReadiness(): void {
    if (this.finished) return
    if (this.visibleControls && this.hostAcceptsInput) {
      if (!this.acknowledged) {
        this.acknowledged = true
        this.onOperable(this.decision)
      }
    } else if (this.acknowledged) {
      this.finish()
    }
  }

  private finish(): void {
    if (this.finished) return
    this.finished = true
    this.onLost(this.decision)
  }

  aboutToDisappear(): void { this.finish() }

  build() {
    if (this.decision.version === 1 && this.decision.kind === 'warning' &&
      this.decision.choices.length === 2 && cardTitle(this.decision.feature) &&
      choiceLabel(this.decision.choices[0]) && choiceLabel(this.decision.choices[1])) {
      WarningCard({
        title: cardTitle(this.decision.feature), message: this.guidance?.message ?? cardMessage(this.decision.feature),
        first: this.guidance?.firstLabel ?? choiceLabel(this.decision.choices[0]), second: this.guidance?.secondLabel ?? choiceLabel(this.decision.choices[1]),
        onVisibility: (both: boolean) => { this.visibleControls = both; this.updateReadiness() },
        onChoice: (index: number) => {
          if (this.finished || !this.hostAcceptsInput) return
          this.finished = true
          this.onChoice(this.decision, this.decision.choices[index])
        },
        onLost: () => this.finish()
      })
    }
  }
}
