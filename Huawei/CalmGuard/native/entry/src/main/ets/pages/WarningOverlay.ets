import { DecisionV1 } from '../integrated/CalmGuardModel';
import { WarningDecision, WarningGuidance } from '../integrated/warnings/CardCopy';
import { DecisionCard } from '../integrated/warnings/WarningCard';
import { warningHost } from '../warning/WarningHost';
import { HOME_GESTURE, PHONE_CALLBACK_GUIDE, PHONE_CONTROLS_GUIDE, WLAN_GUIDE } from '../platform/NativeChoices';
import deviceInfo from '@ohos.deviceInfo';

// The host creates a new window and LocalStorage for every feature, incident and generation.
@Entry({ useSharedStorage: true })
@Component
struct WarningOverlay {
  @LocalStorageProp('warningId') warningId: number = -1;
  @LocalStorageProp('warningFixture') fixture: boolean = true;
  @LocalStorageProp('virtualCall') virtualCall: boolean = false;
  @LocalStorageProp('warningDecision') decision: DecisionV1 = new DecisionV1();
  @LocalStorageProp('hostAcceptsInput') hostAcceptsInput: boolean = false;

  private cardDecision(): WarningDecision {
    return {
      version: this.decision.version, feature: this.decision.feature, kind: this.decision.kind,
      generation: this.decision.generation, incidentId: this.decision.incidentId,
      mode: this.decision.mode, choices: this.decision.choices, reasons: this.decision.reasons
    };
  }

  private guidance(): WarningGuidance | undefined {
    const first = this.decision.choices[0];
    if (first === 'goHome') return { message: HOME_GESTURE, firstLabel: 'Use Home gesture' };
    // The status in CalmGuard can be hidden behind the app underneath this card.
    const oniro = deviceInfo.productModel === 'ohos';
    if (first === 'callBack') {
      return { message: PHONE_CALLBACK_GUIDE, firstLabel: oniro ? "OK, I'll call back" : 'Call back' };
    }
    if (this.decision.choices[1] === 'openCallControls') {
      return { message: PHONE_CONTROLS_GUIDE, firstLabel: 'Keep call',
        secondLabel: oniro ? "I'll end it in Phone" : 'Open call controls' };
    }
    if (this.decision.reasons.includes('familiarWifiWhileOffline')) {
      return { message: 'Your saved Wi-Fi is nearby. In Settings, choose WLAN to connect.', firstLabel: 'Wi-Fi settings' };
    }
    if ((first === 'turnOnWifi' || first === 'useKnownWifi') && deviceInfo.productModel === 'ohos') {
      return { message: WLAN_GUIDE, firstLabel: "I'll open Settings" };
    }
    return undefined;
  }

  build() {
    Stack() {
      DecisionCard({
        decision: this.cardDecision(), hostAcceptsInput: this.hostAcceptsInput,
        guidance: this.guidance(),
        brandLabel: this.fixture ? 'CalmGuard · simulated example' : this.virtualCall ? 'CalmGuard · virtual call' : 'CalmGuard',
        onCardArea: (area: Area, insetVp: number) => {
          const ui = this.getUIContext();
          warningHost.cardArea(this.warningId, {
            left: ui.vp2px(Number(area.globalPosition.x)), top: ui.vp2px(Number(area.globalPosition.y)),
            width: ui.vp2px(Number(area.width)), height: ui.vp2px(Number(area.height))
          }, ui.vp2px(insetVp));
        },
        onOperable: (record: WarningDecision) => warningHost.acknowledge(this.warningId, record),
        onChoice: (record: WarningDecision, choice: string) => warningHost.choose(this.warningId, record, choice),
        onLost: (record: WarningDecision) => warningHost.lost(this.warningId, record)
      })
    }.width('100%').height('100%').backgroundColor(Color.Transparent)
  }
}
