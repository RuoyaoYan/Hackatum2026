// CalmGuard on-device prediction model, ArkTS port of ../model.mts (issue #21).
// Network-free and deterministic. It uses only the v1 field names and categorical facts, so the
// platform adapter can build ObservationV1 records and call CalmGuardModel directly.
//
// Written in the ArkTS subset: explicit types, class instances instead of object literals, no object
// spread, no destructuring, no private-name (#) fields, no inner function declarations. Behaviour is
// held equal to model.mts by model-parity.test.mts, which runs this very source in Node.

export const WARN_AT: number = 4;
export const GUARD_AT: number = 5;
export const MAX_ROUTINE_POINTS: number = 4;
export const MAX_STORED_USES: number = 8;
export const CORRECTION_LIMIT: number = 2;
export const COOLDOWN_MS: number = 300000;
export const COLD_START_PRIOR: number = 0.15;
export const STAGE2_BUDGET_MS: number = 300;

export interface HabitRow {
  feature: string;
  bucketId: string | null;
  localTimeBand: string;
  pHabit: number;
  obsCount: number;
}

export interface Stage2Opinion {
  available: boolean;
  pIntervene: number;
  anticipatedIntent: string;
  dangerScore: number;
}

export interface FusedScore {
  usedStage2: boolean;
  pHabit: number;
  pFused: number;
  score: number;
  shouldWarn: boolean;
}

export function createHabitRow(feature: string, bucketId: string | null, localTimeBand: string): HabitRow {
  return { feature: feature, bucketId: bucketId, localTimeBand: localTimeBand, pHabit: COLD_START_PRIOR, obsCount: 0 };
}

export function recordIntendedAction(row: HabitRow): void {
  row.pHabit += 0.30 * (1 - row.pHabit);
  row.obsCount += 1;
}

export function recordExplicitFeedback(row: HabitRow, predictedCorrectly: boolean): void {
  if (predictedCorrectly) {
    recordIntendedAction(row);
  } else {
    row.pHabit -= 0.45 * row.pHabit;
    row.obsCount += 1;
  }
}

export function resetHabitRow(row: HabitRow): void {
  row.pHabit = COLD_START_PRIOR;
  row.obsCount = 0;
}

export function fuseDecision(row: HabitRow, evidenceOk: boolean, stage2: Stage2Opinion | null): FusedScore {
  if (!evidenceOk) {
    return { usedStage2: false, pHabit: row.pHabit, pFused: 0, score: 0, shouldWarn: false };
  }
  let pFused = row.pHabit;
  let usedStage2 = false;
  if (stage2 !== null && stage2 !== undefined && stage2.available === true && Number.isFinite(stage2.pIntervene) &&
      stage2.pIntervene >= 0 && stage2.pIntervene <= 1) {
    const wHabit = Math.min(0.6, 0.15 * row.obsCount);
    pFused = wHabit * row.pHabit + (1 - wHabit) * stage2.pIntervene;
    usedStage2 = true;
  }
  const score = Math.round(8 * pFused);
  return { usedStage2: usedStage2, pHabit: row.pHabit, pFused: pFused, score: score, shouldWarn: score >= WARN_AT };
}

const FEATURES: string[] = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'];
const BANDS: string[] = ['morning', 'afternoon', 'evening', 'night', 'unknown'];
const FLAG: string[] = ['yes', 'no', 'unknown'];
const DIRECTION: string[] = ['outgoing', 'incoming', 'unknown'];
const FACT_VALUES: Record<string, Record<string, string[]>> = {
  'outgoingCall': {
    'direction': DIRECTION, 'callState': ['dialing', 'ringing', 'connected', 'disconnected', 'unknown'],
    'emergency': ['ordinary', 'service', 'personalEmergencyContact', 'unknown'], 'pocketEvidence': FLAG, 'unusualAction': FLAG,
  },
  'wifi': {
    'transport': ['cellular', 'wifi', 'offline', 'unknown'], 'wifiOn': FLAG, 'savedPlaceMatch': FLAG, 'freshKnownNetwork': FLAG,
    'osReconnecting': FLAG, 'declinedThisVisit': FLAG, 'phoneInUse': FLAG,
  },
  'stuck': { 'repeatedBack': FLAG, 'screenCycle': FLAG, 'retryWithoutProgress': FLAG, 'madeProgress': FLAG },
  'scam': { 'method': ['text', 'ocr', 'unreadable'], 'urgency': FLAG, 'credentialRequest': FLAG, 'unusualPayment': FLAG, 'nativeWarning': FLAG },
  'familyCallback': {
    'direction': DIRECTION, 'selectedFamily': FLAG, 'disconnectCause': ['localReject', 'missed', 'remoteEnd', 'unknown'],
    'mistouch': FLAG, 'unusualAction': FLAG,
  },
};

