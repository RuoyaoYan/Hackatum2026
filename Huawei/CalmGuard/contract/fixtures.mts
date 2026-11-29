import type { Choice, DecisionV1, Feature, ObservationV1, Reason } from './v1.mts';

export class FakeClock {
  #ms = 0;
  now(): number { return this.#ms; }
  advance(ms: number): void {
    if (!Number.isSafeInteger(ms) || ms < 0 || !Number.isSafeInteger(this.#ms + ms)) {
      throw new RangeError('Advance the monotonic clock by whole, nonnegative milliseconds.');
    }
    this.#ms += ms;
  }
}
export interface FixtureV1 {
  version: 1;
  name: string;
  observation: ObservationV1;
  expected: DecisionV1;
}
// Golden input/output examples for independent adapters. Scores are synthetic examples.
function pair<F extends Feature>(name: string, feature: F,
    facts: Extract<ObservationV1, { feature: F }>['facts'],
    predictedIntent: Choice | 'continue', reason: Reason, choices: Choice[] = []): FixtureV1 {
  const identity = { version: 1, feature, incidentId: name, generation: 0 } as const;
  return {
    version: 1, name,
    observation: {
      ...identity, origin: 'fixture', target: 'oniro', atMs: 0, subjectId: 'subject-a', facts,
      context: feature === 'wifi' ? { bucketId: 'ctx-0000000000000001', localTimeBand: 'morning' }
        : { bucketId: null, localTimeBand: 'unknown' },
    } as ObservationV1,
    expected: {
      ...identity, kind: choices.length ? 'warning' : 'quiet', predictedIntent,
      score: choices.length ? 6 : 0, reasons: [reason], choices, mode: choices.length ? 'advisory' : 'none',
    },
  };
}
const pocketCall = { direction: 'outgoing', callState: 'dialing', emergency: 'ordinary',
  pocketEvidence: 'yes', unusualAction: 'yes' } as const;
const savedPlace = { transport: 'cellular', wifiOn: 'no', savedPlaceMatch: 'yes', freshKnownNetwork: 'unknown',
  osReconnecting: 'no', declinedThisVisit: 'no', phoneInUse: 'yes' } as const;
const familyDecline = { direction: 'incoming', selectedFamily: 'yes', disconnectCause: 'localReject',
  mistouch: 'yes', unusualAction: 'no' } as const;
export const fixtures = {
  pocketCall: pair('pocket-call', 'outgoingCall', pocketCall, 'endCall', 'pocketEvidence',
    ['keepCall', 'openCallControls']),
  emergencyCall: pair('emergency-call', 'outgoingCall', { ...pocketCall, emergency: 'service' },
    'keepCall', 'emergencyExempt'),
  savedPlace: pair('saved-place', 'wifi', savedPlace, 'turnOnWifi', 'usualWifiHere', ['turnOnWifi', 'keepMobileData']),
  nativeReconnect: pair('native-reconnect', 'wifi', { ...savedPlace, osReconnecting: 'yes' },
    'continue', 'nativeHandled'),
  navigationLoop: pair('navigation-loop', 'stuck', { repeatedBack: 'yes', screenCycle: 'yes',
    retryWithoutProgress: 'no', madeProgress: 'no' }, 'goHome', 'twoUnusualSigns', ['goHome', 'keepGoing']),
  reading: pair('ordinary-reading', 'stuck', { repeatedBack: 'no', screenCycle: 'no',
    retryWithoutProgress: 'no', madeProgress: 'no' }, 'keepGoing', 'insufficientEvidence'),
  scamRequest: pair('scam-request', 'scam', { method: 'text', urgency: 'yes', credentialRequest: 'yes',
    unusualPayment: 'no', nativeWarning: 'no' }, 'verifySeparately', 'multipleScamCues', ['verifySeparately', 'dismiss']),
  benignNotice: pair('benign-notice', 'scam', { method: 'text', urgency: 'yes', credentialRequest: 'no',
    unusualPayment: 'no', nativeWarning: 'no' }, 'continue', 'insufficientEvidence'),
  familyDecline: pair('family-decline', 'familyCallback', familyDecline, 'callBack', 'mistakenLocalDecline',
    ['callBack', 'dismiss']),
  remoteHangup: pair('remote-hangup', 'familyCallback', { ...familyDecline, disconnectCause: 'remoteEnd' },
    'continue', 'insufficientEvidence'),
};
