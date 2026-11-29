import { DecisionV1 } from '../integrated/CalmGuardModel';
import { WarningDecision } from '../integrated/warnings/CardCopy';
import { DecisionCard } from '../integrated/warnings/WarningCard';
import { warningHost } from '../warning/WarningHost';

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
      mode: this.decision.mode, choices: this.decision.choices
    };
  }

  build() {
    Scroll() {
      Column() {
        Text(this.fixture ? 'CalmGuard · simulated example' : this.virtualCall ? 'CalmGuard · virtual call' : 'CalmGuard')
          .fontSize(16)
          .fontColor('#345347')
          .padding(4)
        DecisionCard({
          decision: this.cardDecision(), hostAcceptsInput: this.hostAcceptsInput,
          onOperable: (record: WarningDecision) => warningHost.acknowledge(this.warningId, record),
          onChoice: (record: WarningDecision, choice: string) => warningHost.choose(this.warningId, record, choice),
          onLost: (record: WarningDecision) => warningHost.lost(this.warningId, record)
        })
      }
      .width('100%')
    }
    .width('100%')
    .height('100%')
    .backgroundColor(Color.White)
  }
}