export class RoutineContextV1 {
  bucketId: string | null = null;
  localTimeBand: string = 'unknown';
}
export class ObservationV1 {
  version: number = 1;
  incidentId: string = '';
  generation: number = 0;
  feature: string = '';
  origin: string = 'native';
  target: string = 'oniro';
  atMs: number = 0;
  subjectId: string | null = null;
  context: RoutineContextV1 = new RoutineContextV1();
  facts: Record<string, string> = {};
}
export class DecisionV1 {
  version: number = 1;
  feature: string = '';
  incidentId: string = '';
  generation: number = 0;
  kind: string = 'quiet';
  predictedIntent: string = 'continue';
  score: number = 0;
  reasons: string[] = [];
  choices: string[] = [];
  mode: string = 'none';
}
export class FeedbackV1 {
  version: number = 1;
  feature: string = '';
  incidentId: string = '';
  generation: number = 0;
  event: string = 'dismissed'; // 'choice' | 'correction' | 'dismissed' | 'expired'
  predictedCorrectly: boolean = false;
}
export class CapabilityV1 {
  version: number = 1;
  target: string = '';
  build: string = '';
  operation: string = '';
  status: string = 'unverified';
  permission: string = 'unknown';
  evidence: string = 'unverified';
}
export class RoutineRow {
  feature: string = '';
  bucketId: string | null = null;
  localTimeBand: string = 'any';
  verifiedUses: number = 0;
  correction: number = 0;
  habit?: HabitRow;
}
export class OwnerProfile { routines: RoutineRow[] = []; }
export class Term {
  label: string;
  points: number;
  constructor(label: string, points: number) { this.label = label; this.points = points; }
}
export class Trace {
  feature: string = '';
  fixedRule: string | null = null;
  terms: Term[] = [];
  routineUses: number = 0;
  routinePoints: number = 0;
  correction: number = 0;
  score: number = 0;
  threshold: number = WARN_AT;
  evidenceNote: string = '';
  evidenceOk: boolean = false;
  learnedQuiet: boolean = false;
  suppressed: string | null = null;
  mode: string = 'none';
}
export class Evaluation {
  decision: DecisionV1;
  trace: Trace;
  constructor(decision: DecisionV1, trace: Trace) { this.decision = decision; this.trace = trace; }
}
export class DecideOptions {
  capabilities: CapabilityV1[] = [];
  build: string = '';
}

class Fixed {
  rule: string; kind: string; intent: string; reasons: string[]; choices: string[];
  constructor(rule: string, kind: string, intent: string, reasons: string[], choices: string[]) {
    this.rule = rule; this.kind = kind; this.intent = intent; this.reasons = reasons; this.choices = choices;
  }
}
class Policy {
  fixed: Fixed | null = null;
  terms: Term[] = [];
  evidenceOk: boolean = false;
  evidenceNote: string = '';
  warnIntent: string = '';
  warnReason: string = '';
  warnChoices: string[] = [];
  quietIntent: string = '';
  quietReason: string = 'insufficientEvidence';
  usesRoutine: boolean = false;
}
class RowKey {
  bucketId: string | null; band: string;
  constructor(bucketId: string | null, band: string) { this.bucketId = bucketId; this.band = band; }
}

function yes(value: string): boolean { return value === 'yes'; }
function quietGate(rule: string, intent: string, reason: string): Fixed { return new Fixed(rule, 'quiet', intent, [reason], []); }
function policy(warnIntent: string, warnReason: string, warnChoices: string[], quietIntent: string): Policy {
  const p = new Policy();
  p.warnIntent = warnIntent; p.warnReason = warnReason; p.warnChoices = warnChoices; p.quietIntent = quietIntent;
  return p;
}
function fixedPolicy(p: Policy, fixed: Fixed): Policy {
  p.fixed = fixed; p.evidenceNote = fixed.rule; p.evidenceOk = false;
  return p;
}

