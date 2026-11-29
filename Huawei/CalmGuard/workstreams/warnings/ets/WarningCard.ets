import { curves } from '@kit.ArkUI'
import {
  WarningDecision, WarningGuidance, cardTitle, cardMessage, choiceLabel, choiceTone, guidedLabels, suggestedIndex
} from './CardCopy'

// V6 palette (ui-preview/README.md). Green carries dark text to keep contrast for large labels.
const BLUE = '#0A59F7'
const RED = '#E84026'
const GREEN = '#07C160'
const INK = '#18202B'
const BODY = '#586273'
const VERTICAL_INSET = 30
const ENTER_MS = 650
const HALO_DELAY_MS = 250 // after the 650 ms entrance, matching the prototype's 900 ms start
const CARD_SHADOW: ShadowOptions = { radius: 42, offsetY: 14, color: '#3B12233A' }
const SUGGESTED_SHADOW: ShadowOptions = { radius: 10, offsetY: 4, color: '#1818202B' }
const ALERT_SHADOW: ShadowOptions = { radius: 10, offsetY: 4, color: '#38E84026' }
const NO_SHADOW: ShadowOptions = { radius: 0, color: Color.Transparent }

function toneBackground(tone: string): string {
  if (tone === 'blue') return BLUE
  if (tone === 'red') return RED
  if (tone === 'green') return GREEN
  return '#E9EDF2'
}
function toneText(tone: string): string {
  if (tone === 'green') return '#102719'
  if (tone === 'secondary') return '#273448'
  return '#FFFFFF'
}

// Mount one card per incident. The platform host owns input readiness and teardown.
// Visibility is reported only after the entrance has settled, so no timer can start while the
// card is still moving or fading in.
@Component
export struct WarningCard {
  title: string = ''
  @Prop message: string = ''
  first: string = ''
  second: string = ''
  firstTone: string = 'blue'
  secondTone: string = 'secondary'
  // Index of the suggested choice, or -1 for two equal choices.
  @Prop @Watch('updateHalo') suggested: number = -1
  alert: boolean = false
  @Prop note: string = ''
  // Display-only countdown in milliseconds; -1 hides it. The host owns the real deadline.
  @Prop countdownMs: number = -1
  countdownTotalMs: number = 5000
  brandLabel: string = 'CalmGuard'
  onCardArea: (area: Area, insetVp: number) => void = () => {}
  dim: boolean = true
  reduceMotion: boolean = false
  onChoice: (index: number) => void = () => {}
  onVisibility: (bothVisible: boolean) => void = () => {}
  onLost: () => void = () => {}
  @State private cardOpacity: number = 0
  @State private cardOffset: number = 14
  @State private cardScale: number = 0.985
  @State private shadeOpacity: number = 0
  @State private pressed: number = -1
  @State private haloOpacity: number = 0
  @State private haloScale: number = 1
  private firstVisible: boolean = false
  private secondVisible: boolean = false
  private entered: boolean = false
  private gone: boolean = false
  private fallback: number = -1

  aboutToDisappear(): void {
    this.gone = true
    if (this.fallback >= 0) clearTimeout(this.fallback)
    this.onLost()
  }

  private report(): void {
    if (this.gone || !this.entered) return
    this.onVisibility(this.firstVisible && this.secondVisible)
  }

  private settle(): void {
    if (this.gone || this.entered) return
    this.entered = true
    this.cardOpacity = 1
    this.cardOffset = 0
    this.cardScale = 1
    this.shadeOpacity = 1
    this.report()
    this.updateHalo()
  }

  private enter(): void {
    if (this.reduceMotion) { this.settle(); return }
    // onFinish is the normal path; the timeout covers a skipped or interrupted animation.
    this.fallback = setTimeout(() => this.settle(), ENTER_MS + 100)
    this.getUIContext().animateTo({
      duration: ENTER_MS, curve: curves.cubicBezierCurve(0.16, 0.75, 0.25, 1),
      onFinish: () => this.settle()
    }, () => {
      this.cardOpacity = 1
      this.cardOffset = 0
      this.cardScale = 1
      this.shadeOpacity = 1
    })
  }

  // Two gentle 1800 ms pulses around the suggested choice. The button itself never moves.
  private updateHalo(): void {
    if (this.gone || !this.entered || this.reduceMotion || this.suggested < 0) {
      this.haloOpacity = 0
      this.haloScale = 1
      return
    }
    this.getUIContext().keyframeAnimateTo({ delay: HALO_DELAY_MS, iterations: 2 }, [
      { duration: 1, event: () => { this.haloOpacity = 0; this.haloScale = 1 } },
      { duration: 323, curve: Curve.EaseOut, event: () => { this.haloOpacity = 0.26; this.haloScale = 1.02 } },
      { duration: 1116, curve: Curve.EaseOut, event: () => { this.haloOpacity = 0; this.haloScale = 1.08 } },
      { duration: 360, event: () => { this.haloOpacity = 0; this.haloScale = 1.08 } }
    ])
  }

  private setVisible(index: number, visible: boolean): void {
    if (index === 0) this.firstVisible = visible
    else this.secondVisible = visible
    this.report()
  }

