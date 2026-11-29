// CalmGuard on-device prediction model (issue #21). Network-free, deterministic, integer arithmetic.
//
// Shape of every decision:
//   1. Fixed gates (emergency, unclassified, exact call, native handled, disabled) decide first and
//      are never moved by learned weights.
//   2. Hand-set prior points come from categorical facts only.
//   3. A small per-owner aggregate (verified routine uses + one bounded correction) adjusts the score.
//   4. A hard evidence requirement must hold in addition to the score, so a learned bonus can never
//      create a warning out of thin evidence.
import { capabilityAllows, isObservation, sameIncident } from '../../contract/v1.mts';
import type {
  CapabilityV1, Choice, DecisionV1, Feature, FeedbackV1, ObservationV1, Reason, RoutineContextV1,
} from '../../contract/v1.mts';

export const WARN_AT = 4; // conservative: needs at least two independent signals
export const GUARD_AT = 5; // an outgoing call may only be ended on timeout above this score
export const MAX_ROUTINE_POINTS = 4; // verified uses that count toward the score
export const MAX_STORED_USES = 8; // aggregates stay small
export const CORRECTION_LIMIT = 2; // bound on the explicit-feedback weight
export const COOLDOWN_MS = 300_000; // one warning per feature and context in this window

type Band = Exclude<RoutineContextV1['localTimeBand'], 'unknown'>;
export interface RoutineRow {
  feature: Feature;
  // Wi-Fi keys on the owner's opaque saved-place token and time band. The other protections have no
  // routine context, so they keep one row per feature with bucketId null and band 'any'.
  bucketId: string | null;
  localTimeBand: Band | 'any';
  verifiedUses: number;
  correction: number;
}
export interface OwnerProfile { routines: RoutineRow[] }
export interface Term { label: string; points: number }
export interface Trace {
  feature: Feature;
  // Why a fixed rule decided, or null when the weighted score decided.
  fixedRule: string | null;
  terms: Term[];
  routineUses: number;
  routinePoints: number;
  correction: number;
  score: number;
  threshold: number;
  evidenceNote: string;
  evidenceOk: boolean;
  learnedQuiet: boolean;
  suppressed: string | null;
  mode: DecisionV1['mode'];
}
export interface Evaluation { decision: DecisionV1; trace: Trace }
export interface DecideOptions {
  // Per-build capability records supplied by the platform lane. Missing records mean advisory only.
  capabilities?: readonly CapabilityV1[];
  build?: string;
}

interface Fixed {
  rule: string;
  kind: 'quiet' | 'warning';
  intent: Choice | 'continue';
  reasons: Reason[];
  choices?: Choice[];
}
interface Policy {
  fixed?: Fixed;
  terms: Term[];
  evidenceOk: boolean;
  evidenceNote: string;
  warn: { intent: Choice; reason: Reason; choices: Choice[] };
  quiet: { intent: Choice | 'continue'; reason: Reason };
  usesRoutine: boolean;
}
const yes = (value: string) => value === 'yes';
const quietGate = (rule: string, intent: Choice | 'continue', reason: Reason = 'insufficientEvidence'): Fixed =>
  ({ rule, kind: 'quiet', intent, reasons: [reason] });
const noPolicy = (fixed: Fixed, warn: Policy['warn'], quiet: Policy['quiet']): Policy =>
  ({ fixed, terms: [], evidenceOk: false, evidenceNote: fixed.rule, warn, quiet, usesRoutine: false });

type Obs<F extends Feature> = Extract<ObservationV1, { feature: F }>;

