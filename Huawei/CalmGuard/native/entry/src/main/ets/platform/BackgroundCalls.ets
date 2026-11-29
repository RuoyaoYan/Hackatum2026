import { abilityAccessCtrl, common } from '@kit.AbilityKit';
import call from '@ohos.telephony.call';
import sensor from '@ohos.sensor';
import deviceInfo from '@ohos.deviceInfo';
import clock from '@ohos.systemDateTime';
import { DecisionV1, ObservationV1 } from '../integrated/CalmGuardModel';
import { ownerDecision } from './OwnerModel';
import { callChoiceRevision, selectedFamily, subscriberNumber, usuallyFaceUp } from './CallOwnerState';
import { familyRecord } from './FamilyCallRecord';
import { warningHost } from '../warning/WarningHost';

export type CallWarningPresenter = (decision: DecisionV1, current: () => boolean, closed: () => void) => Promise<void>;
const OUT = 'outgoingCall';
const FAMILY = 'familyCallback';
const FRESH_MS = 2500;
let serial = 0;
let active: BackgroundCalls | undefined;
function now(): number { return clock.getUptime(clock.TimeType.STARTUP); }

class CallEpisode {
  readonly incident = 'carrier-' + now() + '-' + (++serial);
  readonly started = now();
  readonly wallStart = Date.now();
  readonly callId: number;
  readonly number: string;
  readonly slot: number;
  readonly feature: string;
  readonly generation: number;
  readonly optionRevision: number;
  deadline = 0;
  terminal = false;
  presented = false;
  alerting = false;
  near = -1;
  down = -1;
  timer = -1;
  retry = -1;
  stopSampling?: () => void;
  constructor(detail: call.CallAttributeOptions, feature: string, revision: number, optionRevision: number) {
    this.callId = detail.callId;
    this.number = detail.accountNumber;
    this.slot = detail.accountId;
    this.feature = feature;
    this.generation = revision;
    this.optionRevision = optionRevision;
  }
}

