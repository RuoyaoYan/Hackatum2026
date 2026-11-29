// CalmGuard scam check, ArkTS port of ../cues.mts and ../screen-check.mts (issue #23).
// Network-free and synchronous: nothing here opens, resolves or fetches a link. Raw text exists only
// inside these calls; the returned observation carries the v1 scam facts and no screen content.
//
// Written in the ArkTS subset: explicit types, class instances instead of object literals, no object
// spread, no destructuring, no private-name (#) fields, no inner function declarations. Behaviour is
// held equal to the TypeScript modules by ../scam-parity.test.mts, which runs this very source in Node.
// Status: NOT yet compiled with the OpenHarmony SDK on a target.

export const MAX_CHARS: number = 8000;
export const MIN_LETTERS: number = 12;
export const OCR_COOLDOWN_MS: number = 30000;

class Rule {
  id: string;
  re: RegExp;
  constructor(id: string, re: RegExp) { this.id = id; this.re = re; }
}

const URGENCY_RULES: Rule[] = [
  new Rule('urgent-word', /\b(urgent|urgently|dringend)\b/i),
  new Rule('immediate-action', /\b(immediately(?!\s+after)|right now|right away|at once|asap|act now|call now|pay now|sofort|umgehend|unverzueglich)\b/i),
  new Rule('final-notice', /\b(final|last)\s+(notice|warning|reminder|chance)\b|\bletzte\s+(mahnung|warnung)\b/i),
  new Rule('short-deadline', /\b(within|in)\s+(\d{1,2}|one|two|three|twenty-four)\s*(hours?|hrs?|minutes?|mins?)\b|\b(innerhalb\s+(von\s+)?|in\s+)\d{1,2}\s*(stunden|minuten)\b/i),
  new Rule('ends-today', /\b(ends|expires|closes)\s+(today|tonight)\b|\blast\s+day\b|\bendet\s+heute\b/i),
  new Rule('act-by-now', /\b(need|pay|send|transfer|confirm|call|do\s+it|enter|update|install|buy|reply|click|bestaetige\w*|sende\w*|zahle\w*|ueberweise\w*)\b.{0,60}\b(today|tonight|now|jetzt|heute)\b/i),
  new Rule('loss-threat', /\b(will|shall)\s+be\s+(suspended|blocked|closed|disconnected|cut off|cancell?ed|deleted|locked|frozen|terminated)\b|\b(legal action|arrest|bailiff)\b|\bwird\s+(gesperrt|gekuendigt|abgeschaltet)\b/i),
];

const REQUEST_VERB: RegExp = /\b(enter|confirm|verify|send|share|provide|type|give|tell|update|submit|re-?enter|reply\s+with|read\s+(out|back)|geben\s+sie|eingeben|sende\w*|bestaetige\w*|uebermittel\w*|teilen\s+sie|nennen\s+sie)\b/i;
const CREDENTIAL_RULES: Rule[] = [
  new Rule('password', /\b(pass(word|code)s?|kennwort|passwort)\b/i),
  new Rule('pin-tan', /\b(pins?|tans?)\b/i),
  new Rule('one-time-code', /\b(one[- ]time\s+(code|password)s?|otps?|verification\s+codes?|security\s+codes?|sms\s+codes?)\b/i),
  new Rule('card-details', /\b(card\s+(number|details)|cvv|cvc|kartennummer)\b/i),
  new Rule('login-details', /\b((online[- ]banking|login|bank)\s+(login|details|data|password|credentials)|credentials|zugangsdaten)\b/i),
];