  @Builder
  action(label: string, index: number, tone: string) {
    Stack() {
      if (index === this.suggested) {
        // Halo: same shape and semantic color, behind the button, ignored by touch and screen readers.
        Row()
          .width('100%').height(64).borderRadius(32)
          .backgroundColor(toneBackground(tone))
          .opacity(this.pressed === index ? 0 : this.haloOpacity)
          .scale({ x: this.haloScale, y: 1 + (this.haloScale - 1) * 3.5 })
          .hitTestBehavior(HitTestMode.None)
          .accessibilityLevel('no')
      }
      Button({ type: ButtonType.Normal }) {
        Text(label)
          .fontSize(index === this.suggested ? 19 : 18)
          .fontWeight(index === this.suggested ? 700 : 600)
          .fontColor(toneText(tone))
          .textAlign(TextAlign.Center)
          .padding({ left: 12, right: 12, top: 10, bottom: 10 })
      }
      .width('100%')
      .constraintSize({ minHeight: index === this.suggested ? 64 : (this.suggested < 0 ? 58 : 56) })
      .borderRadius(32)
      .backgroundColor(toneBackground(tone))
      .shadow(index !== this.suggested ? NO_SHADOW : (this.alert ? ALERT_SHADOW : SUGGESTED_SHADOW))
      .scale({ x: this.pressed === index ? 0.97 : 1, y: this.pressed === index ? 0.97 : 1 })
      .translate({ y: this.pressed === index ? 2 : 0 })
      .brightness(this.pressed === index ? 0.96 : 1)
      .animation({ duration: this.reduceMotion ? 0 : (this.pressed === index ? 85 : 180), curve: Curve.EaseOut })
      .accessibilityText(label)
      .accessibilityDescription(index === this.suggested ? 'Suggested. You can choose either option.' : '')
      .focusable(true)
      .onTouch((event: TouchEvent) => {
        if (event.type === TouchType.Down) this.pressed = index
        else if (event.type === TouchType.Up || event.type === TouchType.Cancel) this.pressed = -1
      })
      .onClick(() => this.onChoice(index))
    }
    // Suggested: full width. Alternative: 95% width, still large and fully operable.
    .width(index === this.suggested || this.suggested < 0 ? '100%' : '95%')
    // Observe the fixed button slot while the native Button animates on touch.
    .onVisibleAreaChange([0, 1], (visible: boolean, ratio: number) => this.setVisible(index, visible && ratio >= 1))
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      if (this.dim) {
        // 18% dimming, no blur, so the app underneath stays recognizable.
        Column().width('100%').height('100%').backgroundColor('#2E000000')
          .opacity(this.shadeOpacity).hitTestBehavior(HitTestMode.None).accessibilityLevel('no')
      }
      Scroll() {
        Column() {
          Row({ space: 9 }) {
            Text('✓').fontSize(17).fontWeight(700).fontColor(Color.White)
              .width(30).height(30).textAlign(TextAlign.Center).borderRadius(10)
              .backgroundColor(this.alert ? RED : BLUE)
            Text(this.brandLabel).fontSize(14).fontWeight(700).fontColor(this.alert ? RED : BLUE)
          }.accessibilityGroup(true).accessibilityText(this.brandLabel)

          Text(this.title)
            .fontSize(26).fontWeight(600).lineHeight(32)
            .fontColor(this.alert ? '#7C241A' : INK)
            .margin({ top: 22, bottom: 18 })
            .width('100%')
            .focusable(true).defaultFocus(true)

          if (this.note.length > 0) {
            Row({ space: 10 }) {
              Text('👤').fontSize(22).width(44).height(44).textAlign(TextAlign.Center)
                .borderRadius(22).backgroundColor('#EDF2FA').accessibilityLevel('no')
              Text(this.note).fontSize(17).fontColor(INK).layoutWeight(1)
            }.width('100%').margin({ bottom: 16 })
          }

          Text(this.message).fontSize(17).lineHeight(25).fontColor(BODY)
            .width('100%').margin({ bottom: 24 })

          if (this.countdownMs >= 0) {
            Column({ space: 10 }) {
              Row() {
                Text('Call ends in').fontSize(14).fontColor('#526174')
                Blank()
                Text(`${Math.ceil(this.countdownMs / 1000)} s`).fontSize(14).fontWeight(700).fontColor('#526174')
              }.width('100%')
              Progress({ value: this.countdownMs, total: this.countdownTotalMs, type: ProgressType.Linear })
                .width('100%').height(4).color(BLUE).backgroundColor('#E8EDF6')
                .accessibilityLevel('no')
            }.width('100%').margin({ bottom: 18 })
            .accessibilityGroup(true)
            .accessibilityText(`Call ends in ${Math.ceil(this.countdownMs / 1000)} seconds`)
          }

          Blank()

          Column({ space: 12 }) {
            this.action(this.first, 0, this.firstTone)
            this.action(this.second, 1, this.secondTone)
          }.width('100%').alignItems(HorizontalAlign.Center).padding({ top: 8, bottom: 4 })
        }
        .width('100%')
        .constraintSize({ minHeight: 425 })
        .padding({ top: 26, bottom: 26, left: 22, right: 22 })
        .alignItems(HorizontalAlign.Start)
        .backgroundColor(Color.White)
        .borderRadius(28)
        .shadow(CARD_SHADOW)
        .onAreaChange((_old: Area, area: Area) => this.onCardArea(area, VERTICAL_INSET))
      }
      .scrollBar(BarState.Auto)
      .edgeEffect(EdgeEffect.None)
      .width('100%')
      .constraintSize({ maxHeight: '100%' })
      .padding({ left: 18, right: 18, top: VERTICAL_INSET, bottom: VERTICAL_INSET })
      .opacity(this.cardOpacity)
      .translate({ y: this.cardOffset })
      .scale({ x: this.cardScale, y: this.cardScale })
      .onAppear(() => this.enter())
    }
    .width('100%').height('100%')
  }
}

