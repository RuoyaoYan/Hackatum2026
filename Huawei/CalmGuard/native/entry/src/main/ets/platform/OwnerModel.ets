import { common } from '@kit.AbilityKit';
import preferences from '@ohos.data.preferences';
import { CalmGuardModel, COOLDOWN_MS, createHabitRow, DecideOptions, DecisionV1, evaluate, FeedbackV1, ObservationV1,
  OwnerProfile, recordIntendedAction, RoutineRow } from '../integrated/CalmGuardModel';
import { autoBrowserEnabled, autoBrowserGeneration, enabled, features, generation, loadProtections,
  notifyOwnerChoice } from './ProtectionState';

const OPTIONS = new DecideOptions();
const STORE_KEY = 'aggregates_v1';
const OWNER_STORE: preferences.Options = { name: 'calmguard_owner' };
const bands = ['morning', 'afternoon', 'evening', 'night'];
let model = new CalmGuardModel();
let db: preferences.Preferences | undefined;
// Weak keys tie a decision to the original observation without retaining abandoned checks.
// These observations carry categorical facts only. The host returns the exact DecisionV1 it displayed.
let candidates = new WeakMap<DecisionV1, ObservationV1>();
let automaticScamDecisions = new WeakSet<DecisionV1>();
let lastOperableAutoScam = -COOLDOWN_MS;
let shown: ObservationV1 | undefined;
let shownDecision: DecisionV1 | undefined;
let ownerInitialized = false;

function decode(raw: preferences.ValueType): OwnerProfile {
  const clean = new OwnerProfile();
  if (typeof raw !== 'string' || raw.length > 4096) return clean;
  try {
    const parsed = JSON.parse(raw) as OwnerProfile;
    if (!parsed || !Array.isArray(parsed.routines) || parsed.routines.length > 8) return clean;
    const keys = new Set<string>();
    let wifiBucket: string | null = null;
    for (const value of parsed.routines) {
      if (!value || features.indexOf(value.feature) < 0 || !Number.isInteger(value.verifiedUses) ||
          value.verifiedUses < 0 || value.verifiedUses > 8 || !Number.isInteger(value.correction) ||
          Math.abs(value.correction) > 2) return new OwnerProfile();
      if (value.feature === 'wifi') {
        if (typeof value.bucketId !== 'string' || !/^ctx-[0-9a-f]{16}$/.test(value.bucketId) ||
            bands.indexOf(value.localTimeBand) < 0 || (wifiBucket !== null && wifiBucket !== value.bucketId)) return new OwnerProfile();
        wifiBucket = value.bucketId;
      } else if (value.bucketId !== null || value.localTimeBand !== 'any' || value.verifiedUses !== 0) {
        return new OwnerProfile();
      }
      const key = value.feature + '/' + value.localTimeBand;
      if (keys.has(key)) return new OwnerProfile();
      keys.add(key);
      const row = new RoutineRow();
      row.feature = value.feature;
      row.bucketId = value.bucketId;
      row.localTimeBand = value.localTimeBand;
      row.verifiedUses = value.verifiedUses;
      row.correction = value.correction;
      const savedHabit = value.habit;
      if (savedHabit && Number.isFinite(savedHabit.pHabit) && savedHabit.pHabit >= 0 && savedHabit.pHabit <= 1 &&
          Number.isSafeInteger(savedHabit.obsCount) && savedHabit.obsCount >= 0) {
        row.habit = createHabitRow(row.feature, row.bucketId, row.localTimeBand);
        row.habit.pHabit = savedHabit.pHabit;
        row.habit.obsCount = savedHabit.obsCount;
      }
      clean.routines.push(row);
    }
  } catch {
    return new OwnerProfile();
  }
  return clean;
}

function clearShown(): void {
  shown = undefined;
  shownDecision = undefined;
  AppStorage.setOrCreate('canRateWarning', false);
}