const PAYMENT_VERB: RegExp = /\b(pay|paying|transfer|wire|send|buy|purchase\s+now|top\s+up|settle|bezahl\w*|zahl\w*|ueberweis\w*|kauf\w*|schick\w*)\b/i;
const UNUSUAL_PAYMENT_RULES: Rule[] = [
  new Rule('gift-card', /\b(gift\s?cards?|vouchers?|itunes\s+cards?|google\s+play\s+(cards?|codes?)|steam\s+(cards?|wallet)|amazon\s+(gift\s+)?cards?|paysafecard|apple\s+gift|gutschein(karte)?n?|guthabenkarten?|geschenkkarten?)\b/i),
  new Rule('crypto', /\b(bitcoin|btc|crypto(currency)?|usdt|tether|wallet\s+address)\b/i),
  new Rule('money-service', /\b(western\s+union|moneygram|wire\s+transfer)\b/i),
  new Rule('other-account', /\b(safe|secure|new|different|temporary|holding)\s+(bank\s+)?account\b/i),
  new Rule('release-fee', /\b(customs|delivery|shipping|release|redelivery|processing|unlock)\s+(fee|charge)s?\b|\b(zoll|versand|liefer)gebuehr(en)?\b/i),
  new Rule('courier-cash', /\b(courier|cash\s+pick-?up|bargeld)\b/i),
];

const NEGATION: RegExp = /\b(never|not|no\s+one|nobody|won't|will\s+not|do\s+not|don't|doesn't|cannot|can't|nie|niemals|nicht|keine?)\b/i;
const URGENT_MENTION: RegExp = /\b(for|in|with)\s+urgent\s+(questions?|matters?|enquir(y|ies)|inquir(y|ies)|cases?|help|support)\b|\bin\s+dringenden\s+faellen\b/i;
const CLAUSE_SPLIT: RegExp = /(?:[.!?;:](?=\s|$))+|\n+|,\s+|\s+[-–—]\s+|\b(?:but|however|aber)\b/i;

function foldChar(ch: string): string {
  switch (ch) {
    case 'ä': return 'ae';
    case 'ö': return 'oe';
    case 'ü': return 'ue';
    case 'Ä': return 'Ae';
    case 'Ö': return 'Oe';
    case 'Ü': return 'Ue';
    case 'ß': return 'ss';
    default: return ch;
  }
}

/** Normalizes one readable text sample: Unicode compatibility forms, umlaut folding, hidden characters, spacing. */
export function normalizeText(text: string): string {
  return text.normalize('NFKC')
    .replace(/[äöüÄÖÜß]/g, (ch: string): string => foldChar(ch))
    .replace(/[​-‍⁠﻿]/g, '')
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .slice(0, MAX_CHARS);
}

/** Joins accessible-node strings, dropping empties and exact repeats. */
export function collectLines(lines: string[]): string {
  const seen: string[] = [];
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line: string = normalizeText(lines[i]).trim();
    const key: string = line.toLowerCase();
    if (line.length === 0 || seen.indexOf(key) >= 0) continue;
    seen.push(key);
    out.push(line);
  }
  return out.join('\n').slice(0, MAX_CHARS);
}

export function readableLetters(text: string): number {
  const letters: RegExpMatchArray | null = normalizeText(text).match(/\p{L}/gu);
  return letters === null ? 0 : letters.length;
}

function splitClauses(text: string): string[] {
  const parts: string[] = text.split(CLAUSE_SPLIT);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part: string | undefined = parts[i];
    if (part === undefined) continue;
    const trimmed: string = part.trim();
    if (trimmed.length > 0) out.push(trimmed);
  }
  return out;
}

function addUnique(list: string[], id: string): void {
  if (list.indexOf(id) < 0) list.push(id);
}

export class CueReport {
  urgency: string = 'no';
  credentialRequest: string = 'no';
  unusualPayment: string = 'no';
  urgencyEvidence: string[] = [];
  credentialEvidence: string[] = [];
  paymentEvidence: string[] = [];
}

