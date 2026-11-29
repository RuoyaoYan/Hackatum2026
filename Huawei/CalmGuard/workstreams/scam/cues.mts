// Coarse scam cues from readable screen text. Pure, synchronous and network-free: nothing here
// opens, resolves or fetches a link. Raw text exists only inside these calls; callers keep the
// three flags and stable rule IDs, never the words that matched.

export type Flag = 'yes' | 'no';
export type CueName = 'urgency' | 'credentialRequest' | 'unusualPayment';
export interface CueReport {
  urgency: Flag;
  credentialRequest: Flag;
  unusualPayment: Flag;
  /** De-duplicated rule IDs per cue for tests and traces. Never contains screen text. */
  evidence: Record<CueName, string[]>;
}

/** Characters analysed per check, so a very long page cannot stall the phone. */
export const MAX_CHARS = 8000;
/** Fewer readable letters than this means the accessible text is insufficient. */
export const MIN_LETTERS = 12;

interface Rule { id: string; re: RegExp }

// Each rule is evaluated per clause. A negated clause ("we will never ask for your PIN",
// "your account will not be closed") contributes nothing, so a benign lookalike that repeats the
// same words in a reassuring sentence stays below the profile model's two-cue requirement.
// German patterns are written without umlauts because normalize() folds ä/ö/ü/ß to ae/oe/ue/ss,
// the spelling many messages use anyway.
const urgencyRules: Rule[] = [
  { id: 'urgent-word', re: /\b(urgent|urgently|dringend)\b/i },
  { id: 'immediate-action', re: /\b(immediately(?!\s+after)|right now|right away|at once|asap|act now|call now|pay now|sofort|umgehend|unverzueglich)\b/i },
  { id: 'final-notice', re: /\b(final|last)\s+(notice|warning|reminder|chance)\b|\bletzte\s+(mahnung|warnung)\b/i },
  { id: 'short-deadline', re: /\b(within|in)\s+(\d{1,2}|one|two|three|twenty-four)\s*(hours?|hrs?|minutes?|mins?)\b|\b(innerhalb\s+(von\s+)?|in\s+)\d{1,2}\s*(stunden|minuten)\b/i },
  { id: 'ends-today', re: /\b(ends|expires|closes)\s+(today|tonight)\b|\blast\s+day\b|\bendet\s+heute\b/i },
  { id: 'act-by-now', re: /\b(need|pay|send|transfer|confirm|call|do\s+it|enter|update|install|buy|reply|click|bestaetige\w*|sende\w*|zahle\w*|ueberweise\w*)\b.{0,60}\b(today|tonight|now|jetzt|heute)\b/i },
  { id: 'loss-threat', re: /\b(will|shall)\s+be\s+(suspended|blocked|closed|disconnected|cut off|cancell?ed|deleted|locked|frozen|terminated)\b|\b(legal action|arrest|bailiff)\b|\bwird\s+(gesperrt|gekuendigt|abgeschaltet)\b/i },
];

const requestVerb = /\b(enter|confirm|verify|send|share|provide|type|give|tell|update|submit|re-?enter|reply\s+with|read\s+(out|back)|geben\s+sie|eingeben|sende\w*|bestaetige\w*|uebermittel\w*|teilen\s+sie|nennen\s+sie)\b/i;
const credentialRules: Rule[] = [
  { id: 'password', re: /\b(pass(word|code)s?|kennwort|passwort)\b/i },
  { id: 'pin-tan', re: /\b(pins?|tans?)\b/i },
  { id: 'one-time-code', re: /\b(one[- ]time\s+(code|password)s?|otps?|verification\s+codes?|security\s+codes?|sms\s+codes?)\b/i },
  { id: 'card-details', re: /\b(card\s+(number|details)|cvv|cvc|kartennummer)\b/i },
  { id: 'login-details', re: /\b((online[- ]banking|login|bank)\s+(login|details|data|password|credentials)|credentials|zugangsdaten)\b/i },
];

