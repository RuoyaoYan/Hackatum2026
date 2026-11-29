import { hilog } from '@kit.PerformanceAnalysisKit';
import { common } from '@kit.AbilityKit';
import ivonnet from 'libivonnet.so';
import { isObservation, ObservationV1, Trace } from '../integrated/CalmGuardModel';
import { analyzeText, cueCount, CueReport } from '../integrated/ScamCheck';
import { actionQuestions, ambiguousScamText, CONFIDENCE, IvonnetAnswer, IvonnetQuestion, readAnswers,
  SCAM_QUESTIONS } from './IvonnetProtocol';
import { prepareIvonnetAssets } from './IvonnetAssets';

let running = false;

export function reportIvonnet(message: string): void {
  AppStorage.setOrCreate('ivonnetStatus', message);
  hilog.info(0, 'CalmGuardIvonnet', '%{public}s', message);
}

async function score(context: common.Context, state: string, questions: Record<string, IvonnetQuestion>,
    budgetMs: number, current: () => boolean): Promise<Record<string, IvonnetAnswer> | null> {
  if (!current()) return null;
  if (running) {
    reportIvonnet('Ivonnet is busy. Used the local rules.');
    return null;
  }
  reportIvonnet('Checking with on-device Ivonnet…');
  let timer = -1;
  try {
    running = true;
    let expired = false;
    const work = prepareIvonnetAssets(context).then((filesDir: string): Promise<string> => {
      if (expired || !current()) return Promise.resolve('');
      const pending = ivonnet.score(filesDir, state, JSON.stringify(questions));
      state = '';
      return pending;
    }).finally(() => { running = false; });
    const timeout = new Promise<string | null>((resolve) => { timer = setTimeout(() => resolve(null), budgetMs); });
    const raw = await Promise.race([work, timeout]);
    if (!current()) return null;
    if (raw === null) {
      expired = true;
      state = '';
      reportIvonnet('Ivonnet timed out. Used the local rules.');
      return null;
    }
    const answers = readAnswers(raw, questions);
    if (answers === null) reportIvonnet('Ivonnet returned an invalid result. Used the local rules.');
    return answers;
  } catch {
    running = false;
    if (current()) reportIvonnet('Ivonnet is unavailable. Used the local rules.');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function scamTextCues(context: common.Context, text: string, current: () => boolean): Promise<CueReport> {
  const cues = analyzeText(text);
  if (!ambiguousScamText(text, cueCount(cues))) return cues;
  const work = score(context, text, SCAM_QUESTIONS, 8000, current);
  text = '';
  const answers = await work;
  if (!answers || !current()) return cues;
  if ((answers['urgency'].noul ?? 0) >= CONFIDENCE) cues.urgency = 'yes';
  if ((answers['credentialRequest'].noul ?? 0) >= CONFIDENCE) cues.credentialRequest = 'yes';
  if ((answers['unusualPayment'].noul ?? 0) >= CONFIDENCE) cues.unusualPayment = 'yes';
  reportIvonnet('On-device Ivonnet checked the ambiguous message.');
  return cues;
}

interface ActionState {
  facts: Record<string, string>;
  timeBand: string;
  routineUses: number;
  ownerCorrection: number;
}

const ACTION_LABELS: Record<string, string> = {
  turnOnWifi: 'Return to familiar Wi-Fi',
  keepMobileData: 'Keep mobile data',
  verifySeparately: 'Verify the request separately',
  goHome: 'Go to Home',
  callBack: 'Call back',
  continue: 'Continue',
};

export async function anticipateAction(context: common.Context, o: ObservationV1, trace: Trace,
    budgetMs: number, current: () => boolean): Promise<string> {
  if (!isObservation(o) || trace.fixedRule !== null || trace.learnedQuiet || trace.suppressed !== null || trace.score < 2) return '';
  const state: ActionState = { facts: o.facts, timeBand: o.context.localTimeBand,
    routineUses: trace.routineUses, ownerCorrection: trace.correction };
  const answers = await score(context, JSON.stringify(state), actionQuestions(o.feature), budgetMs, current);
  if (!answers || !current()) return '';
  const action = answers['nextAction'];
  if (action && action.choice && action.probabilities && action.probabilities[action.choice] >= CONFIDENCE) {
    reportIvonnet('Ivonnet’s next-step estimate is “' + ACTION_LABELS[action.choice] + '”.');
    return action.choice;
  }
  const danger = answers['isDangerous']?.noul;
  if (danger !== undefined && danger >= CONFIDENCE) {
    reportIvonnet('Ivonnet found possible unintended-call evidence.');
  } else {
    reportIvonnet('Ivonnet found no confident next-step estimate.');
  }
  return '';
}