/** Returns the three coarse cues. A cue counts once however often its words repeat. */
export function analyzeText(text: string): CueReport {
  const report: CueReport = new CueReport();
  const clauses: string[] = splitClauses(normalizeText(text));
  for (let c = 0; c < clauses.length; c++) {
    const clause: string = clauses[c];
    if (NEGATION.test(clause)) continue;
    for (let i = 0; i < URGENCY_RULES.length; i++) {
      const rule: Rule = URGENCY_RULES[i];
      if (rule.id === 'urgent-word' && URGENT_MENTION.test(clause)) continue;
      if (rule.re.test(clause)) addUnique(report.urgencyEvidence, rule.id);
    }
    if (REQUEST_VERB.test(clause)) {
      for (let i = 0; i < CREDENTIAL_RULES.length; i++) {
        if (CREDENTIAL_RULES[i].re.test(clause)) addUnique(report.credentialEvidence, CREDENTIAL_RULES[i].id);
      }
    }
    if (PAYMENT_VERB.test(clause)) {
      for (let i = 0; i < UNUSUAL_PAYMENT_RULES.length; i++) {
        if (UNUSUAL_PAYMENT_RULES[i].re.test(clause)) addUnique(report.paymentEvidence, UNUSUAL_PAYMENT_RULES[i].id);
      }
    }
  }
  report.urgencyEvidence.sort();
  report.credentialEvidence.sort();
  report.paymentEvidence.sort();
  report.urgency = report.urgencyEvidence.length > 0 ? 'yes' : 'no';
  report.credentialRequest = report.credentialEvidence.length > 0 ? 'yes' : 'no';
  report.unusualPayment = report.paymentEvidence.length > 0 ? 'yes' : 'no';
  return report;
}

export function cueCount(report: CueReport): number {
  let n: number = 0;
  if (report.urgency === 'yes') n++;
  if (report.credentialRequest === 'yes') n++;
  if (report.unusualPayment === 'yes') n++;
  return n;
}

/** Foreground state supplied by the platform adapter. revisionId is opaque and never contains content. */
export class ScreenState {
  target: string = 'oniro';
  surface: string = 'browser'; // 'browser' | 'whatsapp' | 'gmail' | 'unsupported'
  screenOn: boolean = true;
  unlocked: boolean = true;
  protection: string = 'clear'; // 'clear' | 'protected' | 'unknown'
  foreground: boolean = true;
  settled: boolean = true;
  nativeWarning: boolean = false;
  enabled: boolean = true;
  automaticOptIn: boolean = false;
  safeLocalOcrAvailable: boolean = false;
  generation: number = 0;
  revisionId: string = '';
}

/** Adapter port. Return null when accessibility access or the OCR capture is not available. */
export interface ScreenReader {
  readText(): string | null;
  readOnceWithLocalOcr(): string | null;
}

export class ScamFacts {
  method: string = 'text';
  urgency: string = 'no';
  credentialRequest: string = 'no';
  unusualPayment: string = 'no';
  nativeWarning: string = 'no';
}

export class ScamContext {
  bucketId: string | null = null;
  localTimeBand: string = 'unknown';
}

export class ScamObservation {
  version: number = 1;
  origin: string = 'native';
  target: string = 'oniro';
  atMs: number = 0;
  generation: number = 0;
  incidentId: string = '';
  subjectId: string | null = null;
  feature: string = 'scam';
  context: ScamContext = new ScamContext();
  facts: ScamFacts = new ScamFacts();
}

export class CheckResult {
  observation: ScamObservation | null = null;
  skipped: string | null = null;
}

export class SurfaceStats {
  checks: number = 0;
  accessibleReads: number = 0;
  ocrCaptures: number = 0;
  observations: number = 0;
  skipped: number = 0;
}

/** Check this screen: accessible text first, then at most one authorized local OCR capture per eligible change. */
export class ScamScreenCheck {
  stats: Record<string, SurfaceStats> = {
    'browser': new SurfaceStats(), 'whatsapp': new SurfaceStats(), 'gmail': new SurfaceStats(), 'unsupported': new SurfaceStats(),
  };
  private lastRevision: string | null = null;
  private ocrRevision: string | null = null;
  private lastOcrMs: number = -1000000000000;
  private origin: string;