function outgoingCallPolicy(o: ObservationV1): Policy {
  const f = o.facts;
  const p = policy('endCall', 'pocketEvidence', ['keepCall', 'openCallControls'], 'keepCall');
  if (f['direction'] !== 'outgoing' || (f['callState'] !== 'dialing' && f['callState'] !== 'ringing')) {
    return fixedPolicy(p, quietGate('not an outgoing call that is still dialing or ringing', 'keepCall', 'insufficientEvidence'));
  }
  if (f['emergency'] === 'service') {
    return fixedPolicy(p, quietGate('emergency service call is always exempt', 'keepCall', 'emergencyExempt'));
  }
  if (f['emergency'] === 'unknown') {
    return fixedPolicy(p, quietGate('call could not be classified, so it stays quiet', 'keepCall', 'insufficientEvidence'));
  }
  if (f['emergency'] === 'personalEmergencyContact') {
    const advisory: boolean = yes(f['pocketEvidence']);
    return fixedPolicy(p, new Fixed(
      advisory ? 'personal emergency contact with pocket evidence: advisory only, never ends the call'
        : 'personal emergency contact without pocket evidence stays quiet',
      advisory ? 'warning' : 'quiet', 'keepCall',
      advisory ? ['pocketEvidence', 'emergencyExempt'] : ['emergencyExempt'],
      advisory ? ['keepCall', 'openCallControls'] : []));
  }
  if (yes(f['pocketEvidence'])) p.terms.push(new Term('pocket or accidental-touch evidence', 3));
  if (yes(f['unusualAction'])) p.terms.push(new Term('call started in an unusual way', 2));
  p.evidenceOk = yes(f['pocketEvidence']);
  p.evidenceNote = 'pocket evidence is required; an unusual action alone is not enough';
  return p;
}

function wifiPolicy(o: ObservationV1): Policy {
  const f = o.facts;
  const fresh: boolean = yes(f['freshKnownNetwork']);
  const saved: boolean = yes(f['savedPlaceMatch']);
  const wifiOff: boolean = f['wifiOn'] === 'no';
  const wifiOn: boolean = yes(f['wifiOn']);
  if (f['transport'] === 'offline') {
    const p = policy('useKnownWifi', 'familiarWifiWhileOffline', ['useKnownWifi', 'stayOffline'], 'stayOffline');
    if (yes(f['osReconnecting'])) return fixedPolicy(p, quietGate('the system is already reconnecting', 'continue', 'nativeHandled'));
    p.evidenceOk = o.target === 'oniro' && wifiOn && saved && fresh && yes(f['phoneInUse']) &&
      f['osReconnecting'] === 'no' && f['declinedThisVisit'] === 'no';
    p.evidenceNote = 'offline and disconnected with a fresh sighting of the enrolled access point';
    if (p.evidenceOk) p.terms.push(new Term('enrolled access point visible while offline', 4));
    return p;
  }
  const p = wifiOff
    ? policy('turnOnWifi', fresh ? 'knownNetworkAvailable' : 'usualWifiHere', ['turnOnWifi', 'keepMobileData'], 'keepMobileData')
    : policy('useKnownWifi', 'knownNetworkAvailable', ['useKnownWifi', 'keepMobileData'], 'keepMobileData');
  if (yes(f['osReconnecting'])) return fixedPolicy(p, quietGate('the system is already reconnecting', 'continue', 'nativeHandled'));
  if (!yes(f['phoneInUse'])) return fixedPolicy(p, quietGate('phone is not in use', 'keepMobileData', 'insufficientEvidence'));
  if (f['transport'] !== 'cellular') return fixedPolicy(p, quietGate('already on Wi-Fi or transport unknown', 'keepMobileData', 'insufficientEvidence'));
  if (yes(f['declinedThisVisit'])) return fixedPolicy(p, quietGate('owner already declined during this visit', 'keepMobileData', 'insufficientEvidence'));
  if (!wifiOff && !wifiOn) return fixedPolicy(p, quietGate('Wi-Fi state unknown', 'keepMobileData', 'insufficientEvidence'));
  if (saved) p.terms.push(new Term('owner-saved place matches', 2));
  if (fresh) p.terms.push(new Term('fresh evidence a known network is in range', 2));
  p.evidenceOk = wifiOff ? (saved || fresh) : fresh;
  p.evidenceNote = wifiOff ? 'needs the owner-saved place or fresh known-network evidence'
    : 'Wi-Fi is on, so a warning needs fresh known-network evidence';
  p.usesRoutine = saved;
  return p;
}

