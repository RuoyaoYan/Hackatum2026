/** Wire vocabulary. All times are monotonic milliseconds within one run. */
export const featureIds = ['outgoingCall', 'wifi', 'stuck', 'scam', 'familyCallback'] as const;
export type Feature = typeof featureIds[number];
export type Target = 'oniro' | 'pura70';
export type Origin = 'fixture' | 'emulator-input' | 'native';
const flag = ['yes', 'no', 'unknown'] as const;
const direction = ['outgoing', 'incoming', 'unknown'] as const;
const callState = ['dialing', 'ringing', 'connected', 'disconnected', 'unknown'] as const;
const emergency = ['ordinary', 'service', 'personalEmergencyContact', 'unknown'] as const;

// Only these coarse, categorical facts cross the adapter boundary.
export const factValues = {
  outgoingCall: { direction, callState, emergency, pocketEvidence: flag, unusualAction: flag },
  wifi: {
    transport: ['cellular', 'wifi', 'offline', 'unknown'], wifiOn: flag, savedPlaceMatch: flag,
    freshKnownNetwork: flag, osReconnecting: flag, declinedThisVisit: flag, phoneInUse: flag,
  },
  stuck: { repeatedBack: flag, screenCycle: flag, retryWithoutProgress: flag, madeProgress: flag },
  scam: {
    method: ['text', 'ocr', 'unreadable'], urgency: flag, credentialRequest: flag,
    unusualPayment: flag, nativeWarning: flag,
  },
  familyCallback: {
    direction, selectedFamily: flag, disconnectCause: ['localReject', 'missed', 'remoteEnd', 'unknown'],
    mistouch: flag, unusualAction: flag,
  },
} as const;

type Facts<F extends Feature> = {
  [K in keyof typeof factValues[F]]: typeof factValues[F][K] extends readonly (infer V)[] ? V : never
};
export interface IncidentV1 {
  version: 1;
  feature: Feature;
  incidentId: string;
  generation: number;
}
export const localTimeBands = ['morning', 'afternoon', 'evening', 'night', 'unknown'] as const;
export interface RoutineContextV1 {
  // Random token for one owner's consented context in this protection, across episodes.
  bucketId: string | null;
  localTimeBand: typeof localTimeBands[number];
}
export type ObservationV1 = {
  [F in Feature]: IncidentV1 & {
    feature: F;
    origin: Origin;
    target: Target;
    atMs: number;
    // A short-lived, opaque identifier. Never use a number, contact, address or screen text.
    subjectId: string | null;
    context: RoutineContextV1;
    facts: Facts<F>;
  }
}[Feature];

export const choices = {
  outgoingCall: ['keepCall', 'endCall', 'openCallControls'],
  wifi: ['turnOnWifi', 'useKnownWifi', 'keepMobileData', 'stayOffline'],
  stuck: ['goHome', 'keepGoing'],
  scam: ['verifySeparately', 'dismiss'],
  familyCallback: ['callBack', 'dismiss'],
} as const;
export type Choice = typeof choices[Feature][number];
export const reasonCodes = [
  'pocketEvidence', 'usualWifiHere', 'knownNetworkAvailable', 'familiarWifiWhileOffline', 'twoUnusualSigns',
  'multipleScamCues', 'mistakenLocalDecline', 'missedFamilyCall', 'emergencyExempt', 'insufficientEvidence',
  'nativeHandled', 'routinePrefersMobile', 'disabled',
] as const;
export type Reason = typeof reasonCodes[number];
export type DecisionV1 = IncidentV1 & {
  kind: 'quiet' | 'warning';
  predictedIntent: Choice | 'continue';
  score: number;
  reasons: readonly Reason[];
  choices: readonly Choice[];
  mode: 'none' | 'advisory' | 'guardedTimeout';
};
export type FeedbackV1 = IncidentV1 & (
  | { event: 'choice'; choice: Choice }
  | { event: 'correction'; predictedCorrectly: boolean }
  | { event: 'dismissed' | 'expired' }
);
export type PresentationV1 = IncidentV1 & { event: 'operable' | 'lost'; atMs: number };
export type ActionResultV1 = IncidentV1 & {
  outcome: 'completed' | 'noLongerApplicable' | 'denied' | 'unavailable' | 'unknown';
};
export interface ConditionalEndV1 extends IncidentV1 {
  feature: 'outgoingCall';
  target: Target;
  build: string;
  subjectId: string;
  action: 'endIfStillDialingOrRinging';
}
export interface OwnerSettingsV1 {
  version: 1;
  protections: Record<Feature, { enabled: boolean; generation: number }>;
  automaticScamChecks: boolean;
}
export const operations = ['callDetails', 'explicitLocalReject', 'conditionalEnd', 'overlay',
  'nativeCallControls', 'nativeCallback', 'nativeHome', 'wifiSettings', 'savedPlace',
  'freshKnownNetwork', 'foregroundText', 'protectedCaptureExclusion', 'localOcr',
  'seniorModeEntry', 'accessibilityEntry'] as const;