  constructor(origin: string) { this.origin = origin; }

  /** trigger: 'manual' | 'automatic'. atMs: monotonic milliseconds from the platform clock. */
  check(screen: ScreenState, trigger: string, reader: ScreenReader, atMs: number): CheckResult {
    const stats: SurfaceStats = this.statsFor(screen.surface);
    stats.checks++;
    const blocked: string | null = this.blockedReason(screen);
    if (blocked !== null) return this.skip(stats, blocked);
    const revision: string = JSON.stringify([screen.target, screen.generation, screen.surface, screen.revisionId]);
    if (trigger === 'automatic') {
      if (!screen.automaticOptIn) return this.skip(stats, 'notOptedIn');
      if (!screen.settled) return this.skip(stats, 'unsettled');
      if (revision === this.lastRevision) return this.skip(stats, 'duplicate');
    }

    stats.accessibleReads++;
    let text: string | null = reader.readText();
    let method: string = 'text';
    if (text === null || readableLetters(text) < MIN_LETTERS) {
      const budgetSpent: boolean = this.ocrRevision === revision || atMs - this.lastOcrMs < OCR_COOLDOWN_MS;
      if (!screen.safeLocalOcrAvailable || budgetSpent) {
        if (trigger === 'manual') {
          this.lastRevision = revision;
          return this.observe(screen, stats, 'unreadable', null, atMs);
        }
        // Not marked as checked: a page that is still rendering gets read again on its next change.
        return this.skip(stats, screen.safeLocalOcrAvailable ? 'ocrBudget' : 'unreadable');
      }
      this.lastRevision = revision;
      this.ocrRevision = revision;
      this.lastOcrMs = atMs;
      stats.ocrCaptures++;
      text = reader.readOnceWithLocalOcr();
      method = 'ocr';
      if (text === null || readableLetters(text) < MIN_LETTERS) {
        if (trigger === 'manual') return this.observe(screen, stats, 'unreadable', null, atMs);
        return this.skip(stats, 'unreadable');
      }
    }
    this.lastRevision = revision;
    return this.observe(screen, stats, method, text, atMs);
  }

  private statsFor(surface: string): SurfaceStats {
    const existing: SurfaceStats | undefined = this.stats[surface];
    return existing === undefined ? this.stats['unsupported'] : existing;
  }

  private blockedReason(screen: ScreenState): string | null {
    if (!screen.enabled) return 'disabled';
    if (screen.surface !== 'browser' && screen.surface !== 'whatsapp' && screen.surface !== 'gmail') return 'unsupportedSurface';
    if (!screen.foreground) return 'background';
    if (!screen.screenOn) return 'screenOff';
    if (!screen.unlocked) return 'locked';
    if (screen.protection !== 'clear') return 'protected';
    if (screen.nativeWarning) return 'nativeWarning';
    return null;
  }

  private skip(stats: SurfaceStats, reason: string): CheckResult {
    stats.skipped++;
    const result: CheckResult = new CheckResult();
    result.skipped = reason;
    return result;
  }

  private observe(screen: ScreenState, stats: SurfaceStats, method: string, text: string | null, atMs: number): CheckResult {
    stats.observations++;
    const observation: ScamObservation = new ScamObservation();
    observation.origin = this.origin;
    observation.target = screen.target;
    observation.atMs = atMs;
    observation.generation = screen.generation;
    observation.incidentId = screen.revisionId;
    observation.facts.method = method;
    if (text === null) {
      observation.facts.urgency = 'unknown';
      observation.facts.credentialRequest = 'unknown';
      observation.facts.unusualPayment = 'unknown';
    } else {
      const cues: CueReport = analyzeText(text);
      observation.facts.urgency = cues.urgency;
      observation.facts.credentialRequest = cues.credentialRequest;
      observation.facts.unusualPayment = cues.unusualPayment;
    }
    const result: CheckResult = new CheckResult();
    result.observation = observation;
    return result;
  }
}

