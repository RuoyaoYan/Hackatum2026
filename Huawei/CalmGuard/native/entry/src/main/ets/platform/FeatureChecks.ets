import { common } from '@kit.AbilityKit';
import util from '@ohos.util';
import deviceInfo from '@ohos.deviceInfo';
import systemDateTime from '@ohos.systemDateTime';
import { CalmGuardModel, DecideOptions, DecisionV1, ObservationV1, OwnerProfile } from '../integrated/CalmGuardModel';
import { enabled, generation } from './ProtectionState';
import { warningHost } from '../warning/WarningHost';
import { userChoice } from './NativeChoices';
import { predictedOwnerDecision } from './OwnerModel';
import { anticipateAction } from './IvonnetGate';

interface Scenario { observation: ObservationV1; profile: OwnerProfile }
interface Cases { perProtection: Scenario[] }
let serial: number = 0;

function stamp(o: ObservationV1): void {
  o.incidentId = 'case-' + (++serial);
  o.generation = generation(o.feature);
  o.atMs = systemDateTime.getUptime(systemDateTime.TimeType.STARTUP);
  o.target = deviceInfo.productModel === 'ADY-AL00' ? 'pura70' : 'oniro';
}

async function present(context: common.UIAbilityContext, o: ObservationV1, decision: DecisionV1, fixture: boolean): Promise<void> {
  const current = (): boolean => enabled(o.feature) && generation(o.feature) === o.generation;
  await warningHost.presentDecision(context, decision, fixture, current,
    (choice: string): Promise<string> => userChoice(context, choice));
}

// The packaged cases are Lukas's versioned inputs. Expected outputs never enter the model.
export async function example(context: common.UIAbilityContext, feature: string, quiet: boolean,
    pageCurrent: () => boolean): Promise<void> {
  if (!enabled(feature)) return;
  const bytes = context.resourceManager.getRawFileContentSync('native-cases.json');
  const cases = JSON.parse(util.TextDecoder.create('utf-8').decodeToString(bytes)) as Cases;
  const available = cases.perProtection.filter((c: Scenario) => c.observation.feature === feature);
  const sample = available[quiet ? 1 : 0];
  const o = sample.observation;
  stamp(o);
  o.origin = 'fixture';
  const current = (): boolean => pageCurrent() && enabled(feature) && generation(feature) === o.generation;
  const evaluation = new CalmGuardModel(sample.profile).decide(o, new DecideOptions());
  if (evaluation.decision.kind === 'quiet') await anticipateAction(context, o, evaluation.trace, 4500, current);
  if (current()) await present(context, o, evaluation.decision, true);
}

export async function navigationLoop(context: common.UIAbilityContext, current: () => boolean): Promise<void> {
  if (!enabled('stuck')) return;
  const o = new ObservationV1();
  o.feature = 'stuck';
  stamp(o);
  o.facts['repeatedBack'] = 'yes';
  o.facts['screenCycle'] = 'yes';
  o.facts['retryWithoutProgress'] = 'unknown';
  o.facts['madeProgress'] = 'no';
  const decision = await predictedOwnerDecision(context, o, current);
  if (current()) await present(context, o, decision, false);
}
