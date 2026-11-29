import { systemDateTime } from '@kit.BasicServicesKit'
import { CallPreview } from './CallPreview'
import { WarningCard } from './WarningCard'
import { ProtectionSettings } from './ProtectionSettings'

// Private preview keys. Platform supplies owner settings and the real model reset at integration.
PersistentStorage.persistProp('warningPreviewSwitches', '00000')
PersistentStorage.persistProp('warningPreviewCorrections', 0)

@Entry
@Component
struct WarningPreview {
  @StorageLink('warningPreviewSwitches') switches: string = '00000'
  @StorageLink('warningPreviewCorrections') corrections: number = 0
  @State cards: number[] = []
  @State message: string = ''
  @State connected: boolean = false
  @State askForFeedback: boolean = false
  @State countdownMs: number = -1
  private call: CallPreview = new CallPreview()
  private timer: number = -1
  private ticker: number = -1
  private foreground: boolean = false

  private now(): number { return systemDateTime.getUptime(systemDateTime.TimeType.STARTUP) }

  // Display only; CallPreview owns the deadline. Hidden until the controls are operable.
  private refreshCountdown(): void {
    const left = this.call.remaining(this.now())
    this.countdownMs = this.call.visible && !this.call.answered && left >= 0 ? left : -1
    if (this.countdownMs >= 0 && this.ticker < 0) {
      this.ticker = setInterval(() => this.refreshCountdown(), 100)
    } else if (this.countdownMs < 0 && this.ticker >= 0) {
      clearInterval(this.ticker)
      this.ticker = -1
    }
  }

  private sync(): void {
    if (this.timer >= 0) clearTimeout(this.timer)
    this.timer = -1
    this.connected = this.call.answered
    this.refreshCountdown()
    if (!this.call.visible) {
      this.cards = []
      this.message = this.call.result
      this.askForFeedback = this.call.result.startsWith('Simulated call')
      return
    }
    const id = this.call.incident
    const delay = this.call.remaining(this.now())
    if (delay >= 0) {
      this.timer = setTimeout(() => {
        if (this.call.incident !== id || !this.call.visible) return
        this.call.expire(id, this.now())
        this.sync()
      }, delay)
    }
  }

  private lost(id: number): void {
    if (id !== this.call.incident || !this.call.visible) return
    this.call.close(id, 'Warning closed.')
    this.sync()
  }

  onPageShow(): void { this.foreground = true }
  onPageHide(): void {
    this.foreground = false
    this.lost(this.call.incident)
  }
  aboutToDisappear(): void { this.lost(this.call.incident) }

  build() {
    Stack({ alignContent: Alignment.Top }) {
      Scroll() {
        Column({ space: 16 }) {
          Text('CalmGuard · app-local preview').fontSize(24).fontWeight(600).fontColor('#18202B')
          Text('Simulated only. No call is placed or ended, and system settings are not changed.')
            .fontSize(16).fontColor('#586273')
          Button('Simulate accidental call').enabled(this.switches.charAt(0) === '1')
            .width('100%').constraintSize({ minHeight: 56 }).fontSize(18).fontWeight(600)
            .backgroundColor('#0A59F7').borderRadius(28)
            .onClick(() => {
              this.call.show()
              this.message = ''
              this.askForFeedback = false
              this.cards = [this.call.incident]
              this.sync()
            })
          if (this.message.length > 0) { Text(this.message).fontSize(18).fontColor('#18202B') }
          if (this.askForFeedback) {
            Text('Was the accidental-call warning helpful?').fontSize(20)
            Button('Yes, it was helpful').width('100%').constraintSize({ minHeight: 52 })
              .fontColor('#0A59F7').backgroundColor(Color.White).borderRadius(26)
              .onClick(() => {
                this.corrections = Math.min(5, this.corrections + 1)
                this.askForFeedback = false
              })
            Button('No, I meant to call').width('100%').constraintSize({ minHeight: 52 })
              .fontColor('#0A59F7').backgroundColor(Color.White).borderRadius(26)
              .onClick(() => {
                this.corrections = Math.max(-5, this.corrections - 1)
                this.askForFeedback = false
              })
          }
          ProtectionSettings({
            enabled: this.switches.split('').map((bit: string) => bit === '1'),
            onToggle: (index: number, enabled: boolean) => {
              this.switches = this.switches.slice(0, index) + (enabled ? '1' : '0') + this.switches.slice(index + 1)
              if (index === 0 && !enabled) this.lost(this.call.incident)
            },
            onReset: () => {
              this.corrections = 0
              this.askForFeedback = false
              this.message = 'Preview learning reset. Your settings are saved.'
            }
          })
        }.width('100%').padding(16).alignItems(HorizontalAlign.Start)
      }.width('100%').height('100%')

      ForEach(this.cards, (id: number) => {
        WarningCard({
          title: 'Did you mean to call?',
          message: this.connected ? 'Answered. The simulated call stays connected.' :
            'This simulated call ends in five seconds unless you keep it or it is answered.',
          first: 'Keep call', second: 'End call', firstTone: 'green', secondTone: 'red',
          // Ending is suggested only while unanswered; afterwards both choices are equal.
          suggested: this.connected ? -1 : 1,
          countdownMs: this.countdownMs,
          onVisibility: (visible: boolean) => {
            if (id !== this.call.incident || !this.call.visible) return
            this.call.readiness(id, visible, this.foreground, this.now())
            this.sync()
          },
          onChoice: (index: number) => { this.call.choose(id, index === 0); this.sync() },
          onLost: () => this.lost(id)
        })
        Button('Simulate answer').enabled(!this.connected)
          .fontSize(16).fontColor('#273448').backgroundColor('#E9EDF2').margin({ top: 12 })
          .onClick(() => { this.call.answer(id); this.sync() })
      }, (id: number) => id.toString())
    }.width('100%').height('100%').backgroundColor('#F5F6F8')
  }
}