/** Safe next step shown with a manual result. It never offers to open a link from the screen. */
export const SAFE_NEXT_STEP: string = 'Do not use links, numbers or codes from this screen. '
  + 'Contact the company with the number on your card, contract or official app.';

/** Quiet period after the last content change before an automatic check runs. */
export const SETTLE_MS: number = 1500;

export class TraceEntry {
  atMs: number = 0;
  event: string = ''; // 'armed' | 'rearmed' | 'cancelled' | 'ignored' | 'due'
  detail: string = ''; // reason code or surface name, never screen content
}

function copyScreen(source: ScreenState, settled: boolean): ScreenState {
  const s: ScreenState = new ScreenState();
  s.target = source.target;
  s.surface = source.surface;
  s.screenOn = source.screenOn;
  s.unlocked = source.unlocked;
  s.protection = source.protection;
  s.foreground = source.foreground;
  s.settled = settled;
  s.nativeWarning = source.nativeWarning;
  s.enabled = source.enabled;
  s.automaticOptIn = source.automaticOptIn;
  s.safeLocalOcrAvailable = source.safeLocalOcrAvailable;
  s.generation = source.generation;
  s.revisionId = source.revisionId;
  return s;
}

/**
 * Opt-in automatic checks: wait until foreground content settles, cancel queued work on screen off,
 * lock, opt-out or window change ('screenOff' | 'locked' | 'optOut' | 'windowChange'), and never queue
 * work for protected or unsupported surfaces or while a native warning shows. Port of ../check-scheduler.mts.
 */
export class CheckScheduler {
  trace: TraceEntry[] = [];
  private pendingScreen: ScreenState | null = null;
  private dueMs: number = 0;
  private settleMs: number;

  constructor(settleMs: number) { this.settleMs = settleMs; }

  hasPending(): boolean { return this.pendingScreen !== null; }

  contentChanged(screen: ScreenState, atMs: number): void {
    const blocked: string | null = this.blockedReason(screen);
    if (blocked !== null) {
      this.log(atMs, this.pendingScreen !== null ? 'cancelled' : 'ignored', blocked);
      this.pendingScreen = null;
      return;
    }
    const rearm: boolean = this.pendingScreen !== null;
    this.pendingScreen = copyScreen(screen, false);
    this.dueMs = atMs + this.settleMs;
    this.log(atMs, rearm ? 'rearmed' : 'armed', screen.surface);
  }

  cancel(reason: string, atMs: number): void {
    if (this.pendingScreen === null) return;
    this.pendingScreen = null;
    this.log(atMs, 'cancelled', reason);
  }

  /** Returns the settled screen to check once the quiet period has passed, then forgets it. */
  due(atMs: number): ScreenState | null {
    const pending: ScreenState | null = this.pendingScreen;
    if (pending === null || atMs < this.dueMs) return null;
    this.pendingScreen = null;
    this.log(atMs, 'due', pending.surface);
    return copyScreen(pending, true);
  }

  private blockedReason(screen: ScreenState): string | null {
    if (!screen.enabled) return 'disabled';
    if (!screen.automaticOptIn) return 'notOptedIn';
    if (screen.surface === 'unsupported') return 'unsupportedSurface';
    if (!screen.foreground) return 'background';
    if (!screen.screenOn) return 'screenOff';
    if (!screen.unlocked) return 'locked';
    if (screen.protection !== 'clear') return 'protected';
    if (screen.nativeWarning) return 'nativeWarning';
    return null;
  }

  private log(atMs: number, event: string, detail: string): void {
    const entry: TraceEntry = new TraceEntry();
    entry.atMs = atMs;
    entry.event = event;
    entry.detail = detail;
    this.trace.push(entry);
  }
}