function outgoingCallPolicy(o: Obs<'outgoingCall'>): Policy {
  const f = o.facts;
  const warn = { intent: 'endCall' as Choice, reason: 'pocketEvidence' as Reason, choices: ['keepCall', 'openCallControls'] as Choice[] };
  const quiet = { intent: 'keepCall' as Choice, reason: 'insufficientEvidence' as Reason };
  // Exact-call gate: only a call this very moment dialing or ringing out can be questioned.
  if (f.direction !== 'outgoing' || (f.callState !== 'dialing' && f.callState !== 'ringing')) {
    return noPolicy(quietGate('not an outgoing call that is still dialing or ringing', 'keepCall'), warn, quiet);
  }
  if (f.emergency === 'service') {
    return noPolicy(quietGate('emergency service call is always exempt', 'keepCall', 'emergencyExempt'), warn, quiet);
  }
  if (f.emergency === 'unknown') {
    return noPolicy(quietGate('call could not be classified, so it stays quiet', 'keepCall'), warn, quiet);
  }
  if (f.emergency === 'personalEmergencyContact') {
    // ICE contact: pocket evidence alone may produce an advisory. It never offers to end the call.
    const advisory = yes(f.pocketEvidence);
    return noPolicy({
      rule: advisory ? 'personal emergency contact with pocket evidence: advisory only, never ends the call'
        : 'personal emergency contact without pocket evidence stays quiet',
      kind: advisory ? 'warning' : 'quiet', intent: 'keepCall',
      reasons: advisory ? ['pocketEvidence', 'emergencyExempt'] : ['emergencyExempt'],
      choices: advisory ? ['keepCall', 'openCallControls'] : [],
    }, warn, quiet);
  }
  return {
    terms: [
      ...(yes(f.pocketEvidence) ? [{ label: 'pocket or accidental-touch evidence', points: 3 }] : []),
      ...(yes(f.unusualAction) ? [{ label: 'call started in an unusual way', points: 2 }] : []),
    ],
    evidenceOk: yes(f.pocketEvidence), evidenceNote: 'pocket evidence is required; an unusual action alone is not enough',
    warn, quiet, usesRoutine: false,
  };
}

function wifiPolicy(o: Obs<'wifi'>): Policy {
  const f = o.facts;
  if (f.transport === 'offline') {
    const warn = { intent: 'useKnownWifi' as Choice, reason: 'familiarWifiWhileOffline' as Reason, choices: ['useKnownWifi', 'stayOffline'] as Choice[] };
    const quiet = { intent: 'stayOffline' as Choice, reason: 'insufficientEvidence' as Reason };
    if (yes(f.osReconnecting)) return noPolicy(quietGate('the system is already reconnecting', 'continue', 'nativeHandled'), warn, quiet);
    const eligible = o.target === 'oniro' && yes(f.wifiOn) && yes(f.savedPlaceMatch) && yes(f.freshKnownNetwork) &&
      yes(f.phoneInUse) && f.osReconnecting === 'no' && f.declinedThisVisit === 'no';
    return { warn, quiet, evidenceOk: eligible, evidenceNote: 'offline and disconnected with a fresh sighting of the enrolled access point',
      terms: eligible ? [{ label: 'enrolled access point visible while offline', points: 4 }] : [], usesRoutine: false };
  }
  const quiet = { intent: 'keepMobileData' as Choice, reason: 'insufficientEvidence' as Reason };
  const warnOn = { intent: 'turnOnWifi' as Choice, reason: (yes(f.freshKnownNetwork) ? 'knownNetworkAvailable' : 'usualWifiHere') as Reason,
    choices: ['turnOnWifi', 'keepMobileData'] as Choice[] };
  const warnUse = { intent: 'useKnownWifi' as Choice, reason: 'knownNetworkAvailable' as Reason, choices: ['useKnownWifi', 'keepMobileData'] as Choice[] };
  if (yes(f.osReconnecting)) return noPolicy(quietGate('the system is already reconnecting', 'continue', 'nativeHandled'), warnOn, quiet);
  if (!yes(f.phoneInUse)) return noPolicy(quietGate('phone is not in use', 'keepMobileData'), warnOn, quiet);
  if (f.transport !== 'cellular') return noPolicy(quietGate('already on Wi-Fi or transport unknown', 'keepMobileData'), warnOn, quiet);
  if (yes(f.declinedThisVisit)) return noPolicy(quietGate('owner already declined during this visit', 'keepMobileData'), warnOn, quiet);
  const wifiOff = f.wifiOn === 'no';
  const wifiOn = yes(f.wifiOn);
  if (!wifiOff && !wifiOn) return noPolicy(quietGate('Wi-Fi state unknown', 'keepMobileData'), warnOn, quiet);
  const saved = yes(f.savedPlaceMatch);
  const fresh = yes(f.freshKnownNetwork);
  return {
    terms: [
      ...(saved ? [{ label: 'owner-saved place matches', points: 2 }] : []),
      ...(fresh ? [{ label: 'fresh evidence a known network is in range', points: 2 }] : []),
    ],
    evidenceOk: wifiOff ? saved || fresh : fresh,
    evidenceNote: wifiOff ? 'needs the owner-saved place or fresh known-network evidence'
      : 'Wi-Fi is on, so a warning needs fresh known-network evidence',
    warn: wifiOff ? warnOn : warnUse, quiet, usesRoutine: saved,
  };
}