export type Operation = typeof operations[number];
export interface CapabilityV1 {
  version: 1;
  target: Target;
  build: string;
  operation: Operation;
  status: 'available' | 'denied' | 'unsupported' | 'unverified';
  permission: 'granted' | 'denied' | 'unknown';
  evidence: 'native' | 'fixture' | 'unverified';
}
// A clean install has no grants or platform proofs. The native adapter owns these records.
export function capabilityAllows(cap: CapabilityV1 | undefined, target: Target, build: string,
    operation: Operation, evidence: 'native' | 'fixture'): boolean {
  return cap?.version === 1 && cap.target === target && cap.build === build && build.length > 0
    && cap.operation === operation && cap.status === 'available' && cap.permission === 'granted'
    && cap.evidence === evidence;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasKeys(obj: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
}
function includes(values: readonly string[], value: unknown): boolean {
  return typeof value === 'string' && values.includes(value);
}
function count(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}
function opaque(value: unknown): boolean {
  return typeof value === 'string' && /^[a-z][a-z0-9_-]{0,47}$/i.test(value);
}
function incident(value: Record<string, unknown>): boolean {
  return value.version === 1 && includes(featureIds, value.feature)
    && opaque(value.incidentId) && count(value.generation);
}
function routineContext(value: unknown): value is RoutineContextV1 {
  return record(value) && hasKeys(value, ['bucketId', 'localTimeBand'])
    && (value.bucketId === null || (typeof value.bucketId === 'string' && /^ctx-[0-9a-f]{16}$/.test(value.bucketId)))
    && includes(localTimeBands, value.localTimeBand);
}
export function isObservation(value: unknown): value is ObservationV1 {
  if (!record(value) || !hasKeys(value, ['version', 'incidentId', 'generation', 'feature', 'origin',
    'atMs', 'target', 'subjectId', 'context', 'facts']) || !incident(value) || !count(value.atMs)
    || !routineContext(value.context)
    || !includes(['fixture', 'emulator-input', 'native'], value.origin)
    || !includes(['oniro', 'pura70'], value.target)
    || !(value.subjectId === null || opaque(value.subjectId))) return false;
  const allowed = factValues[value.feature as Feature];
  const facts = value.facts;
  return record(facts) && hasKeys(facts, Object.keys(allowed))
    && Object.entries(allowed).every(([key, values]) => includes(values, facts[key]));
}
export function isDecision(value: unknown): value is DecisionV1 {
  if (!record(value) || !hasKeys(value, ['version', 'incidentId', 'generation', 'feature', 'kind',
    'predictedIntent', 'score', 'reasons', 'choices', 'mode']) || !incident(value)
    || typeof value.score !== 'number' || !Number.isFinite(value.score)
    || !Array.isArray(value.reasons) || !value.reasons.length || !value.reasons.every(v => includes(reasonCodes, v))
    || !Array.isArray(value.choices)) return false;
  const allowed = choices[value.feature as Feature];
  if (value.predictedIntent !== 'continue' && !includes(allowed, value.predictedIntent)) return false;
  if (value.kind === 'quiet') return value.mode === 'none' && value.choices.length === 0;
  if (value.kind !== 'warning' || value.choices.length === 0 || new Set(value.choices).size !== value.choices.length
    || !value.choices.every(v => includes(allowed, v))) return false;
  return value.mode === 'advisory' || (value.mode === 'guardedTimeout' && value.feature === 'outgoingCall'
    && value.choices.includes('keepCall') && value.choices.includes('endCall'));
}
export function sameIncident(a: IncidentV1, b: IncidentV1): boolean {
  return a.version === 1 && b.version === 1 && a.feature === b.feature
    && a.incidentId === b.incidentId && a.generation === b.generation;
}
