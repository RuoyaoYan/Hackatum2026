import type { ObservationV1, Target } from '../../contract/v1.mts';

type ScamObservation = Extract<ObservationV1, { feature: 'scam' }>;
export interface FixtureScreen {
  target: Target;
  surface: 'browser' | 'unsupported';
  screenOn: boolean;
  unlocked: boolean;
  protection: 'clear' | 'protected' | 'unknown';
  foreground: boolean;
  settled: boolean;
  nativeWarning: boolean;
  enabled: boolean;
  automaticOptIn: boolean;
  safeLocalOcrAvailable: boolean;
  generation: number;
  // Synthetic incident token changes with meaningful foreground content. Never contains content.
  revisionId: string;
}
export interface FixtureReader {
  readText(): string;
  readOnceWithLocalOcr(): string;
}
// Synchronous fixture ports make it possible to count reads without granting screen access.
export class FixtureScanner {
  #lastRevision: string | null = null;
  #lastOcr = -Infinity;
  #now: () => number;
  constructor(now: () => number) { this.#now = now; }
  scan(screen: FixtureScreen, trigger: 'manual' | 'automatic', reader: FixtureReader): ScamObservation | null {
    if (!screen.enabled || screen.surface !== 'browser' || !screen.foreground || !screen.screenOn || !screen.unlocked
      || screen.protection !== 'clear' || screen.nativeWarning) return null;
    const revision = JSON.stringify([screen.target, screen.generation, screen.revisionId]);
    if (trigger === 'automatic' && (!screen.automaticOptIn || !screen.settled || revision === this.#lastRevision)) return null;
    this.#lastRevision = revision;
    const atMs = this.#now();
    let method: ScamObservation['facts']['method'] = 'text';
    let text = reader.readText();
    if (text.trim().length < 12) { // Fixture threshold and cooldown for a deterministic example.
      if (!screen.safeLocalOcrAvailable || atMs - this.#lastOcr < 30000) return null;
      this.#lastOcr = atMs;
      text = reader.readOnceWithLocalOcr();
      if (text.trim().length < 12) return null;
      method = 'ocr';
    }
    // Tiny vocabulary for paired synthetic samples. Retain only coarse cue codes.
    return {
      version: 1, origin: 'fixture', target: screen.target, atMs, generation: screen.generation,
      incidentId: screen.revisionId, subjectId: null, feature: 'scam',
      context: { bucketId: null, localTimeBand: 'unknown' },
      facts: { method, urgency: /\burgent\b/i.test(text) ? 'yes' : 'no',
        credentialRequest: /\bsend your password\b/i.test(text) ? 'yes' : 'no',
        unusualPayment: /\bpay with gift cards\b/i.test(text) ? 'yes' : 'no', nativeWarning: 'no' },
    };
  }
}