function stuckPolicy(o: Obs<'stuck'>): Policy {
  const f = o.facts;
  const warn = { intent: 'goHome' as Choice, reason: 'twoUnusualSigns' as Reason, choices: ['goHome', 'keepGoing'] as Choice[] };
  const quiet = { intent: 'keepGoing' as Choice, reason: 'insufficientEvidence' as Reason };
  if (yes(f.madeProgress)) return noPolicy(quietGate('the owner is making progress', 'keepGoing'), warn, quiet);
  const signals: [string, string][] = [
    [f.repeatedBack, 'repeated back navigation'], [f.screenCycle, 'cycling through the same screens'],
    [f.retryWithoutProgress, 'retrying without progress'],
  ];
  const seen = signals.filter(([value]) => yes(value));
  return {
    terms: seen.map(([, label]) => ({ label, points: 2 })),
    evidenceOk: seen.length >= 2, evidenceNote: 'two distinct navigation signals are required',
    warn, quiet, usesRoutine: false,
  };
}

function scamPolicy(o: Obs<'scam'>): Policy {
  const f = o.facts;
  const warn = { intent: 'verifySeparately' as Choice, reason: 'multipleScamCues' as Reason, choices: ['verifySeparately', 'dismiss'] as Choice[] };
  const quiet = { intent: 'continue' as const, reason: 'insufficientEvidence' as Reason };
  if (yes(f.nativeWarning)) return noPolicy(quietGate('a native warning is already showing', 'continue', 'nativeHandled'), warn, quiet);
  if (f.method === 'unreadable') return noPolicy(quietGate('screen content could not be read locally', 'continue'), warn, quiet);
  const cues = [yes(f.urgency), yes(f.credentialRequest), yes(f.unusualPayment)].filter(Boolean).length;
  return {
    terms: [
      ...(yes(f.credentialRequest) ? [{ label: 'asks for credentials', points: 3 }] : []),
      ...(yes(f.unusualPayment) ? [{ label: 'unusual payment request', points: 3 }] : []),
      ...(yes(f.urgency) ? [{ label: 'urgent pressure', points: 2 }] : []),
      ...(f.method === 'ocr' ? [{ label: 'read by OCR, less reliable than text', points: -1 }] : []),
    ],
    evidenceOk: cues >= 2, evidenceNote: 'at least two separate scam cues must agree locally',
    warn, quiet, usesRoutine: false,
  };
}

function familyPolicy(o: Obs<'familyCallback'>): Policy {
  const f = o.facts;
  const warn = { intent: 'callBack' as Choice, reason: 'mistakenLocalDecline' as Reason, choices: ['callBack', 'dismiss'] as Choice[] };
  const quiet = { intent: 'continue' as const, reason: 'insufficientEvidence' as Reason };
  if (f.direction !== 'incoming' || !yes(f.selectedFamily)) {
    return noPolicy(quietGate('not an incoming call from a selected family contact', 'continue'), warn, quiet);
  }
  if (f.disconnectCause === 'missed') {
    return {
      terms: [{ label: 'confirmed unanswered call from the selected family contact', points: 6 }],
      evidenceOk: true, evidenceNote: 'the call record confirms an unanswered incoming family call',
      warn: { ...warn, reason: 'missedFamilyCall' }, quiet, usesRoutine: false,
    };
  }
  if (f.disconnectCause !== 'localReject') {
    return noPolicy(quietGate('the owner did not reject it locally', 'continue'), warn, quiet);
  }
  return {
    terms: [
      { label: 'owner rejected a selected family call', points: 2 },
      ...(yes(f.mistouch) ? [{ label: 'separate mistouch evidence', points: 3 }] : []),
      ...(yes(f.unusualAction) ? [{ label: 'rejection looked unusual for this owner', points: 2 }] : []),
    ],
    evidenceOk: yes(f.mistouch), evidenceNote: 'mistouch evidence is required beyond the decline itself',
    warn, quiet, usesRoutine: false,
  };
}

