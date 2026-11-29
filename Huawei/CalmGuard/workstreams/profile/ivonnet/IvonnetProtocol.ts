export const CONFIDENCE = 0.75;

export interface IvonnetQuestion {
  type: string;
  instructions: string;
  criteria?: Record<string, string>;
}

export interface IvonnetAnswer {
  type?: string;
  noul?: number;
  choice?: string;
  probabilities?: Record<string, number>;
}

interface IvonnetResponse {
  answers: Record<string, IvonnetAnswer>;
}

export const SCAM_QUESTIONS: Record<string, IvonnetQuestion> = {
  urgency: {
    type: 'noul',
    instructions: 'Does this message pressure the reader to act immediately or threaten harm on a short deadline? Ignore benign notes like "for urgent questions".',
  },
  credentialRequest: {
    type: 'noul',
    instructions: 'Does this message ask the reader to enter, share, or confirm a password, PIN, TAN, security code, or card number? Warnings against sharing codes are false.',
  },
  unusualPayment: {
    type: 'noul',
    instructions: 'Does this message request gift cards, vouchers, crypto, a wire to a new account, or a release or customs fee? Ordinary bills and late fee reminders are false.',
  },
};

const ACTIONS: Record<string, Record<string, string>> = {
  wifi: {
    turnOnWifi: 'The owner is at a familiar Wi-Fi place and would likely welcome a suggestion to return to Wi-Fi.',
    keepMobileData: 'The owner would likely keep using mobile data or the evidence is too weak to interrupt.',
  },
  stuck: {
    goHome: 'The owner appears stuck in repeated navigation and would likely want help returning to Home.',
    continue: 'The owner is making progress or the evidence is too weak to interrupt.',
  },
  scam: {
    verifySeparately: 'The observed risk cues suggest the owner would benefit from verifying the request independently.',
    continue: 'The evidence is too weak to interrupt the owner.',
  },
  familyCallback: {
    callBack: 'The owner likely declined a selected family call accidentally and would welcome a callback suggestion.',
    continue: 'The decline may have been intentional or the evidence is too weak to interrupt.',
  },
};

export function actionQuestions(feature: string): Record<string, IvonnetQuestion> {
  if (feature === 'outgoingCall') {
    return { isDangerous: { type: 'noul', instructions: 'Does the limited evidence suggest the outgoing call was unintended?' } };
  }
  return { nextAction: { type: 'choice', instructions: 'Which next step would best help this owner without unnecessary interruption?', criteria: ACTIONS[feature] } };
}

function isProbability(value: number | undefined): boolean {
  return value !== undefined && Number.isFinite(value) && value >= 0 && value <= 1;
}

export function readAnswers(raw: string, questions: Record<string, IvonnetQuestion>): Record<string, IvonnetAnswer> | null {
  try {
    const response = JSON.parse(raw) as IvonnetResponse;
    const expected = Object.keys(questions);
    if (!response.answers || Object.keys(response.answers).length !== expected.length) return null;
    for (const name of expected) {
      const q = questions[name];
      const answer = response.answers[name];
      if (!answer || (answer.type !== undefined && answer.type !== q.type)) return null;
      if (q.type === 'noul') {
        if (!isProbability(answer.noul)) return null;
      } else {
        const options = Object.keys(q.criteria ?? {});
        if (!answer.choice || !options.includes(answer.choice) || !answer.probabilities ||
            Object.keys(answer.probabilities).length !== options.length) return null;
        let total = 0;
        const selected = answer.probabilities[answer.choice];
        for (const option of options) {
          const probability = answer.probabilities[option];
          if (!isProbability(probability) || probability > selected) return null;
          total += probability;
        }
        if (Math.abs(total - 1) > 0.01) return null;
      }
    }
    return response.answers;
  } catch {
    return null;
  }
}

// Zero matched clauses can still be ambiguous when request language overlaps a risk-bearing topic.
const RISK_TOPIC = /\b(account|access|bank|card|code|digits|fee|login|money|parcel|pay(?:ment)?|portal|security|konto|karte|geb[üu]hr|zahlung|zugang)\b|https?:\/\//i;
const REQUEST_SIGNAL = /\b(before|check|click|confirm|enter|fee|follow|need|pay|reply|send|share|type|unlock|unless|verify|bevor|best[äa]tigen|eingeben|senden|zahlen)\b/i;

export function ambiguousScamText(text: string, cues: number): boolean {
  return cues === 1 || (cues === 0 && RISK_TOPIC.test(text) && REQUEST_SIGNAL.test(text));
}
