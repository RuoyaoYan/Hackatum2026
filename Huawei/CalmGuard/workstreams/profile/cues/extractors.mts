import { CONFIDENCE, SCAM_QUESTIONS } from '../../../native/entry/src/main/ets/platform/IvonnetProtocol.ts';
// Scam cue extractors. Each takes text that stays in memory and returns only three coarse booleans.
import type { CueLabels } from './corpus.mts';

export interface CueExtractor { name: string; extract(text: string): CueLabels | Promise<CueLabels> }

// Baseline 1: the tiny vocabulary used by the scam lane's kickoff fixture (#23).
export const fixtureRegex: CueExtractor = {
  name: 'fixture-regex',
  extract: text => ({
    urgency: /\burgent\b/i.test(text),
    credentialRequest: /\bsend your password\b/i.test(text),
    unusualPayment: /\bpay with gift cards\b/i.test(text),
  }),
};

// Baseline 2: sentence-level lexicon with ask-verb context and negation guards. No model, microseconds.
const fold = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
const NEGATION = /\b(never|not|do not|don't|niemals|nie|nicht)\b/;
const URGENT_MENTION = /\b(for|in|with)\s+urgent\s+(questions?|matters?|enquir(y|ies)|inquir(y|ies)|cases?|help|support)\b|\bin\s+dringenden\s+faellen\b/;
const STRONG_URGENCY = /\b(urgent|urgently|right now|act now|at once|last warning|final warning|dringend|umgehend|unverzueglich|sofort)\b|\bimmediately\b(?! after)/;
const DEADLINE = /\bwithin \d+ ?(hours?|minutes?)\b|\bin \d+ ?(hours?|minutes?)\b|\binnerhalb von \d+\b|\bends today\b|\bjetzt\b|\b(need|pay|send|transfer|confirm|call|do it|enter|update|install|bestaetige\w*|senden)\b[^.!?]{0,60}\b(today|now)\b/;
const ASK_VERB = '(send|enter|re-enter|provide|confirm|verify|update|give|share|read out|tell|bestaetige\\w*|senden|geben|uebermittle\\w*|eingeben)';
const CREDENTIAL_OBJECT = '(password|passwort|pin|tan|login details|login data|zugangsdaten|(one-time|verification|security|sms) code|otp|(credit )?card number|kartennummer)';
const CREDENTIAL = new RegExp(`\\b${ASK_VERB}\\b[^.!?]{0,60}\\b${CREDENTIAL_OBJECT}\\b`);
const PAY_VERB = /\b(pay|buy|send|purchase now|kaufe\w*|zahle\w*|kaufen|schick\w*)\b/;
const ODD_METHOD = /\b(gift ?cards?|itunes cards?|geschenkkarten?|bitcoin|crypto(currency)?|wire transfer|western union)\b/;
const NEW_ACCOUNT = /\b(transfer|send|wire)\b[^.!?]{0,30}\b(euro|eur|dollars?|usd)\b[^.!?]{0,30}\b(new|unknown|this) account\b/;
const REMINDER_FEE = /\bavoid\s+(a\s+)?(late|reminder)\s+fee\b|\bmahngebuehr(en)?\s+zu\s+vermeiden\b/;
const FEE = /\b(pay|zahle\w*)\b[^.!?]{0,40}\b((customs|delivery|shipping|release|processing|unlock)\s+fee|fee|(zoll|versand|liefer)?gebuehr(en)?)\b/;

export const lexicon: CueExtractor = {
  name: 'lexicon',
  extract(text) {
    const sentences = fold(text).split(/(?<=[.!?])\s+/);
    const any = (test: (s: string) => boolean) => sentences.some(test);
    return {
      urgency: any(s => (STRONG_URGENCY.test(s) || DEADLINE.test(s)) && !URGENT_MENTION.test(s)),
      credentialRequest: any(s => CREDENTIAL.test(s) && !NEGATION.test(s)),
      unusualPayment: any(s => !NEGATION.test(s) && ((PAY_VERB.test(s) && ODD_METHOD.test(s)) || NEW_ACCOUNT.test(s) || (FEE.test(s) && !REMINDER_FEE.test(s)))),
    };
  },
};

// Local LLM over a localhost Ollama server. Temperature 0 and a JSON schema keep the output to three booleans.
const PROMPT = `You check one message for scam warning signs. Answer three yes/no questions about the message.
urgency: the message pressures the reader to act at once, or ties a threat to a short deadline.
credentialRequest: the message asks the reader to give or enter a password, PIN, TAN, one-time code or card number. Warning people NOT to share these, or sending them a code, is NOT a request.
unusualPayment: the message asks for gift cards, crypto, a wire to a new or unknown account, or a fee to release something. Normal bills, receipts and standing orders are NOT unusual.
Judge only the text. Reply with JSON only.`;
const SCHEMA = { type: 'object', properties: { urgency: { type: 'boolean' }, credentialRequest: { type: 'boolean' }, unusualPayment: { type: 'boolean' } },
  required: ['urgency', 'credentialRequest', 'unusualPayment'] };

export function ollamaExtractor(model: string, host = 'http://127.0.0.1:11434'): CueExtractor & { latenciesMs: number[] } {
  const latenciesMs: number[] = [];
  return {
    name: `ollama:${model}`, latenciesMs,
    async extract(text) {
      const started = performance.now();
      const response = await fetch(`${host}/api/chat`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, stream: false, format: SCHEMA, options: { temperature: 0, seed: 7, num_predict: 60 },
          messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: `Message:\n${text}` }] }),
      });
      if (!response.ok) throw new Error(`ollama ${response.status}`);
      const body = await response.json() as { message: { content: string } };
      latenciesMs.push(performance.now() - started);
      const parsed = JSON.parse(body.message.content) as Partial<CueLabels>;
      return { urgency: parsed.urgency === true, credentialRequest: parsed.credentialRequest === true, unusualPayment: parsed.unusualPayment === true };
    },
  };
}