class BackgroundCalls {
  private context: common.Context;
  private consent: (feature: string) => boolean;
  private revision: (feature: string) => number;
  private present: CallWarningPresenter;
  private calls = new Set<number>();
  private episode?: CallEpisode;
  private attached = false;
  private sawIdle = false;
  private idleSince = -1;
  private sequence = 0;
  constructor(context: common.Context, consent: (feature: string) => boolean,
    revision: (feature: string) => number, present: CallWarningPresenter) {
    this.context = context; this.consent = consent; this.revision = revision; this.present = present;
  }
  start(): void {
    call.on('callDetailsChange', this.onDetail);
    this.attached = true;
    this.confirmIdle();
  }
  private async confirmIdle(): Promise<void> {
    const sequence = this.sequence;
    try {
      const busy = await call.hasCall();
      if (active === this && sequence === this.sequence && busy === false) {
        this.sawIdle = true;
        this.idleSince = now();
        this.calls.clear();
      }
    } catch { /* Wait for another native terminal event before attempting a new baseline. */ }
  }
  stop(): void {
    if (this.attached) {
      try { call.off('callDetailsChange', this.onDetail); } catch {}
    }
    this.attached = false;
    this.calls.clear();
    this.finish();
  }
  private finish(): void {
    const ep = this.episode;
    if (!ep) return;
    this.episode = undefined;
    clearTimeout(ep.timer);
    clearTimeout(ep.retry);
    ep.stopSampling?.();
    warningHost.endIncident(ep.feature, ep.incident, ep.generation);
  }
  private current(ep: CallEpisode): boolean {
    return active === this && this.episode === ep && now() <= ep.deadline &&
      this.consent(ep.feature) && this.revision(ep.feature) === ep.generation;
  }
  private permitted(ep: CallEpisode): boolean {
    if (!this.current(ep)) return false;
    try {
      if (callChoiceRevision(this.context, ep.feature) !== ep.optionRevision) return false;
      if (ep.feature === OUT) return usuallyFaceUp(this.context);
      return abilityAccessCtrl.createAtManager().checkAccessTokenSync(this.context.applicationInfo.accessTokenId,
        'ohos.permission.READ_CALL_LOG') === abilityAccessCtrl.GrantStatus.PERMISSION_GRANTED &&
        selectedFamily(this.context, ep.number);
    } catch { return false; }
  }
  private keepFor(ep: CallEpisode, duration: number): void {
    clearTimeout(ep.timer);
    ep.deadline = now() + duration;
    ep.timer = setTimeout(() => { if (this.episode === ep) this.finish(); }, duration);
  }
  private onDetail = (detail: call.CallAttributeOptions): void => {
    if (active !== this) return;
    try { this.handle(detail); } catch { this.finish(); }
  };
  private handle(detail: call.CallAttributeOptions): void {
    this.sequence++;
    if (!Number.isInteger(detail.callId) || detail.callId < 0) { this.finish(); return; }
    const state = detail.callState;
    const ep = this.episode;
    const existed = this.calls.has(detail.callId);
    if (state === call.DetailedCallState.CALL_STATUS_DISCONNECTED) {
      this.calls.delete(detail.callId);
      this.idleSince = now();
    }
    else this.calls.add(detail.callId);
    if (!this.sawIdle) {
      if (state === call.DetailedCallState.CALL_STATUS_DISCONNECTED) this.confirmIdle();
      return;
    }
    if (this.calls.size > 16) { stopBackgroundCalls(); return; }
    if (ep && detail.callId !== ep.callId) { this.finish(); return; }
    if (this.calls.size > 1 || !Number.isInteger(detail.accountId) || detail.accountId < 0 ||
      detail.isEcc !== false || detail.conferenceState !== call.ConferenceState.TEL_CONFERENCE_IDLE ||
      (detail.callType !== call.CallType.TYPE_IMS && detail.callType !== call.CallType.TYPE_CS) ||
      !subscriberNumber(detail.accountNumber)) { this.finish(); return; }
    if (ep) {
      if (ep.terminal && state !== call.DetailedCallState.CALL_STATUS_DISCONNECTED) { this.finish(); return; }
      if (!this.current(ep) || ep.slot !== detail.accountId || ep.number !== detail.accountNumber) {
        this.finish(); return;
      }
      if (ep.feature === FAMILY) {
        if (state === call.DetailedCallState.CALL_STATUS_DISCONNECTED && !ep.terminal) {
          ep.terminal = true;
          this.keepFor(ep, 4000);
          const end = Date.now();
          if (Math.abs((end - ep.wallStart) - (now() - ep.started)) > 1000) { this.finish(); return; }
          this.readRecord(ep, end, 0);
        } else if (state !== call.DetailedCallState.CALL_STATUS_INCOMING && state !== call.DetailedCallState.CALL_STATUS_DISCONNECTING &&
                   state !== call.DetailedCallState.CALL_STATUS_DISCONNECTED) this.finish();
      } else if (state === call.DetailedCallState.CALL_STATUS_ALERTING) ep.alerting = true;
      else if (state !== call.DetailedCallState.CALL_STATUS_DIALING || ep.alerting) this.finish();
      return;
    }
    if (existed || this.calls.size !== 1) return;
    const outgoing = state === call.DetailedCallState.CALL_STATUS_DIALING;
    // Call-log rows omit telephony callId. Exclude consecutive calls closer than
    // the provider timestamp window (including calls immediately before attaching).
    if (!outgoing && (state !== call.DetailedCallState.CALL_STATUS_INCOMING || now() - this.idleSince < 4000)) return;
    const feature = outgoing ? OUT : FAMILY;
    if (!this.consent(feature)) return;
    if (outgoing ? !usuallyFaceUp(this.context) : !selectedFamily(this.context, detail.accountNumber)) return;
    const next = new CallEpisode(detail, feature, this.revision(feature), callChoiceRevision(this.context, feature));
    this.episode = next;
    this.keepFor(next, outgoing ? 8000 : 90000);
    if (outgoing) this.classifyOutgoing(next);
  }

