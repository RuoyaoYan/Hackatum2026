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
  private call: CallPreview = new CallPreview()
  private timer: number = -1
  private foreground: boolean = false

  private now(): number { return systemDateTime.getUptime(systemDateTime.TimeType.STARTUP) }

  private sync(): void {
    if (this.timer >= 0) clearTimeout(this.timer)
    this.timer = -1
    this.connected = this.call.answered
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
    Scroll() {
      Column({ space: 16 }) {
        Text('CalmGuard · app-local preview').fontSize(24).fontWeight(FontWeight.Bold)
        Button('Simulate accidental call').enabled(this.switches.charAt(0) === '1')
          .onClick(() => {
            this.call.show()
            this.message = ''
            this.askForFeedback = false
            this.cards = [this.call.incident]
            this.sync()
          })
        ForEach(this.cards, (id: number) => {
          Column({ space: 8 }) {
            WarningCard({
              title: 'Did you mean to make this call?',
              message: this.connected ? 'The simulated call was answered. It will stay connected.' :
                'This simulated call will end in five seconds unless you keep it or it is answered.',
              first: 'Keep call', second: 'End call',
              onVisibility: (visible: boolean) => {
                if (id !== this.call.incident || !this.call.visible) return
                this.call.readiness(id, visible, this.foreground, this.now())
                this.sync()
              },
              onChoice: (index: number) => { this.call.choose(id, index === 0); this.sync() },
              onLost: () => this.lost(id)
            })
            Button('Simulate answer').enabled(!this.connected)
              .onClick(() => { this.call.answer(id); this.sync() })
          }
        }, (id: number) => id.toString())
        if (this.message.length > 0) { Text(this.message).fontSize(18) }
        if (this.askForFeedback) {
          Text('Was the accidental-call warning helpful?').fontSize(20)
          Button('Yes, it was helpful').onClick(() => {
            this.corrections = Math.min(5, this.corrections + 1)
            this.askForFeedback = false
          })
          Button('No, I meant to call').onClick(() => {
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
      }.width('100%').padding(16)
    }.width('100%').height('100%').backgroundColor('#F5F8F6')
  }
}
