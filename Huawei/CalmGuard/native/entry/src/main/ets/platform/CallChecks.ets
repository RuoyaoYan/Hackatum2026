import { common } from '@kit.AbilityKit';
import type { BusinessError } from '@kit.BasicServicesKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import deviceInfo from '@ohos.deviceInfo';
import sensor from '@ohos.sensor';
import clock from '@ohos.systemDateTime';
import call from '@ohos.telephony.call';
import { ObservationV1 } from '../integrated/CalmGuardModel';
import { ownerDecision } from './OwnerModel';
import { warningHost } from '../warning/WarningHost';
import { openPhone } from './NativeChoices';

const FEATURE = 'outgoingCall';
const LISTEN_MS = 20000;
const SAMPLE_MS = 2000;
// Exact reserved fictional number used by the isolated CallTrial emulator fixture.
function isTrialNumber(number: string): boolean {
  return /^(?:\+?1)?2025550147$/.test(number);
}

let serial: number = 0;
let active: CallObservation | undefined;

class CallObservation {
  readonly incident = 'call-probe-' + (++serial);
  private context: common.UIAbilityContext;
  private generation: number;
  private enabled: () => boolean;
  private report: (message: string) => void;
  private usuallyFaceUp: boolean;
  private deadline: number = 0;
  private timer: number = -1;
  private callId: number = -1;
  private state: string = '';
  private classified: boolean = false;
  private pending: boolean = false;
  private presented: boolean = false;
  private nearAt: number = -1;
  private faceDownAt: number = -1;
  private callAt: number = -1;
  private callAttached: boolean = false;
  private nearAttached: boolean = false;
  private motionAttached: boolean = false;

  constructor(context: common.UIAbilityContext, generation: number, enabled: () => boolean,
      report: (message: string) => void, usuallyFaceUp: boolean) {
    this.context = context;
    this.generation = generation;
    this.enabled = enabled;
    this.report = report;
    this.usuallyFaceUp = usuallyFaceUp;
  }

  private now(): number {
    return clock.getUptime(clock.TimeType.STARTUP);
  }

  private current(): boolean {
    return active === this && this.enabled() && this.now() < this.deadline;
  }

  start(): void {
    try {
      this.deadline = this.now() + LISTEN_MS;
      call.on('callDetailsChange', this.onCall);
      this.callAttached = true;
      sensor.on(sensor.SensorId.PROXIMITY, this.onNear, { interval: 'normal' });
      this.nearAttached = true;
      sensor.on(sensor.SensorId.ACCELEROMETER, this.onMotion, { interval: 'normal' });
      this.motionAttached = true;
      this.timer = setTimeout(() => this.finish(this.classified ?
        'Call check ended. The target confirmed the reserved outgoing call.' :
        'Quiet. No eligible outgoing call was confirmed in 20 seconds.'), LISTEN_MS);
      this.report('Listening for the reserved virtual outgoing call and pocket evidence for 20 seconds.');
    } catch (error) {
      this.finish('Call check unavailable. Required call or sensor service returned ' + (error as BusinessError).code + '.');
    }
  }

  finish(message?: string): void {
    if (active !== this) return;
    active = undefined;
    clearTimeout(this.timer);
    // Each callback belongs to this subscription. Always release the others if one service has disappeared.
    try { if (this.callAttached) call.off('callDetailsChange', this.onCall); } catch {}
    try { if (this.nearAttached) sensor.off(sensor.SensorId.PROXIMITY, this.onNear); } catch {}
    try { if (this.motionAttached) sensor.off(sensor.SensorId.ACCELEROMETER, this.onMotion); } catch {}
    warningHost.endIncident(FEATURE, this.incident, this.generation);
    if (message) this.report(message);
  }

  private onNear = (reading: sensor.ProximityResponse): void => {
    if (active !== this) return;
    this.nearAt = reading.distance === 0 ? this.now() : -1;
    this.evaluate();
  };

  private onMotion = (reading: sensor.AccelerometerResponse): void => {
    if (active !== this) return;
    this.faceDownAt = reading.z <= -7 && Math.abs(reading.x) <= 4 && Math.abs(reading.y) <= 4 ? this.now() : -1;
    this.evaluate();
  };