function policyFor(o: ObservationV1): Policy {
  switch (o.feature) {
    case 'outgoingCall': return outgoingCallPolicy(o);
    case 'wifi': return wifiPolicy(o);
    case 'stuck': return stuckPolicy(o);
    case 'scam': return scamPolicy(o);
    case 'familyCallback': return familyPolicy(o);
  }
}

function rowKey(o: { feature: Feature; context: RoutineContextV1 }): { bucketId: string | null; band: Band | 'any' } | undefined {
  if (o.feature !== 'wifi') return { bucketId: null, band: 'any' };
  if (o.context.bucketId === null || o.context.localTimeBand === 'unknown') return undefined;
  return { bucketId: o.context.bucketId, band: o.context.localTimeBand };
}

function findRow(profile: OwnerProfile, feature: Feature, key: { bucketId: string | null; band: Band | 'any' } | undefined) {
  if (!key) return undefined;
  return profile.routines.find(r => r.feature === feature && r.bucketId === key.bucketId && r.localTimeBand === key.band);
}

function guardAllowed(o: Obs<'outgoingCall'>, options: DecideOptions): boolean {
  const build = options.build ?? '';
  const caps = options.capabilities ?? [];
  return ['conditionalEnd', 'callDetails', 'overlay'].every(operation =>
    capabilityAllows(caps.find(c => c.operation === operation && c.target === o.target && c.build === build),
      o.target, build, operation as CapabilityV1['operation'], 'native'));
}

/** Pure scoring step. The stateful model below adds duplicate suppression and learning. */
export function evaluate(observation: ObservationV1, profile: OwnerProfile, options: DecideOptions = {}): Evaluation {
  if (!isObservation(observation)) throw new TypeError('Expected a valid v1 observation.');
  const policy = policyFor(observation);
  const identity = { version: 1, feature: observation.feature, incidentId: observation.incidentId, generation: observation.generation } as const;
  const empty = { routineUses: 0, routinePoints: 0, correction: 0, threshold: WARN_AT, learnedQuiet: false, suppressed: null as string | null };
  const quietDecision = (intent: Choice | 'continue', reason: Reason, score: number): DecisionV1 =>
    ({ ...identity, kind: 'quiet', predictedIntent: intent, score, reasons: [reason], choices: [], mode: 'none' });

  if (policy.fixed) {
    const fixed = policy.fixed;
    const trace: Trace = { feature: observation.feature, fixedRule: fixed.rule, terms: [], ...empty, score: fixed.kind === 'warning' ? WARN_AT : 0,
      evidenceNote: fixed.rule, evidenceOk: fixed.kind === 'warning', mode: fixed.kind === 'warning' ? 'advisory' : 'none' };
    if (fixed.kind === 'quiet') return { decision: quietDecision(fixed.intent, fixed.reasons[0], 0), trace };
    return { decision: { ...identity, kind: 'warning', predictedIntent: fixed.intent, score: WARN_AT, reasons: fixed.reasons,
      choices: fixed.choices ?? [], mode: 'advisory' }, trace };
  }

  // Wi-Fi without a saved-place token or a time band has no row, so only the starting prior applies.
  const row = findRow(profile, observation.feature, rowKey(observation));
  const routineUses = policy.usesRoutine && row ? Math.max(0, row.verifiedUses) : 0;
  const routinePoints = Math.min(MAX_ROUTINE_POINTS, routineUses);
  const correction = row ? Math.min(CORRECTION_LIMIT, Math.max(-CORRECTION_LIMIT, row.correction)) : 0;
  const prior = policy.terms.reduce((sum, t) => sum + t.points, 0);
  const score = policy.evidenceOk ? prior + routinePoints + correction : prior;
  // Two explicit "wrong" answers in this context silence the protection until the owner shows a new routine.
  const learnedQuiet = correction <= -CORRECTION_LIMIT;
  const warn = policy.evidenceOk && score >= WARN_AT && !learnedQuiet;
  let mode: DecisionV1['mode'] = warn ? 'advisory' : 'none';
  let choices = policy.warn.choices;
  if (warn && observation.feature === 'outgoingCall' && score >= GUARD_AT && guardAllowed(observation, options)) {
    mode = 'guardedTimeout';
    choices = ['keepCall', 'endCall', 'openCallControls'];
  }
  const trace: Trace = { feature: observation.feature, fixedRule: null, terms: policy.terms, routineUses, routinePoints, correction,
    score, threshold: WARN_AT, evidenceNote: policy.evidenceNote, evidenceOk: policy.evidenceOk, learnedQuiet, suppressed: null, mode };
  const decision: DecisionV1 = warn
    ? { ...identity, kind: 'warning', predictedIntent: policy.warn.intent, score, reasons: [policy.warn.reason], choices, mode }
    : quietDecision(policy.quiet.intent,
      learnedQuiet && policy.evidenceOk && observation.feature === 'wifi' ? 'routinePrefersMobile' : policy.quiet.reason, score);
  return { decision, trace };
}