export function loadOwnerModel(context: common.Context): void {
  try {
    db = preferences.getPreferencesSync(context, OWNER_STORE);
    model = new CalmGuardModel(decode(db.getSync(STORE_KEY, '')));
  } catch {
    db = undefined;
    model = new CalmGuardModel();
  }
  candidates = new WeakMap<DecisionV1, ObservationV1>();
  automaticScamDecisions = new WeakSet<DecisionV1>();
  lastOperableAutoScam = -COOLDOWN_MS;
  clearShown();
  for (const feature of features) model.setEnabled(feature, enabled(feature));
}

export function initializeOwner(context: common.Context): void {
  if (ownerInitialized) return;
  loadProtections(context);
  loadOwnerModel(context);
  ownerInitialized = true;
}

export function refreshOwnerProfile(context: common.Context): boolean {
  try {
    preferences.removePreferencesFromCacheSync(context, OWNER_STORE);
    db = preferences.getPreferencesSync(context, OWNER_STORE);
    model.profile = decode(db.getSync(STORE_KEY, ''));
    return true;
  } catch {
    return false;
  }
}

function persist(): boolean {
  if (!db) return false;
  const previous = db.getSync(STORE_KEY, '');
  try {
    db.putSync(STORE_KEY, JSON.stringify(model.profile));
    db.flushSync();
    notifyOwnerChoice();
    return true;
  } catch {
    db.putSync(STORE_KEY, previous);
    return false;
  }
}

export function ownerProtectionChanged(feature: string, systemChange: boolean = false): void {
  model.setEnabled(feature, enabled(feature));
  if (systemChange) lastOperableAutoScam = -COOLDOWN_MS;
  if (shown?.feature === feature && shownDecision && automaticScamDecisions.has(shownDecision) === systemChange) clearShown();
}

export function resetOwnerLearning(): void {
  const previous = JSON.stringify(model.profile);
  model.reset();
  candidates = new WeakMap<DecisionV1, ObservationV1>();
  automaticScamDecisions = new WeakSet<DecisionV1>();
  lastOperableAutoScam = -COOLDOWN_MS;
  clearShown();
  if (!persist()) {
    model.profile = decode(previous);
    throw new Error('Could not reset the owner profile.');
  }
}

export function forgetWifiRoutine(): void {
  const previous = JSON.stringify(model.profile);
  model.profile.routines = model.profile.routines.filter((r: RoutineRow) => r.feature !== 'wifi');
  model.setEnabled('wifi', false);
  model.setEnabled('wifi', enabled('wifi'));
  if (shown?.feature === 'wifi') clearShown();
  if (!persist()) {
    model.profile = decode(previous);
    throw new Error('Could not forget the Wi-Fi routine.');
  }
}

function syncWifiRoutine(token: string, band: string, verifiedUses: number, savedNewVisit: boolean): void {
  model.profile.routines = model.profile.routines.filter((r: RoutineRow) => r.feature !== 'wifi' || r.bucketId === token);
  let row = model.profile.routines.find((r: RoutineRow) => r.feature === 'wifi' && r.bucketId === token && r.localTimeBand === band);
  if (!row) {
    row = new RoutineRow();
    row.feature = 'wifi';
    row.bucketId = token;
    row.localTimeBand = band;
    model.profile.routines.push(row);
  }
  const uses = Math.min(8, Math.max(0, verifiedUses));
  const habit = row.habit ?? createHabitRow('wifi', token, band);
  // Recover confirmed visits from the durable ledger, including visits from before EWMA was added.
  const previousUses = row.habit === undefined ? 0 : row.verifiedUses;
  const newUses = Math.max(savedNewVisit ? 1 : 0, uses - previousUses);
  for (let i = 0; i < newUses; i++) recordIntendedAction(habit);
  if (newUses > 0) row.habit = habit;
  row.verifiedUses = uses;
}