  private onCall = (detail: call.CallAttributeOptions): void => {
    if (active !== this) return;
    const dialing = detail.callState === call.DetailedCallState.CALL_STATUS_DIALING;
    const alerting = detail.callState === call.DetailedCallState.CALL_STATUS_ALERTING;
    const cellular = detail.callType === call.CallType.TYPE_CS || detail.callType === call.CallType.TYPE_IMS;
    if (!this.current() || detail.isEcc !== false || !cellular || detail.callId < 0 ||
        detail.conferenceState !== call.ConferenceState.TEL_CONFERENCE_IDLE || !isTrialNumber(detail.accountNumber) ||
        (!dialing && !alerting) || (this.callId >= 0 && this.callId !== detail.callId)) {
      this.finish('Quiet. The call ended, changed, or could not be classified as the reserved outgoing call.');
      return;
    }
    // Require actual dialing before alerting; an unspecified ringing direction is insufficient.
    if (this.callId < 0 && !dialing) return;
    this.callId = detail.callId;
    this.state = dialing ? 'dialing' : 'ringing';
    this.callAt = this.now();
    if (!this.classified && !this.pending) {
      hilog.info(0x0000, 'CalmGuardCalls', 'Reserved virtual outgoing carrier call observed.');
      this.classify(detail.accountNumber, detail.accountId);
    } else {
      this.evaluate();
    }
  };

  private async classify(number: string, slotId: number): Promise<void> {
    this.pending = true;
    try {
      if (await call.isEmergencyPhoneNumber(number, { slotId: slotId })) {
        this.finish('Quiet. Emergency calls pass through.');
        return;
      }
      if (!this.current()) return;
      this.classified = true;
      hilog.info(0x0000, 'CalmGuardCalls', 'Native emergency check confirmed ordinary virtual call.');
      this.report('Reserved outgoing call confirmed. Waiting for fresh near and face-down evidence.');
      this.evaluate();
    } catch {
      this.finish('Quiet. The target could not confirm the emergency classification.');
    }
  }

  private evaluate(): void {
    if (!this.current()) {
      this.finish();
      return;
    }
    const now = this.now();
    const pocket = this.nearAt >= 0 && this.faceDownAt >= 0 &&
      now - this.nearAt <= SAMPLE_MS && now - this.faceDownAt <= SAMPLE_MS;
    if (this.presented) {
      if (!pocket) this.finish('Quiet. Pocket evidence cleared.');
      return;
    }
    if (!this.classified || !pocket || now - this.callAt > SAMPLE_MS) return;
    const observation = new ObservationV1();
    observation.feature = FEATURE;
    observation.generation = this.generation;
    observation.incidentId = this.incident;
    observation.origin = 'emulator-input';
    observation.target = 'oniro';
    observation.atMs = now;
    observation.subjectId = this.incident;
    observation.facts['direction'] = 'outgoing';
    observation.facts['callState'] = this.state;
    observation.facts['emergency'] = 'ordinary';
    observation.facts['pocketEvidence'] = 'yes';
    observation.facts['unusualAction'] = this.usuallyFaceUp ? 'yes' : 'unknown';
    const decision = ownerDecision(observation);
    if (decision.kind !== 'warning' || decision.mode !== 'advisory') {
      this.finish('Quiet. The observed pocket cue alone is below the owner profile threshold.');
      return;
    }
    this.presented = true;
    hilog.info(0x0000, 'CalmGuardCalls', 'Native pocket evidence and owner-confirmed posture produced an advisory.');
    warningHost.presentDecision(this.context, decision, false, (): boolean => this.current(),
      async (choice: string): Promise<string> => {
        if (!this.current()) return 'Observation expired.';
        if (choice === 'openCallControls') return openPhone(this.context, choice);
        return 'Kept the call.';
      }, (): void => this.finish());
  }
}

export function endCallCheck(feature?: string): void {
  if (!feature || feature === FEATURE) active?.finish();
}

export function beginCallCheck(context: common.UIAbilityContext, feature: string, generation: number,
    stillEnabled: () => boolean, onStatus: (message: string) => void, usuallyDialsFaceUp: boolean = false): void {
  if (!stillEnabled()) {
    onStatus('Enable this protection before starting a check.');
    return;
  }
  if (feature === 'familyCallback') {
    onStatus('Quiet. This target has no verified signal that you explicitly declined a selected family contact.');
    return;
  }
  if (feature !== FEATURE || deviceInfo.productModel !== 'ohos') {
    onStatus('The live call check is available on the isolated Oniro emulator only.');
    return;
  }
  endCallCheck();
  const observation = new CallObservation(context, generation, stillEnabled, onStatus, usuallyDialsFaceUp);
  active = observation;
  observation.start();
}