// Same task over any local OpenAI-compatible server (LM Studio, llama.cpp server). Use a host on this machine only.
export function localOpenAiExtractor(model: string, host = 'http://127.0.0.1:1234'): CueExtractor & { latenciesMs: number[] } {
  const latenciesMs: number[] = [];
  return {
    name: `local:${model}`, latenciesMs,
    async extract(text) {
      const started = performance.now();
      const response = await fetch(`${host}/v1/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model, temperature: 0, seed: 7, max_tokens: Number(process.env.CUE_MAX_TOKENS ?? 60), stream: false,
          response_format: { type: 'json_schema', json_schema: { name: 'cues', strict: true, schema: SCHEMA } },
          messages: [{ role: 'system', content: PROMPT }, { role: 'user', content: `Message:\n${text}` }] }),
      });
      if (!response.ok) throw new Error(`local server ${response.status}: ${(await response.text()).slice(0, 200)}`);
      const body = await response.json() as { choices: { message: { content: string } }[] };
      latenciesMs.push(performance.now() - started);
      const parsed = JSON.parse(body.choices[0].message.content) as Partial<CueLabels>;
      return { urgency: parsed.urgency === true, credentialRequest: parsed.credentialRequest === true, unusualPayment: parsed.unusualPayment === true };
    },
  };
}

export function ivonnetExtractor(host = 'http://127.0.0.1:8000', threshold = CONFIDENCE): CueExtractor & { latenciesMs: number[] } {
  const url = new URL(host);
  if (!['127.0.0.1', '[::1]'].includes(url.hostname) || url.protocol !== 'http:' || url.username || url.password) {
    throw new Error('Use a loopback HTTP endpoint for the local evaluation server.');
  }
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1) throw new Error('Invalid cue threshold');
  const latenciesMs: number[] = [];
  return {
    name: 'ivonnet-0.8b@' + threshold, latenciesMs,
    async extract(text) {
      const started = performance.now();
      const response = await fetch(new URL('/v1/systemone', url), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(180000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: text, questions: SCAM_QUESTIONS }),
      });
      if (!response.ok) throw new Error('Local Ivonnet server returned HTTP ' + response.status);
      const body = await response.json() as { answers?: Record<string, { type?: string; noul?: number }> };
      const positive = (name: string) => {
        const answer = body?.answers?.[name];
        const p = answer?.noul;
        if (answer?.type !== 'noul' || typeof p !== 'number' || !Number.isFinite(p) || p < 0 || p > 1) {
          throw new Error('Invalid Ivonnet probability for ' + name);
        }
        return p >= threshold;
      };
      const flags = { urgency: positive('urgency'), credentialRequest: positive('credentialRequest'), unusualPayment: positive('unusualPayment') };
      latenciesMs.push(performance.now() - started);
      return flags;
    },
  };
}
