import { capabilityAllows, isObservation, sameIncident } from '../../contract/v1.mts';
import type { ActionResultV1, CapabilityV1, ConditionalEndV1, Target } from '../../contract/v1.mts';

// A synchronous, in-memory stand-in for one atomic operation by the telephony owner.
// A native read followed by hangUpCall(id) cannot implement this contract.
export class FixtureCallSink {
  #resolved = new Set<string>();

  commit(request: ConditionalEndV1, current: unknown, cap: CapabilityV1 | undefined,
      host: { target: Target; build: string; generation: number; enabled: boolean }): ActionResultV1 {
    const result = (outcome: ActionResultV1['outcome']): ActionResultV1 => ({
      version: 1, feature: 'outgoingCall', incidentId: request.incidentId, generation: request.generation, outcome,
    });
    if (request.version !== 1 || request.action !== 'endIfStillDialingOrRinging'
      || !host.enabled || host.generation !== request.generation
      || request.target !== host.target || request.build !== host.build
      || !capabilityAllows(cap, host.target, host.build, 'conditionalEnd', 'fixture')) return result('unavailable');

    const key = JSON.stringify([request.incidentId, request.generation]);
    if (this.#resolved.has(key)) return result('noLongerApplicable');
    this.#resolved.add(key);
    if (!isObservation(current) || current.feature !== 'outgoingCall' || !sameIncident(current, request)
      || current.origin !== 'fixture' || current.target !== host.target || !current.subjectId
      || current.subjectId !== request.subjectId) return result('noLongerApplicable');
    const call = current.facts;
    return result(call.direction === 'outgoing' && call.emergency === 'ordinary'
      && (call.callState === 'dialing' || call.callState === 'ringing') ? 'completed' : 'noLongerApplicable');
  }
}