function stuckPolicy(o: ObservationV1): Policy {
  const f = o.facts;
  const p = policy('goHome', 'twoUnusualSigns', ['goHome', 'keepGoing'], 'keepGoing');
  if (yes(f['madeProgress'])) return fixedPolicy(p, quietGate('the owner is making progress', 'keepGoing', 'insufficientEvidence'));
  const names: string[] = ['repeatedBack', 'screenCycle', 'retryWithoutProgress'];
  const labels: string[] = ['repeated back navigation', 'cycling through the same screens', 'retrying without progress'];
  let seen: number = 0;
  for (let i = 0; i < names.length; i++) {
    if (yes(f[names[i]])) { p.terms.push(new Term(labels[i], 2)); seen++; }
  }
  p.evidenceOk = seen >= 2;
  p.evidenceNote = 'two distinct navigation signals are required';
  return p;
}

function scamPolicy(o: ObservationV1): Policy {
  const f = o.facts;
  const p = policy('verifySeparately', 'multipleScamCues', ['verifySeparately', 'dismiss'], 'continue');
  if (yes(f['nativeWarning'])) return fixedPolicy(p, quietGate('a native warning is already showing', 'continue', 'nativeHandled'));
  if (f['method'] === 'unreadable') return fixedPolicy(p, quietGate('screen content could not be read locally', 'continue', 'insufficientEvidence'));
  let cues: number = 0;
  if (yes(f['credentialRequest'])) { p.terms.push(new Term('asks for credentials', 3)); cues++; }
  if (yes(f['unusualPayment'])) { p.terms.push(new Term('unusual payment request', 3)); cues++; }
  if (yes(f['urgency'])) { p.terms.push(new Term('urgent pressure', 2)); cues++; }
  if (f['method'] === 'ocr') p.terms.push(new Term('read by OCR, less reliable than text', -1));
  p.evidenceOk = cues >= 2;
  p.evidenceNote = 'at least two separate scam cues must agree locally';
  return p;
}

function familyPolicy(o: ObservationV1): Policy {
  const f = o.facts;
  const p = policy('callBack', 'mistakenLocalDecline', ['callBack', 'dismiss'], 'continue');
  if (f['direction'] !== 'incoming' || !yes(f['selectedFamily'])) {
    return fixedPolicy(p, quietGate('not an incoming call from a selected family contact', 'continue', 'insufficientEvidence'));
  }
  if (f['disconnectCause'] === 'missed') {
    p.warnReason = 'missedFamilyCall';
    p.terms.push(new Term('confirmed unanswered call from the selected family contact', 6));
    p.evidenceOk = true;
    p.evidenceNote = 'the call record confirms an unanswered incoming family call';
    return p;
  }
  if (f['disconnectCause'] !== 'localReject') {
    return fixedPolicy(p, quietGate('the owner did not reject it locally', 'continue', 'insufficientEvidence'));
  }
  p.terms.push(new Term('owner rejected a selected family call', 2));
  if (yes(f['mistouch'])) p.terms.push(new Term('separate mistouch evidence', 3));
  if (yes(f['unusualAction'])) p.terms.push(new Term('rejection looked unusual for this owner', 2));
  p.evidenceOk = yes(f['mistouch']);
  p.evidenceNote = 'mistouch evidence is required beyond the decline itself';
  return p;
}

function policyFor(o: ObservationV1): Policy {
  if (o.feature === 'outgoingCall') return outgoingCallPolicy(o);
  if (o.feature === 'wifi') return wifiPolicy(o);
  if (o.feature === 'stuck') return stuckPolicy(o);
  if (o.feature === 'scam') return scamPolicy(o);
  return familyPolicy(o);
}

function isCount(value: number): boolean { return Number.isSafeInteger(value) && value >= 0; }
function isOpaque(value: string | null): boolean { return value !== null && /^[a-z][a-z0-9_-]{0,47}$/i.test(value); }
const OBSERVATION_KEYS: string[] = ['version', 'incidentId', 'generation', 'feature', 'origin', 'atMs', 'target', 'subjectId', 'context', 'facts'];
export function isObservation(o: ObservationV1): boolean {
  if (o === null || o === undefined) return false;
  const keys: string[] = Object.keys(o);
  if (keys.length !== OBSERVATION_KEYS.length) return false;
  for (let i = 0; i < OBSERVATION_KEYS.length; i++) if (keys.indexOf(OBSERVATION_KEYS[i]) < 0) return false;
  if (o.version !== 1 || FEATURES.indexOf(o.feature) < 0 || !isOpaque(o.incidentId) || !isCount(o.generation) || !isCount(o.atMs)) return false;
  if (['fixture', 'emulator-input', 'native'].indexOf(o.origin) < 0 || ['oniro', 'pura70'].indexOf(o.target) < 0) return false;
  if (!(o.subjectId === null || isOpaque(o.subjectId))) return false;
  const c = o.context;
  if (c === null || c === undefined || BANDS.indexOf(c.localTimeBand) < 0) return false;
  if (!(c.bucketId === null || /^ctx-[0-9a-f]{16}$/.test(c.bucketId))) return false;
  const allowed: Record<string, string[]> = FACT_VALUES[o.feature];
  const names: string[] = Object.keys(allowed);
  const given: string[] = Object.keys(o.facts);
  if (given.length !== names.length) return false;
  for (let i = 0; i < names.length; i++) {
    const value: string = o.facts[names[i]];
    if (value === undefined || allowed[names[i]].indexOf(value) < 0) return false;
  }
  return true;
}
function sameIncident(a: ObservationV1 | DecisionV1 | FeedbackV1, b: ObservationV1 | DecisionV1 | FeedbackV1): boolean {
  return a.version === 1 && b.version === 1 && a.feature === b.feature && a.incidentId === b.incidentId && a.generation === b.generation;
}
function capabilityAllows(cap: CapabilityV1 | null, target: string, build: string, operation: string): boolean {
  return cap !== null && cap.version === 1 && cap.target === target && cap.build === build && build.length > 0
    && cap.operation === operation && cap.status === 'available' && cap.permission === 'granted' && cap.evidence === 'native';
}