// Request forms only: a receipt "for your gift card purchase" is not a request to pay.
const paymentVerb = /\b(pay|paying|transfer|wire|send|buy|purchase\s+now|top\s+up|settle|bezahl\w*|zahl\w*|ueberweis\w*|kauf\w*|schick\w*)\b/i;
const unusualPaymentRules: Rule[] = [
  { id: 'gift-card', re: /\b(gift\s?cards?|vouchers?|itunes\s+cards?|google\s+play\s+(cards?|codes?)|steam\s+(cards?|wallet)|amazon\s+(gift\s+)?cards?|paysafecard|apple\s+gift|gutschein(karte)?n?|guthabenkarten?|geschenkkarten?)\b/i },
  { id: 'crypto', re: /\b(bitcoin|btc|crypto(currency)?|usdt|tether|wallet\s+address)\b/i },
  { id: 'money-service', re: /\b(western\s+union|moneygram|wire\s+transfer)\b/i },
  { id: 'other-account', re: /\b(safe|secure|new|different|temporary|holding)\s+(bank\s+)?account\b/i },
  { id: 'release-fee', re: /\b(customs|delivery|shipping|release|redelivery|processing|unlock)\s+(fee|charge)s?\b|\b(zoll|versand|liefer)gebuehr(en)?\b/i },
  { id: 'courier-cash', re: /\b(courier|cash\s+pick-?up|bargeld)\b/i },
];

const negation = /\b(never|not|no\s+one|nobody|won't|will\s+not|do\s+not|don't|doesn't|cannot|can't|nie|niemals|nicht|keine?)\b/i;
// "For urgent questions, call us" mentions urgency without pressuring the reader.
const urgentMention = /\b(for|in|with)\s+urgent\s+(questions?|matters?|enquir(y|ies)|inquir(y|ies)|cases?|help|support)\b|\bin\s+dringenden\s+faellen\b/i;

/** Normalizes one readable text sample: Unicode compatibility forms, hidden characters, spacing. */
const folds: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' };

export function normalize(text: string): string {
  return text.normalize('NFKC')
    .replace(/[äöüÄÖÜß]/g, ch => folds[ch] ?? ch)
    .replace(/[​-‍⁠﻿]/g, '')
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .slice(0, MAX_CHARS);
}

/** Joins accessible-node strings, dropping empties and exact repeats (labels often duplicate text). */
export function collectLines(lines: readonly string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of lines) {
    const line = normalize(raw).trim();
    if (!line || seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    out.push(line);
  }
  return out.join('\n').slice(0, MAX_CHARS);
}

export function readableLetters(text: string): number {
  return (normalize(text).match(/\p{L}/gu) ?? []).length;
}

// Sentence and clause boundaries. Periods and colons split only before a space, so times (18:00),
// amounts (€89.40) and domains stay intact.
function clauses(text: string): string[] {
  return text.split(/(?:[.!?;:](?=\s|$))+|\n+|,\s+|\s+[-–—]\s+|\b(?:but|however|aber)\b/i)
    .map(part => part.trim()).filter(Boolean);
}

/** Returns the three coarse cues. A cue counts once however often its words repeat. */
export function analyze(text: string): CueReport {
  const found: Record<CueName, Set<string>> = {
    urgency: new Set(), credentialRequest: new Set(), unusualPayment: new Set(),
  };
  for (const clause of clauses(normalize(text))) {
    if (negation.test(clause)) continue;
    for (const rule of urgencyRules) {
      if (rule.id === 'urgent-word' && urgentMention.test(clause)) continue;
      if (rule.re.test(clause)) found.urgency.add(rule.id);
    }
    if (requestVerb.test(clause)) {
      for (const rule of credentialRules) if (rule.re.test(clause)) found.credentialRequest.add(rule.id);
    }
    if (paymentVerb.test(clause)) {
      for (const rule of unusualPaymentRules) if (rule.re.test(clause)) found.unusualPayment.add(rule.id);
    }
  }
  const flag = (name: CueName): Flag => (found[name].size > 0 ? 'yes' : 'no');
  return {
    urgency: flag('urgency'), credentialRequest: flag('credentialRequest'), unusualPayment: flag('unusualPayment'),
    evidence: {
      urgency: [...found.urgency].sort(), credentialRequest: [...found.credentialRequest].sort(),
      unusualPayment: [...found.unusualPayment].sort(),
    },
  };
}

/** Number of distinct cue categories present, the quantity the profile model's evidence gate uses. */
export function cueCount(report: CueReport): number {
  return [report.urgency, report.credentialRequest, report.unusualPayment].filter(v => v === 'yes').length;
}