/** Per-owner model: aggregates, explicit feedback, duplicate suppression and toggles. */
export class CalmGuardModel {
  profile: OwnerProfile;
  #enabled: Record<Feature, boolean> = { outgoingCall: true, wifi: true, stuck: true, scam: true, familyCallback: true };
  #seen = new Map<string, Evaluation>();
  #pending = new Map<string, DecisionV1>();
  #corrected = new Set<string>();
  #lastWarning = new Map<string, number>();
  constructor(profile: OwnerProfile = { routines: [] }) { this.profile = structuredClone(profile); }

  isEnabled(feature: Feature): boolean { return this.#enabled[feature]; }
  // A disabled protection stops deciding and learning, and its pending feedback is void.
  setEnabled(feature: Feature, enabled: boolean): void {
    this.#enabled[feature] = enabled;
    if (enabled) return;
    for (const key of [...this.#pending.keys()]) if (key.startsWith(`${feature}|`)) this.#pending.delete(key);
    for (const key of [...this.#seen.keys()]) if (key.startsWith(`${feature}|`)) this.#seen.delete(key);
    for (const key of [...this.#lastWarning.keys()]) if (key.startsWith(`${feature}|`)) this.#lastWarning.delete(key);
  }
  // Returns aggregates and weights to the starting state. Toggles stay as the owner set them.
  reset(): void {
    this.profile = { routines: [] };
    this.#seen.clear(); this.#pending.clear(); this.#corrected.clear(); this.#lastWarning.clear();
  }

  decide(observation: ObservationV1, options: DecideOptions = {}): Evaluation {
    if (!isObservation(observation)) throw new TypeError('Expected a valid v1 observation.');
    const id = `${observation.feature}|${observation.incidentId}|${observation.generation}`;
    const seen = this.#seen.get(id);
    if (seen) return structuredClone(seen); // a duplicate delivery gets the same answer and no second warning
    let result: Evaluation;
    if (!this.#enabled[observation.feature]) {
      result = this.#disabled(observation);
    } else {
      result = evaluate(observation, this.profile, options);
      const coolKey = `${observation.feature}|${rowKey(observation)?.bucketId ?? 'all'}`;
      const last = this.#lastWarning.get(coolKey);
      if (result.decision.kind === 'warning' && result.decision.reasons.includes('emergencyExempt') === false
        && last !== undefined && !(observation.atMs - last >= COOLDOWN_MS)) {
        result = this.#suppress(observation, result, 'a warning for this protection and context was shown moments ago');
      } else if (result.decision.kind === 'warning' && !result.decision.reasons.includes('emergencyExempt')) {
        this.#lastWarning.set(coolKey, observation.atMs);
      }
    }
    this.#seen.set(id, result);
    if (result.decision.kind === 'warning') this.#remember(id, result.decision);
    if (this.#seen.size > 64) this.#seen.delete(this.#seen.keys().next().value as string);
    return structuredClone(result);
  }

  #disabled(o: ObservationV1): Evaluation {
    const quiet = policyFor(o).quiet;
    const trace: Trace = { feature: o.feature, fixedRule: 'protection is turned off', terms: [], routineUses: 0, routinePoints: 0, correction: 0,
      score: 0, threshold: WARN_AT, evidenceNote: 'protection is turned off', evidenceOk: false, learnedQuiet: false, suppressed: null, mode: 'none' };
    return { decision: { version: 1, feature: o.feature, incidentId: o.incidentId, generation: o.generation, kind: 'quiet',
      predictedIntent: quiet.intent, score: 0, reasons: ['disabled'], choices: [], mode: 'none' }, trace };
  }
  #suppress(o: ObservationV1, from: Evaluation, why: string): Evaluation {
    const quiet = policyFor(o).quiet;
    return { decision: { version: 1, feature: o.feature, incidentId: o.incidentId, generation: o.generation, kind: 'quiet',
      predictedIntent: quiet.intent, score: from.decision.score, reasons: ['insufficientEvidence'], choices: [], mode: 'none' },
    trace: { ...from.trace, suppressed: why, mode: 'none' } };
  }
  #remember(id: string, decision: DecisionV1): void {
    this.#pending.set(id, decision);
    if (this.#pending.size > 32) this.#pending.delete(this.#pending.keys().next().value as string);
  }

  /** Owner clearly did the thing on their own, such as turning Wi-Fi on at their saved place. */
  learnIntended(feature: 'wifi', context: RoutineContextV1): void {
    if (!this.#enabled[feature] || context.bucketId === null || context.localTimeBand === 'unknown') return;
    const key = { bucketId: context.bucketId, band: context.localTimeBand as Band };
    let row = findRow(this.profile, feature, key);
    if (!row) {
      row = { feature, bucketId: key.bucketId, localTimeBand: key.band, verifiedUses: 0, correction: 0 };
      this.profile.routines.push(row);
    }
    row.verifiedUses = Math.min(MAX_STORED_USES, row.verifiedUses + 1);
    // A fresh clearly intended action lifts one step of earlier "wrong" answers, never above zero.
    if (row.correction < 0) row.correction += 1;
  }

  /** Only an explicit right/wrong answer to the current warning moves a weight. */
  applyFeedback(observation: ObservationV1, decision: DecisionV1, feedback: FeedbackV1): boolean {
    if (!isObservation(observation) || !sameIncident(observation, decision) || !sameIncident(decision, feedback)) return false;
    if (feedback.event !== 'correction' || decision.kind !== 'warning' || !this.#enabled[decision.feature]) return false;
    if (decision.reasons.includes('emergencyExempt')) return false; // emergency rules are fixed
    const id = `${decision.feature}|${decision.incidentId}|${decision.generation}`;
    const pending = this.#pending.get(id);
    if (!pending || pending.predictedIntent !== decision.predictedIntent || pending.score !== decision.score) return false;
    const key = rowKey(observation);
    if (!key || this.#corrected.has(id)) return false;
    this.#corrected.add(id);
    this.#pending.delete(id);
    let row = findRow(this.profile, decision.feature, key);
    if (!row) {
      row = { feature: decision.feature, bucketId: key.bucketId, localTimeBand: key.band, verifiedUses: 0, correction: 0 };
      this.profile.routines.push(row);
    }
    row.correction = Math.min(CORRECTION_LIMIT, Math.max(-CORRECTION_LIMIT, row.correction + (feedback.predictedCorrectly ? 1 : -1)));
    return true;
  }
}
