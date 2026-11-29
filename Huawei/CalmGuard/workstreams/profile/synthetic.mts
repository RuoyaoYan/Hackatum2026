// Synthetic observations and owner histories. Only opaque tokens and categorical facts: no phone
// numbers, contacts, network names, places or screen content.
import { fixtures } from '../../contract/fixtures.mts';
import type { Feature, ObservationV1, RoutineContextV1 } from '../../contract/v1.mts';
import { CalmGuardModel, COOLDOWN_MS } from './model.mts';

type Of<F extends Feature> = Extract<ObservationV1, { feature: F }>;
export type FactsOf<F extends Feature> = Of<F>['facts'];

export const HOME = 'ctx-0000000000000001';
export const morning: RoutineContextV1 = { bucketId: HOME, localTimeBand: 'morning' };

export function observe<F extends Feature>(base: Of<F>, incidentId: string, atMs: number,
    facts: Partial<FactsOf<F>> = {}, context: RoutineContextV1 = base.context): Of<F> {
  return { ...base, incidentId, atMs, subjectId: `${incidentId}-s`.slice(0, 48), context, facts: { ...base.facts, ...facts } } as Of<F>;
}
export const wifiVisit = (id: string, atMs: number, facts: Partial<FactsOf<'wifi'>> = {}, context = morning) =>
  observe(fixtures.savedPlace.observation as Of<'wifi'>, id, atMs, facts, context);

export type HistoryEvent =
  | { kind: 'intended'; context: RoutineContextV1 }
  // The model warned and the owner explicitly said the prediction was right or wrong.
  | { kind: 'answered'; observation: ObservationV1; predictedCorrectly: boolean };

/** Build an owner model by replaying a history through the same public API the phone uses. */
export function replayHistory(events: readonly HistoryEvent[]): CalmGuardModel {
  const model = new CalmGuardModel();
  for (const event of events) {
    if (event.kind === 'intended') { model.learnIntended('wifi', event.context); continue; }
    const { decision } = model.decide(event.observation);
    if (decision.kind !== 'warning') throw new Error(`History step ${event.observation.incidentId} did not warn, so there is nothing to answer.`);
    model.applyFeedback(event.observation, decision, { ...decision, event: 'correction', predictedCorrectly: event.predictedCorrectly });
  }
  return model;
}

const day = COOLDOWN_MS * 2; // keeps each past visit outside the warning cooldown
// A strong-evidence visit: saved place plus fresh known-network evidence reaches the threshold even cold.
const knownNetworkVisit = (id: string, n: number) => wifiVisit(id, n * day, { freshKnownNetwork: 'yes' });

export const owners = {
  // Usually turns Wi-Fi on here in the morning.
  anna: () => replayHistory([1, 2, 3, 4].map(() => ({ kind: 'intended' as const, context: morning }))),
  // Stays on mobile data. Once told the model it was wrong when it suggested Wi-Fi here. Never turned it on.
  ben: () => replayHistory([
    { kind: 'answered', observation: knownNetworkVisit('ben-past-1', 1), predictedCorrectly: false },
  ]),
  // Used Wi-Fi here three times, then deliberately kept mobile data and said wrong twice.
  cara: () => replayHistory([
    ...[1, 2, 3].map(() => ({ kind: 'intended' as const, context: morning })),
    { kind: 'answered', observation: wifiVisit('cara-past-1', 1 * day), predictedCorrectly: false },
    { kind: 'answered', observation: wifiVisit('cara-past-2', 2 * day), predictedCorrectly: false },
  ]),
};

// Deterministic generator for an ordinary benign trace. Each observation carries at most one weak signal.
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function benignTrace(count: number, seed = 2026): ObservationV1[] {
  const random = seededRandom(seed);
  const pick = <T,>(values: readonly T[]) => values[Math.floor(random() * values.length)];
  const out: ObservationV1[] = [];
  for (let i = 0; i < count; i++) {
    const id = `benign-${i}`;
    const at = i * COOLDOWN_MS * 2;
    switch (pick(['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'] as const)) {
      case 'outgoingCall': {
        const weak = pick(['pocketEvidence', 'unusualAction'] as const);
        out.push(observe(fixtures.pocketCall.observation as Of<'outgoingCall'>, id, at,
          { pocketEvidence: 'no', unusualAction: 'no', [weak]: random() < 0.5 ? 'yes' : 'no' }));
        break;
      }
      case 'wifi':
        out.push(wifiVisit(id, at, { savedPlaceMatch: pick(['yes', 'no', 'unknown'] as const), freshKnownNetwork: 'no' }));
        break;
      case 'stuck': {
        const weak = pick(['repeatedBack', 'screenCycle', 'retryWithoutProgress'] as const);
        out.push(observe(fixtures.reading.observation as Of<'stuck'>, id, at,
          { repeatedBack: 'no', screenCycle: 'no', retryWithoutProgress: 'no', [weak]: random() < 0.5 ? 'yes' : 'no' }));
        break;
      }
      case 'scam': {
        const weak = pick(['urgency', 'credentialRequest', 'unusualPayment'] as const);
        out.push(observe(fixtures.benignNotice.observation as Of<'scam'>, id, at,
          { method: pick(['text', 'ocr'] as const), urgency: 'no', credentialRequest: 'no', unusualPayment: 'no', [weak]: 'yes' }));
        break;
      }
      case 'familyCallback':
        out.push(observe(fixtures.remoteHangup.observation as Of<'familyCallback'>, id, at,
          { disconnectCause: pick(['unknown', 'remoteEnd', 'localReject'] as const), mistouch: 'no', unusualAction: pick(['yes', 'no'] as const) }));
        break;
    }
  }
  return out;
}