function rowKey(o: ObservationV1): RowKey | null {
  if (o.feature !== 'wifi') return new RowKey(null, 'any');
  if (o.context.bucketId === null || o.context.localTimeBand === 'unknown') return null;
  return new RowKey(o.context.bucketId, o.context.localTimeBand);
}
function findRow(profile: OwnerProfile, feature: string, key: RowKey | null): RowRef {
  const ref = new RowRef();
  if (key === null) return ref;
  for (let i = 0; i < profile.routines.length; i++) {
    const r = profile.routines[i];
    if (r.feature === feature && r.bucketId === key.bucketId && r.localTimeBand === key.band) { ref.row = r; break; }
  }
  return ref;
}
class RowRef { row: RoutineRow | null = null; }

function guardAllowed(o: ObservationV1, options: DecideOptions): boolean {
  const ops: string[] = ['conditionalEnd', 'callDetails', 'overlay'];
  for (let i = 0; i < ops.length; i++) {
    let found: CapabilityV1 | null = null;
    for (let j = 0; j < options.capabilities.length; j++) {
      const c = options.capabilities[j];
      if (c.operation === ops[i] && c.target === o.target && c.build === options.build) { found = c; break; }
    }
    if (!capabilityAllows(found, o.target, options.build, ops[i])) return false;
  }
  return true;
}

function newDecision(o: ObservationV1, kind: string, intent: string, score: number, reasons: string[], choices: string[], mode: string): DecisionV1 {
  const d = new DecisionV1();
  d.feature = o.feature; d.incidentId = o.incidentId; d.generation = o.generation;
  d.kind = kind; d.predictedIntent = intent; d.score = score; d.reasons = reasons; d.choices = choices; d.mode = mode;
  return d;
}
function clamp(value: number, low: number, high: number): number { return Math.min(high, Math.max(low, value)); }

function isAmbiguous(evidenceOk: boolean, score: number, correction: number): boolean {
  return evidenceOk && score >= 2 && score < WARN_AT && correction >= 0;
}

