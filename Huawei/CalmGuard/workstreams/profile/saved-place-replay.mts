import { isObservation, sameIncident } from '../../contract/v1.mts';
import type { DecisionV1, FeedbackV1, ObservationV1, RoutineContextV1 } from '../../contract/v1.mts';

export interface SyntheticProfile {
  // A store is local to one owner. This fixture table belongs only to the Wi-Fi protection.
  wifiRoutines: {
    bucketId: string;
    localTimeBand: Exclude<RoutineContextV1['localTimeBand'], 'unknown'>;
    verifiedUses: number;
    correction: number;
  }[];
}
function routineFor(profile: SyntheticProfile, context: RoutineContextV1) {
  if (context.bucketId === null || context.localTimeBand === 'unknown') return undefined;
  return profile.wifiRoutines.find(row => row.bucketId === context.bucketId && row.localTimeBand === context.localTimeBand);
}
// One illustrative policy for the kickoff replay. Teammates tune these points on labeled synthetic cases.
export function decideSavedPlace(observation: ObservationV1, profile: SyntheticProfile): DecisionV1 {
  if (!isObservation(observation) || observation.feature !== 'wifi') throw new TypeError('Expected a Wi-Fi observation.');
  const facts = observation.facts;
  const eligible = facts.phoneInUse === 'yes' && facts.transport === 'cellular' && facts.wifiOn === 'no'
    && facts.savedPlaceMatch === 'yes' && facts.osReconnecting === 'no' && facts.declinedThisVisit === 'no';
  const routine = routineFor(profile, observation.context);
  const score = eligible ? 2 + Math.min(4, Math.max(0, routine?.verifiedUses ?? 0)) + (routine?.correction ?? 0) : 0;
  const warn = eligible && score >= 4;
  return {
    version: 1, feature: 'wifi', incidentId: observation.incidentId, generation: observation.generation,
    kind: warn ? 'warning' : 'quiet', predictedIntent: warn ? 'turnOnWifi' : 'keepMobileData',
    score, reasons: [warn ? 'usualWifiHere' : eligible ? 'routinePrefersMobile' : 'insufficientEvidence'],
    mode: warn ? 'advisory' : 'none', choices: warn ? ['turnOnWifi', 'keepMobileData'] : [],
  };
}
// Caller holds only the current incident. A fresh fixture store starts a new run.
export class FixtureProfileStore {
  profile: SyntheticProfile;
  #corrected = new Set<string>();
  constructor(profile: SyntheticProfile = { wifiRoutines: [] }) { this.profile = structuredClone(profile); }
  apply(observation: ObservationV1, current: DecisionV1, feedback: FeedbackV1): void {
    if (!isObservation(observation) || !sameIncident(observation, current)
      || !sameIncident(current, feedback) || current.feature !== 'wifi' || current.kind !== 'warning'
      || feedback.event !== 'correction') return;
    const routine = routineFor(this.profile, observation.context);
    if (!routine) return;
    const key = JSON.stringify([current.generation, current.incidentId]);
    if (this.#corrected.has(key)) return;
    this.#corrected.add(key);
    const change = feedback.predictedCorrectly ? 1 : -1;
    routine.correction = Math.min(2, Math.max(-2, routine.correction + change));
  }
  reset(): void { this.profile = { wifiRoutines: [] }; this.#corrected.clear(); }
}