export function refreshWifiRoutine(o: ObservationV1, verifiedUses: number): void {
  const token = o.context.bucketId;
  const band = o.context.localTimeBand;
  if (!enabled('wifi') || generation('wifi') !== o.generation || token === null || bands.indexOf(band) < 0) return;
  syncWifiRoutine(token, band, verifiedUses, false);
}

export function learnOwnerWifiVisit(token: string, band: string, verifiedUses: number): void {
  const previous = JSON.stringify(model.profile);
  syncWifiRoutine(token, band, verifiedUses, true);
  if (!persist()) model.profile = decode(previous);
}

export function ownerDecision(o: ObservationV1, revalidate: boolean = false, automaticScam: boolean = false): DecisionV1 {
  const allowed = o.feature === 'scam' && automaticScam ? autoBrowserEnabled() : enabled(o.feature);
  if (!allowed || o.generation !== (automaticScam ? autoBrowserGeneration() : generation(o.feature))) {
    const quiet = new DecisionV1();
    quiet.feature = o.feature;
    quiet.generation = o.generation;
    quiet.incidentId = o.incidentId;
    quiet.reasons = ['disabled'];
    return quiet;
  }
  // A fresh action check and an independently requested text check must inspect current facts.
  // Only a presented manual text warning is enrolled for feedback; it never starts an automatic check.
  const independent = o.feature === 'scam' || revalidate || o.origin !== 'native';
  const decision = independent ? evaluate(o, model.profile, OPTIONS).decision : model.decide(o, OPTIONS).decision;
  // Manual checks must neither start nor clear the automatic browser warning cooldown.
  if (o.feature === 'scam' && automaticScam && decision.kind === 'warning') {
    if (o.atMs - lastOperableAutoScam < COOLDOWN_MS) {
      decision.kind = 'quiet';
      decision.predictedIntent = 'continue';
      decision.choices = [];
      decision.reasons = ['insufficientEvidence'];
      decision.mode = 'none';
      return decision;
    }
    automaticScamDecisions.add(decision);
  }
  if (!revalidate && o.origin === 'native' && decision.kind === 'warning') candidates.set(decision, o);
  return decision;
}

export function markOperable(decision: DecisionV1): void {
  const o = candidates.get(decision);
  if (!o || !(automaticScamDecisions.has(decision) ? autoBrowserEnabled() : enabled(o.feature)) ||
      (automaticScamDecisions.has(decision) ? autoBrowserGeneration() : generation(o.feature)) !== o.generation) return;
  candidates.delete(decision);
  clearShown();
  if (o.feature === 'scam') {
    // Discard this feature's earlier episode and cooldown only after a NEW manual warning is visible.
    model.setEnabled('scam', false);
    model.setEnabled('scam', true);
    const registered = model.decide(o, OPTIONS).decision;
    if (registered.kind !== 'warning' || registered.score !== decision.score ||
        registered.predictedIntent !== decision.predictedIntent) return;
    if (automaticScamDecisions.has(decision)) lastOperableAutoScam = o.atMs;
  }
  shown = o;
  shownDecision = decision;
  AppStorage.setOrCreate('canRateWarning', true);
}

export function canGiveFeedback(): boolean {
  return shown !== undefined && shownDecision !== undefined &&
    (automaticScamDecisions.has(shownDecision) ? autoBrowserEnabled() : enabled(shown.feature)) &&
    (automaticScamDecisions.has(shownDecision) ? autoBrowserGeneration() : generation(shown.feature)) === shown.generation;
}

export function giveFeedback(correct: boolean): boolean {
  const o = shown;
  const decision = shownDecision;
  if (!canGiveFeedback() || !o || !decision) return false;
  clearShown();
  const feedback = new FeedbackV1();
  feedback.feature = o.feature;
  feedback.incidentId = o.incidentId;
  feedback.generation = o.generation;
  feedback.event = 'correction';
  feedback.predictedCorrectly = correct;
  const previous = JSON.stringify(model.profile);
  if (!model.applyFeedback(o, decision, feedback, true)) return false;
  if (persist()) return true;
  model.profile = decode(previous);
  return false;
}
