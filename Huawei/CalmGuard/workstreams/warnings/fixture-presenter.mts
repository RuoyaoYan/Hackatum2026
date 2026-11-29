import { capabilityAllows, isDecision, isObservation, sameIncident } from '../../contract/v1.mts';
import type {
  ActionResultV1, CapabilityV1, ConditionalEndV1, DecisionV1, FeedbackV1, IncidentV1, ObservationV1, PresentationV1,
} from '../../contract/v1.mts';

interface Card {
  decision: DecisionV1;
  observation: ObservationV1;
  deadline: number | null;
  answered: boolean;
  requestIssued: boolean;
}
export class FixturePresenter {
  #card: Card | null = null;
  #seen = new Set<string>();
  #now: () => number;
  #build: string;
  constructor(now: () => number, build: string) { this.#now = now; this.#build = build; }
  get active(): Readonly<Card> | null { return this.#card; }

  show(input: DecisionV1, observation: ObservationV1, cap?: CapabilityV1): void {
    if (!isDecision(input) || !isObservation(observation)
      || observation.origin !== 'fixture' || !sameIncident(input, observation)) return;
    const key = JSON.stringify([input.feature, input.incidentId, input.generation]);
    if (input.kind === 'quiet') {
      this.#seen.add(key);
      this.invalidate(input);
      return;
    }
    let decision = input;
    if (observation.feature === 'outgoingCall') {
      const facts = observation.facts;
      if (facts.direction !== 'outgoing' || !['dialing', 'ringing'].includes(facts.callState)
        || facts.emergency === 'service' || facts.emergency === 'unknown'
        || (facts.emergency === 'personalEmergencyContact' && facts.pocketEvidence !== 'yes')) {
        this.#seen.add(key);
        this.invalidate(input);
        return;
      }
      if (input.mode === 'guardedTimeout' && (!observation.subjectId || facts.emergency !== 'ordinary'
        || !capabilityAllows(cap, observation.target, this.#build, 'conditionalEnd', 'fixture'))) {
        decision = { ...input, mode: 'advisory', choices: ['keepCall', 'openCallControls'] };
      }
    }
    if (this.#seen.has(key)) {
      if (this.#card && sameIncident(this.#card.decision, input) && decision.mode === 'advisory') {
        this.#card.decision = decision;
      }
      return;
    }
    this.#seen.add(key);
    this.#card = { decision, observation, deadline: null, answered: false, requestIssued: false };
  }
  presentation(receipt: PresentationV1): void {
    const card = this.#card;
    if (!card || !sameIncident(receipt, card.decision)) return;
    if (receipt.event === 'lost') { this.#card = null; return; }
    if (receipt.event === 'operable' && receipt.atMs === this.#now()
      && card.deadline === null && card.decision.feature === 'outgoingCall') {
      card.deadline = receipt.atMs + 5000 + (card.answered ? 3000 : 0);
    }
  }
  callChanged(current: ObservationV1): void {
    const card = this.#card;
    if (!card || card.decision.feature !== 'outgoingCall' || !sameIncident(current, card.decision)) return;
    if (!isObservation(current) || current.feature !== 'outgoingCall' || current.origin !== 'fixture'
      || current.target !== card.observation.target || current.subjectId !== card.observation.subjectId
      || current.facts.direction !== 'outgoing' || current.facts.emergency === 'unknown'
      || current.facts.emergency === 'service' || ['unknown', 'disconnected'].includes(current.facts.callState)) {
      this.#card = null;
      return;
    }
    if (current.facts.emergency === 'personalEmergencyContact' && card.decision.mode === 'guardedTimeout') {
      this.#card = null;
      return;
    }
    if (current.facts.callState === 'connected' && !card.answered) {
      card.answered = true;
      if (card.deadline !== null) card.deadline += 3000;
    }
  }
  feedback(feedback: FeedbackV1): void {
    const card = this.#card;
    if (!card || !sameIncident(feedback, card.decision)) return;
    if (feedback.event === 'dismissed'
      || (feedback.event === 'choice' && card.decision.choices.includes(feedback.choice))) this.#card = null;
  }
  // Coordinator calls this on disable, permission loss, supersession or teardown.
  invalidate(incident: IncidentV1): void {
    if (this.#card && sameIncident(this.#card.decision, incident)) this.#card = null;
  }
  actionResult(result: ActionResultV1): void {
    const card = this.#card;
    if (!card?.requestIssued || !sameIncident(card.decision, result)) return;
    // A late connected callback can explain an inapplicable request and extend the card.
    if (result.outcome !== 'noLongerApplicable') this.#card = null;
  }
  tick(cap?: CapabilityV1): ConditionalEndV1 | null {
    const card = this.#card;
    if (!card || card.deadline === null || this.#now() < card.deadline) return null;
    const { decision, observation } = card;
    if (card.requestIssued && !card.answered && this.#now() < card.deadline + 3000) return null;
    if (decision.feature !== 'outgoingCall' || card.answered || decision.mode !== 'guardedTimeout'
      || card.requestIssued || !observation.subjectId
      || !capabilityAllows(cap, observation.target, this.#build, 'conditionalEnd', 'fixture')) {
      this.#card = null;
      return null;
    }
    card.requestIssued = true;
    return { version: 1, feature: 'outgoingCall', incidentId: decision.incidentId, generation: decision.generation,
      target: observation.target, build: this.#build, subjectId: observation.subjectId, action: 'endIfStillDialingOrRinging' };
  }
}
