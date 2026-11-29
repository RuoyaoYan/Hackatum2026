import type { ScreenState } from './screen-check.mts';

/** Quiet period after the last content change before an automatic check runs. */
export const SETTLE_MS = 1_500;

export type CancelReason = 'screenOff' | 'locked' | 'optOut' | 'windowChange';
export interface TraceEntry {
  atMs: number;
  event: 'armed' | 'rearmed' | 'cancelled' | 'ignored' | 'due';
  // A reason code or surface name. Never screen content.
  detail: string;
}

/**
 * Opt-in automatic checks: wait until foreground content settles, cancel queued work on screen off,
 * lock, opt-out or window change, and never queue work for protected or unsupported surfaces or
 * while a native warning is already showing. The trace is shareable scheduler evidence.
 */
export class CheckScheduler {
  trace: TraceEntry[] = [];
  #pending: { screen: ScreenState; dueMs: number } | null = null;
  #now: () => number;
  #settleMs: number;
  constructor(now: () => number, settleMs = SETTLE_MS) { this.#now = now; this.#settleMs = settleMs; }

  get pending(): boolean { return this.#pending !== null; }

  contentChanged(screen: ScreenState): void {
    const blocked = !screen.enabled ? 'disabled' : !screen.automaticOptIn ? 'notOptedIn'
      : screen.surface === 'unsupported' ? 'unsupportedSurface' : !screen.foreground ? 'background'
      : !screen.screenOn ? 'screenOff' : !screen.unlocked ? 'locked'
      : screen.protection !== 'clear' ? 'protected' : screen.nativeWarning ? 'nativeWarning' : null;
    if (blocked !== null) {
      if (this.#pending) this.#log('cancelled', blocked);
      else this.#log('ignored', blocked);
      this.#pending = null;
      return;
    }
    const rearm = this.#pending !== null;
    this.#pending = { screen: { ...screen, settled: false }, dueMs: this.#now() + this.#settleMs };
    this.#log(rearm ? 'rearmed' : 'armed', screen.surface);
  }

  cancel(reason: CancelReason): void {
    if (!this.#pending) return;
    this.#pending = null;
    this.#log('cancelled', reason);
  }

  /** Returns the settled screen to check once the quiet period has passed, then forgets it. */
  due(): ScreenState | null {
    if (!this.#pending || this.#now() < this.#pending.dueMs) return null;
    const screen = { ...this.#pending.screen, settled: true };
    this.#pending = null;
    this.#log('due', screen.surface);
    return screen;
  }

  #log(event: TraceEntry['event'], detail: string): void {
    this.trace.push({ atMs: this.#now(), event, detail });
  }
}