/** Pure scoring step. CalmGuardModel adds duplicate suppression and learning. */
export function evaluate(observation: ObservationV1, profile: OwnerProfile, options: DecideOptions,
    stage2: Stage2Opinion | null = null): Evaluation {
  if (!isObservation(observation)) throw new Error('Expected a valid v1 observation.');
  const p = policyFor(observation);
  const trace = new Trace();
  trace.feature = observation.feature;
  if (p.fixed !== null) {
    const fixed: Fixed = p.fixed;
    const warning: boolean = fixed.kind === 'warning';
    trace.fixedRule = fixed.rule; trace.score = warning ? WARN_AT : 0; trace.evidenceNote = fixed.rule;
    trace.evidenceOk = warning; trace.mode = warning ? 'advisory' : 'none';
    const decision = warning
      ? newDecision(observation, 'warning', fixed.intent, WARN_AT, fixed.reasons, fixed.choices, 'advisory')
      : newDecision(observation, 'quiet', fixed.intent, 0, [fixed.reasons[0]], [], 'none');
    return new Evaluation(decision, trace);
  }
  const ref = findRow(profile, observation.feature, rowKey(observation));
  const row: RoutineRow | null = ref.row;
  const routineUses: number = p.usesRoutine && row !== null ? Math.max(0, row.verifiedUses) : 0;
  const routinePoints: number = Math.min(MAX_ROUTINE_POINTS, routineUses);
  const correction: number = row !== null ? clamp(row.correction, -CORRECTION_LIMIT, CORRECTION_LIMIT) : 0;
  let prior: number = 0;
  for (let i = 0; i < p.terms.length; i++) prior += p.terms[i].points;
  const ruleScore: number = p.evidenceOk ? prior + routinePoints + correction : prior;
  let score = ruleScore;
  // The established integer scorer owns clear decisions. Fusion can only offer an advisory
  // in the narrow band where hard evidence is present but the rule score is inconclusive.
  if (isAmbiguous(p.evidenceOk, ruleScore, correction)) {
    const habit = row?.habit ?? createHabitRow(observation.feature, row?.bucketId ?? null, row?.localTimeBand ?? 'any');
    const fused = fuseDecision(habit, p.evidenceOk, stage2);
    if (fused.shouldWarn) score = fused.score;
  }
  const learnedQuiet: boolean = correction <= -CORRECTION_LIMIT;
  const warn: boolean = p.evidenceOk && score >= WARN_AT && !learnedQuiet;
  let mode: string = warn ? 'advisory' : 'none';
  let choices: string[] = p.warnChoices;
  if (warn && observation.feature === 'outgoingCall' && ruleScore >= GUARD_AT && guardAllowed(observation, options)) {
    mode = 'guardedTimeout';
    choices = ['keepCall', 'endCall', 'openCallControls'];
  }
  trace.terms = p.terms; trace.routineUses = routineUses; trace.routinePoints = routinePoints; trace.correction = correction;
  trace.score = score; trace.evidenceNote = p.evidenceNote; trace.evidenceOk = p.evidenceOk; trace.learnedQuiet = learnedQuiet; trace.mode = mode;
  const quietReason: string = learnedQuiet && p.evidenceOk && observation.feature === 'wifi' ? 'routinePrefersMobile' : p.quietReason;
  const decision = warn
    ? newDecision(observation, 'warning', p.warnIntent, score, [p.warnReason], choices, mode)
    : newDecision(observation, 'quiet', p.quietIntent, score, [quietReason], [], 'none');
  return new Evaluation(decision, trace);
}

function copyDecision(d: DecisionV1): DecisionV1 {
  const c = new DecisionV1();
  c.feature = d.feature; c.incidentId = d.incidentId; c.generation = d.generation; c.kind = d.kind;
  c.predictedIntent = d.predictedIntent; c.score = d.score; c.reasons = d.reasons.slice(); c.choices = d.choices.slice(); c.mode = d.mode;
  return c;
}
function copyTrace(t: Trace): Trace {
  const c = new Trace();
  c.feature = t.feature; c.fixedRule = t.fixedRule; c.terms = t.terms.map((x: Term) => new Term(x.label, x.points));
  c.routineUses = t.routineUses; c.routinePoints = t.routinePoints; c.correction = t.correction; c.score = t.score;
  c.threshold = t.threshold; c.evidenceNote = t.evidenceNote; c.evidenceOk = t.evidenceOk; c.learnedQuiet = t.learnedQuiet;
  c.suppressed = t.suppressed; c.mode = t.mode;
  return c;
}
function copyEvaluation(e: Evaluation): Evaluation { return new Evaluation(copyDecision(e.decision), copyTrace(e.trace)); }
function copyProfile(p: OwnerProfile): OwnerProfile {
  const out = new OwnerProfile();
  for (let i = 0; i < p.routines.length; i++) {
    const r = new RoutineRow();
    r.feature = p.routines[i].feature; r.bucketId = p.routines[i].bucketId; r.localTimeBand = p.routines[i].localTimeBand;
    r.verifiedUses = p.routines[i].verifiedUses; r.correction = p.routines[i].correction;
    const habit = p.routines[i].habit;
    if (habit !== undefined) {
      r.habit = createHabitRow(r.feature, r.bucketId, r.localTimeBand);
      r.habit.pHabit = habit.pHabit;
      r.habit.obsCount = habit.obsCount;
    }
    out.routines.push(r);
  }
  return out;
}

// The optional runner dispatches work off the UI thread and returns its local result asynchronously.
export type Stage2Runner = (observation: ObservationV1) => Promise<Stage2Opinion | null>;

