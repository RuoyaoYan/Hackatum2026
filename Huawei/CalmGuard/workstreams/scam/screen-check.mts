import type { ObservationV1, Origin, Target } from '../../contract/v1.mts';
import { analyze, MIN_LETTERS, readableLetters } from './cues.mts';

export type ScamObservation = Extract<ObservationV1, { feature: 'scam' }>;
export type Surface = 'browser' | 'whatsapp' | 'gmail' | 'unsupported';
export const trackedSurfaces = ['browser', 'whatsapp', 'gmail'] as const;

export interface ScreenState {
  target: Target;
  surface: Surface;
  screenOn: boolean;
  unlocked: boolean;
  protection: 'clear' | 'protected' | 'unknown';
  foreground: boolean;
  settled: boolean;
  nativeWarning: boolean;
  enabled: boolean;
  automaticOptIn: boolean;
  // The owner authorized one local capture and an on-device OCR engine is present.
  safeLocalOcrAvailable: boolean;
  generation: number;
  // Opaque token that changes with meaningful foreground content. Never contains content.
  revisionId: string;
}

// Adapter ports. The native adapter owns accessibility and capture permissions.
export interface ScreenReader {
  // Readable accessibility text of the foreground window, or null when access is not granted.
  readText(): string | null;
  // One local OCR capture of the foreground window, or null when it fails. Pixels stay in memory.
  readOnceWithLocalOcr(): string | null;
}

export type SkipReason = 'disabled' | 'unsupportedSurface' | 'background' | 'screenOff' | 'locked' | 'protected'
  | 'nativeWarning' | 'notOptedIn' | 'unsettled' | 'duplicate' | 'unreadable' | 'ocrBudget';
export interface CheckResult {
  observation: ScamObservation | null;
  skipped: SkipReason | null;
}
export interface SurfaceStats {
  checks: number;
  accessibleReads: number;
  ocrCaptures: number;
  observations: number;
  skipped: number;
}

/** Minimum gap between two OCR captures on one device, in monotonic milliseconds. */
export const OCR_COOLDOWN_MS = 30_000;

function emptyStats(): SurfaceStats {
  return { checks: 0, accessibleReads: 0, ocrCaptures: 0, observations: 0, skipped: 0 };
}

/**
 * "Check this screen": text first, then at most one authorized local OCR capture per eligible
 * change. Returns only the coarse scam facts. The profile model makes the warning decision.
 */
export class ScreenCheck {
  stats: Record<Surface, SurfaceStats> = {
    browser: emptyStats(), whatsapp: emptyStats(), gmail: emptyStats(), unsupported: emptyStats(),
  };
  #lastRevision: string | null = null;
  #ocrRevision: string | null = null;
  #lastOcrMs = -Infinity;
  #now: () => number;
  #origin: Origin;
  constructor(now: () => number, origin: Origin = 'fixture') { this.#now = now; this.#origin = origin; }

  check(screen: ScreenState, trigger: 'manual' | 'automatic', reader: ScreenReader): CheckResult {
    const stats = this.stats[screen.surface];
    stats.checks++;
    const skip = (reason: SkipReason): CheckResult => { stats.skipped++; return { observation: null, skipped: reason }; };
    if (!screen.enabled) return skip('disabled');
    if (screen.surface === 'unsupported') return skip('unsupportedSurface');
    if (!screen.foreground) return skip('background');
    if (!screen.screenOn) return skip('screenOff');
    if (!screen.unlocked) return skip('locked');
    if (screen.protection !== 'clear') return skip('protected');
    if (screen.nativeWarning) return skip('nativeWarning');
    const revision = JSON.stringify([screen.target, screen.generation, screen.surface, screen.revisionId]);
    if (trigger === 'automatic') {
      if (!screen.automaticOptIn) return skip('notOptedIn');
      if (!screen.settled) return skip('unsettled');
      if (revision === this.#lastRevision) return skip('duplicate');
    }

    stats.accessibleReads++;
    let text = reader.readText();
    let method: ScamObservation['facts']['method'] = 'text';
    if (text === null || readableLetters(text) < MIN_LETTERS) {
      const atMs = this.#now();
      const budgetSpent = this.#ocrRevision === revision || atMs - this.#lastOcrMs < OCR_COOLDOWN_MS;
      if (!screen.safeLocalOcrAvailable || budgetSpent) {
        // A manual check still answers, so the owner learns the screen could not be read.
        if (trigger === 'manual') { this.#lastRevision = revision; return this.#observe(screen, 'unreadable', null); }
        // Not marked as checked: a page that is still rendering gets read again on its next change.
        return skip(screen.safeLocalOcrAvailable ? 'ocrBudget' : 'unreadable');
      }
      this.#lastRevision = revision;
      this.#ocrRevision = revision;
      this.#lastOcrMs = atMs;
      stats.ocrCaptures++;
      text = reader.readOnceWithLocalOcr();
      method = 'ocr';
      if (text === null || readableLetters(text) < MIN_LETTERS) {
        if (trigger === 'manual') return this.#observe(screen, 'unreadable', null);
        return skip('unreadable');
      }
    }
    this.#lastRevision = revision;
    return this.#observe(screen, method, text);
  }

  #observe(screen: ScreenState, method: ScamObservation['facts']['method'], text: string | null): CheckResult {
    const cues = text === null ? null : analyze(text);
    this.stats[screen.surface].observations++;
    return {
      skipped: null,
      observation: {
        version: 1, origin: this.#origin, target: screen.target, atMs: this.#now(), generation: screen.generation,
        incidentId: screen.revisionId, subjectId: null, feature: 'scam',
        context: { bucketId: null, localTimeBand: 'unknown' },
        facts: {
          method,
          urgency: cues?.urgency ?? 'unknown',
          credentialRequest: cues?.credentialRequest ?? 'unknown',
          unusualPayment: cues?.unusualPayment ?? 'unknown',
          nativeWarning: 'no',
        },
      },
    };
  }
}

/** Safe next step shown with a manual result. It never offers to open a link from the screen. */
export const safeNextStep = 'Do not use links, numbers or codes from this screen. '
  + 'Contact the company with the number on your card, contract or official app.';