  private async classifyOutgoing(ep: CallEpisode): Promise<void> {
    try {
      const emergency = await call.isEmergencyPhoneNumber(ep.number, { slotId: ep.slot });
      if (!this.current(ep)) return;
      if (emergency !== false) { this.finish(); return; }
      this.samplePocket(ep);
    } catch { if (this.episode === ep) this.finish(); }
  }
  private samplePocket(ep: CallEpisode): void {
    const near = (sample: sensor.ProximityResponse): void => {
      if (!this.current(ep)) return;
      ep.near = sample.distance === 0 ? now() : -1;
      this.pocketChanged(ep);
    };
    const motion = (sample: sensor.AccelerometerResponse): void => {
      if (!this.current(ep)) return;
      ep.down = sample.z <= -7 && Math.abs(sample.x) <= 4 && Math.abs(sample.y) <= 4 ? now() : -1;
      this.pocketChanged(ep);
    };
    let nearAttached = false, motionAttached = false;
    ep.stopSampling = (): void => {
      try { if (nearAttached) sensor.off(sensor.SensorId.PROXIMITY, near); } catch {}
      try { if (motionAttached) sensor.off(sensor.SensorId.ACCELEROMETER, motion); } catch {}
    };
    sensor.on(sensor.SensorId.PROXIMITY, near, { interval: 'normal' }); nearAttached = true;
    sensor.on(sensor.SensorId.ACCELEROMETER, motion, { interval: 'normal' }); motionAttached = true;
  }
  private pocketChanged(ep: CallEpisode): void {
    const fresh = this.pocket(ep);
    if (!fresh) { if (ep.presented) this.finish(); return; }
    if (!ep.presented && this.permitted(ep)) this.decide(ep);
  }
  private pocket(ep: CallEpisode): boolean {
    const t = now();
    return ep.near >= 0 && ep.down >= 0 && t - ep.near < FRESH_MS && t - ep.down < FRESH_MS;
  }
  private async readRecord(ep: CallEpisode, end: number, attempt: number): Promise<void> {
    try {
      if (!this.permitted(ep)) return;
      const kind = await familyRecord(this.context, ep.number, ep.slot, ep.wallStart, end);
      if (!this.permitted(ep)) return;
      if (kind === 'pending' && attempt < 3) {
        ep.retry = setTimeout(() => this.readRecord(ep, end, attempt + 1), 400);
      } else if (kind === 'missed') {
        this.keepFor(ep, 15000);
        this.decide(ep);
      } else this.finish();
    } catch { if (this.episode === ep) this.finish(); }
  }
  private decide(ep: CallEpisode): void {
    if (ep.presented || !this.permitted(ep)) return;
    const o = new ObservationV1();
    o.feature = ep.feature; o.generation = ep.generation; o.incidentId = ep.incident;
    o.subjectId = ep.incident; o.atMs = now(); o.origin = 'native';
    o.target = deviceInfo.productModel === 'ohos' ? 'oniro' : 'pura70';
    if (ep.feature === OUT) {
      o.facts['direction'] = 'outgoing'; o.facts['callState'] = ep.alerting ? 'ringing' : 'dialing';
      o.facts['emergency'] = 'ordinary'; o.facts['pocketEvidence'] = 'yes'; o.facts['unusualAction'] = 'yes';
    } else {
      o.facts['direction'] = 'incoming'; o.facts['selectedFamily'] = 'yes'; o.facts['disconnectCause'] = 'missed';
      o.facts['mistouch'] = 'unknown'; o.facts['unusualAction'] = 'unknown';
    }
    const decision = ownerDecision(o);
    if (decision.kind !== 'warning' || decision.mode !== 'advisory') { this.finish(); return; }
    ep.presented = true;
    this.present(decision, (): boolean => this.permitted(ep) && (ep.feature === FAMILY || this.pocket(ep)),
      (): void => { if (this.episode === ep) this.finish(); })
      .catch(() => { if (this.episode === ep) this.finish(); });
  }
}

export function startBackgroundCalls(context: common.Context, consent: (feature: string) => boolean,
  revision: (feature: string) => number, present: CallWarningPresenter): void {
  if (active || (!consent(OUT) && !consent(FAMILY))) return;
  const observer = new BackgroundCalls(context, consent, revision, present);
  active = observer;
  try { observer.start(); } catch { stopBackgroundCalls(); }
}

export function stopBackgroundCalls(): void {
  const observer = active;
  active = undefined;
  observer?.stop();
}