async function boundedOpinion(o: ObservationV1, now: () => number, run: Stage2Runner): Promise<Stage2Opinion | null> {
  let timer = -1;
  try {
    const started = now();
    const timeout = new Promise<Stage2Opinion | null>((resolve) => {
      timer = setTimeout(() => resolve(null), STAGE2_BUDGET_MS);
    });
    const opinion = await Promise.race([timeout, run(o)]);
    const elapsed = now() - started;
    return elapsed >= 0 && elapsed <= STAGE2_BUDGET_MS ? opinion : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Per-owner model: aggregates, explicit feedback, duplicate suppression and toggles. */
export class CalmGuardModel {
  profile: OwnerProfile;
  private enabled: Map<string, boolean> = new Map<string, boolean>();
  private seen: Map<string, Evaluation> = new Map<string, Evaluation>();
  private seenOrder: string[] = [];
  private pending: Map<string, DecisionV1> = new Map<string, DecisionV1>();
  private pendingOrder: string[] = [];
  private corrected: Set<string> = new Set<string>();
  private lastWarning: Map<string, number> = new Map<string, number>();
  private stage2Epoch: number = 0;

  constructor(profile: OwnerProfile | null = null) {
    this.profile = profile === null ? new OwnerProfile() : copyProfile(profile);
    for (let i = 0; i < FEATURES.length; i++) this.enabled.set(FEATURES[i], true);
  }
  isEnabled(feature: string): boolean { return this.enabled.get(feature) === true; }
  // A disabled protection stops deciding and learning, and its pending feedback is void.
  setEnabled(feature: string, enabled: boolean): void {
    this.enabled.set(feature, enabled);
    if (enabled) return;
    this.stage2Epoch += 1;
    const prefix: string = feature + '|';
    this.pendingOrder = this.pendingOrder.filter((k: string) => !k.startsWith(prefix));
    this.seenOrder = this.seenOrder.filter((k: string) => !k.startsWith(prefix));
    for (const k of Array.from(this.pending.keys())) if (k.startsWith(prefix)) this.pending.delete(k);
    for (const k of Array.from(this.seen.keys())) if (k.startsWith(prefix)) this.seen.delete(k);
    for (const k of Array.from(this.lastWarning.keys())) if (k.startsWith(prefix)) this.lastWarning.delete(k);
  }
  // Returns aggregates and weights to the starting state. Toggles stay as the owner set them.
  reset(): void {
    this.stage2Epoch += 1;
    for (const row of this.profile.routines) if (row.habit !== undefined) resetHabitRow(row.habit);
    this.profile = new OwnerProfile();
    this.seen.clear(); this.seenOrder = []; this.pending.clear(); this.pendingOrder = [];
    this.corrected.clear(); this.lastWarning.clear();
  }

  decide(observation: ObservationV1, options: DecideOptions = new DecideOptions()): Evaluation {
    return this.decideWithOpinion(observation, options, null);
  }

  async decideWithStage2(observation: ObservationV1, options: DecideOptions, now: () => number,
      run: Stage2Runner | null): Promise<Evaluation> {
    if (run === null) return this.decide(observation, options);
    if (!isObservation(observation)) throw new Error('Expected a valid v1 observation.');
    const id = observation.feature + '|' + observation.incidentId + '|' + observation.generation;
    if (!this.isEnabled(observation.feature) || this.seen.has(id) || this.coolingDown(observation)) {
      return this.decide(observation, options);
    }
    const trace = evaluate(observation, this.profile, options).trace;
    if (trace.fixedRule !== null || !isAmbiguous(trace.evidenceOk, trace.score, trace.correction)) {
      return this.decide(observation, options);
    }
    const epoch = this.stage2Epoch;
    const opinion = await boundedOpinion(observation, now, run);
    return this.decideWithOpinion(observation, options, epoch === this.stage2Epoch ? opinion : null);
  }

  private coolingDown(o: ObservationV1): boolean {
    const key = rowKey(o);
    const last = this.lastWarning.get(o.feature + '|' + (key?.bucketId ?? 'all'));
    return last !== undefined && !(o.atMs - last >= COOLDOWN_MS);
  }

  private decideWithOpinion(observation: ObservationV1, options: DecideOptions, stage2: Stage2Opinion | null): Evaluation {
    if (!isObservation(observation)) throw new Error('Expected a valid v1 observation.');
    const id: string = observation.feature + '|' + observation.incidentId + '|' + observation.generation;
    const cached = this.seen.get(id);
    if (cached !== undefined) return copyEvaluation(cached);
    let result: Evaluation;
    if (!this.isEnabled(observation.feature)) {
      result = this.disabledResult(observation);
    } else {
      const coolingDown = this.coolingDown(observation);
      result = evaluate(observation, this.profile, options, coolingDown ? null : stage2);
      const key = rowKey(observation);
      const coolKey: string = observation.feature + '|' + (key !== null && key.bucketId !== null ? key.bucketId : 'all');
      const isWarning: boolean = result.decision.kind === 'warning';
      const exempt: boolean = result.decision.reasons.indexOf('emergencyExempt') >= 0;
      if (isWarning && !exempt && coolingDown) {
        result = this.suppressResult(observation, result, 'a warning for this protection and context was shown moments ago');
      } else if (isWarning && !exempt) {
        this.lastWarning.set(coolKey, observation.atMs);
      }
    }
    this.seen.set(id, result); this.seenOrder.push(id);
    if (result.decision.kind === 'warning') this.remember(id, result.decision);
    if (this.seen.size > 64) { const oldest = this.seenOrder.shift(); if (oldest !== undefined) this.seen.delete(oldest); }
    return copyEvaluation(result);
  }

  private disabledResult(o: ObservationV1): Evaluation {
    const p = policyFor(o);
    const trace = new Trace();
    trace.feature = o.feature; trace.fixedRule = 'protection is turned off'; trace.evidenceNote = 'protection is turned off';
    return new Evaluation(newDecision(o, 'quiet', p.quietIntent, 0, ['disabled'], [], 'none'), trace);
  }
  private suppressResult(o: ObservationV1, from: Evaluation, why: string): Evaluation {
    const p = policyFor(o);
    const trace = copyTrace(from.trace);
    trace.suppressed = why; trace.mode = 'none';
    return new Evaluation(newDecision(o, 'quiet', p.quietIntent, from.decision.score, ['insufficientEvidence'], [], 'none'), trace);
  }
  private remember(id: string, decision: DecisionV1): void {
    this.pending.set(id, decision); this.pendingOrder.push(id);
    if (this.pending.size > 32) { const oldest = this.pendingOrder.shift(); if (oldest !== undefined) this.pending.delete(oldest); }
  }

  /** Owner clearly did the thing on their own, such as turning Wi-Fi on at their saved place. */
  learnIntended(feature: string, context: RoutineContextV1): void {
    if (feature !== 'wifi' || !this.isEnabled(feature) || context.bucketId === null || context.localTimeBand === 'unknown') return;
    const key = new RowKey(context.bucketId, context.localTimeBand);
    const ref = findRow(this.profile, feature, key);
    let row: RoutineRow | null = ref.row;
    if (row === null) {
      row = new RoutineRow();
      row.feature = feature; row.bucketId = key.bucketId; row.localTimeBand = key.band;
      this.profile.routines.push(row);
    }
    row.verifiedUses = Math.min(MAX_STORED_USES, row.verifiedUses + 1);
    if (row.correction < 0) row.correction += 1;
  }

  /** Only an explicit right/wrong answer to the current warning moves a weight. */
  applyFeedback(observation: ObservationV1, decision: DecisionV1, feedback: FeedbackV1, trackHabit: boolean = false): boolean {
    if (!isObservation(observation) || !sameIncident(observation, decision) || !sameIncident(decision, feedback)) return false;
    if (feedback.event !== 'correction' || decision.kind !== 'warning' || !this.isEnabled(decision.feature)) return false;
    if (decision.reasons.indexOf('emergencyExempt') >= 0) return false; // emergency rules are fixed
    const id: string = decision.feature + '|' + decision.incidentId + '|' + decision.generation;
    const pending = this.pending.get(id);
    if (pending === undefined || pending.predictedIntent !== decision.predictedIntent || pending.score !== decision.score) return false;
    const key = rowKey(observation);
    if (key === null || this.corrected.has(id)) return false;
    this.corrected.add(id);
    this.pending.delete(id);
    this.pendingOrder = this.pendingOrder.filter((k: string) => k !== id);
    const ref = findRow(this.profile, decision.feature, key);
    let row: RoutineRow | null = ref.row;
    if (row === null) {
      row = new RoutineRow();
      row.feature = decision.feature; row.bucketId = key.bucketId; row.localTimeBand = key.band;
      this.profile.routines.push(row);
    }
    row.correction = clamp(row.correction + (feedback.predictedCorrectly ? 1 : -1), -CORRECTION_LIMIT, CORRECTION_LIMIT);
    if (trackHabit) {
      const habit = row.habit ?? createHabitRow(row.feature, row.bucketId, row.localTimeBand);
      recordExplicitFeedback(habit, feedback.predictedCorrectly);
      row.habit = habit;
    }
    return true;
  }
}