// The host mounts a new instance for every (feature, incidentId, generation).
@Component
export struct DecisionCard {
  // Typed quiet default (API 20 diagnostic 10605999). A quiet decision renders nothing.
  decision: WarningDecision = {
    version: 1, kind: 'quiet', feature: 'wifi', incidentId: 'idle', generation: 0, mode: 'none', choices: []
  }
  @Prop @Watch('updateReadiness') hostAcceptsInput: boolean = false
  guidance?: WarningGuidance
  // Optional host facts for display only. The answered call disarms emphasis and the countdown.
  @Prop @Watch('updateAnswered') answered: boolean = false
  familyLabel: string = ''
  brandLabel: string = 'CalmGuard'
  onCardArea: (area: Area, insetVp: number) => void = () => {}
  dim: boolean = true
  reduceMotion: boolean = false
  onOperable: (decision: WarningDecision) => void = () => {}
  onChoice: (decision: WarningDecision, choice: string) => void = () => {}
  onLost: (decision: WarningDecision) => void = () => {}
  @State private visibleControls: boolean = false
  @State private countdownMs: number = -1
  private acknowledged: boolean = false
  private finished: boolean = false
  private ticker: number = -1

  private updateReadiness(): void {
    if (this.finished) return
    if (this.visibleControls && this.hostAcceptsInput) {
      if (!this.acknowledged) {
        this.acknowledged = true
        this.onOperable(this.decision)
        this.startCountdown()
      }
    } else if (this.acknowledged) {
      this.finish()
    }
  }

  private timed(): boolean {
    return this.decision.feature === 'outgoingCall' && this.decision.mode === 'guardedTimeout' && !this.answered
  }

  // Mirrors the host's five seconds from the same acknowledgment. Display only.
  private startCountdown(): void {
    if (!this.timed()) return
    const start = Date.now()
    this.countdownMs = 5000
    this.ticker = setInterval(() => {
      if (this.finished || !this.timed()) { this.stopCountdown(); return }
      this.countdownMs = Math.max(0, 5000 - (Date.now() - start))
    }, 100)
  }

  private stopCountdown(): void {
    if (this.ticker >= 0) clearInterval(this.ticker)
    this.ticker = -1
    this.countdownMs = -1
  }

  private updateAnswered(): void {
    if (this.answered) this.stopCountdown()
  }

  private finish(): void {
    if (this.finished) return
    this.finished = true
    this.stopCountdown()
    this.onLost(this.decision)
  }

  private suggestion(): number {
    if (this.answered && this.decision.feature === 'outgoingCall') return -1
    return suggestedIndex(this.decision.feature, this.decision.choices)
  }

  aboutToDisappear(): void { this.finish() }

  build() {
    if (this.decision.version === 1 && this.decision.kind === 'warning' &&
      this.decision.choices.length === 2 && cardTitle(this.decision.feature) &&
      choiceLabel(this.decision.choices[0]) && choiceLabel(this.decision.choices[1])) {
      WarningCard({
        title: cardTitle(this.decision.feature),
        message: this.guidance?.message ?? cardMessage(this.decision.feature),
        first: guidedLabels(this.decision.choices, this.guidance)[0],
        second: guidedLabels(this.decision.choices, this.guidance)[1],
        firstTone: choiceTone(this.decision.choices[0]),
        secondTone: choiceTone(this.decision.choices[1]),
        suggested: this.suggestion(),
        alert: this.decision.feature === 'scam',
        note: this.decision.feature === 'familyCallback' && this.familyLabel.length > 0 ?
          `Family contact: ${this.familyLabel}` : '',
        countdownMs: this.countdownMs,
        brandLabel: this.brandLabel,
        onCardArea: (area: Area, insetVp: number) => this.onCardArea(area, insetVp),
        dim: this.dim,
        reduceMotion: this.reduceMotion,
        onVisibility: (both: boolean) => { this.visibleControls = both; this.updateReadiness() },
        onChoice: (index: number) => {
          if (this.finished || !this.acknowledged || !this.hostAcceptsInput) return
          this.finished = true
          this.stopCountdown()
          this.onChoice(this.decision, this.decision.choices[index])
        },
        onLost: () => this.finish()
      })
    }
  }
}
