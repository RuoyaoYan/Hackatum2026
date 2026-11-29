// Evaluate cue extractors per cue and end-to-end through the scam protection.
// Run from the repository root: node Huawei/CalmGuard/workstreams/profile/cues/eval.mts [ollama-model ...]
import { fixtures } from '../../../contract/fixtures.mts';
import type { ObservationV1 } from '../../../contract/v1.mts';
import { CalmGuardModel } from '../model.mts';
import { corpus } from './corpus.mts';
import type { CorpusItem, CueLabels } from './corpus.mts';
import { analyze } from '../../scam/cues.mts';
import { fixtureRegex, lexicon, ivonnetExtractor, localOpenAiExtractor, ollamaExtractor } from './extractors.mts';
import type { CueExtractor } from './extractors.mts';

const cueNames = ['urgency', 'credentialRequest', 'unusualPayment'] as const;
const flag = (b: boolean) => (b ? 'yes' : 'no');

export function toObservation(id: string, cues: CueLabels): ObservationV1 {
  const base = fixtures.scamRequest.observation;
  return { ...base, incidentId: id, facts: { method: 'text', nativeWarning: 'no', urgency: flag(cues.urgency),
    credentialRequest: flag(cues.credentialRequest), unusualPayment: flag(cues.unusualPayment) } } as ObservationV1;
}
export interface CueScore { tp: number; fp: number; fn: number; precision: number; recall: number }
function score(pairs: [boolean, boolean][]): CueScore {
  const tp = pairs.filter(([g, p]) => g && p).length, fp = pairs.filter(([g, p]) => !g && p).length, fn = pairs.filter(([g, p]) => g && !p).length;
  return { tp, fp, fn, precision: tp + fp ? tp / (tp + fp) : 1, recall: tp + fn ? tp / (tp + fn) : 1 };
}
export async function evaluateExtractor(extractor: CueExtractor, items: CorpusItem[] = corpus) {
  const predicted = new Map<string, CueLabels>();
  for (const item of items) predicted.set(item.id, await extractor.extract(item.text));
  const perCue = Object.fromEntries(cueNames.map(cue => [cue, score(items.map(i => [i.cues[cue], predicted.get(i.id)![cue]]))]));
  const model = new CalmGuardModel();
  const warned = (id: string) => model.decide(toObservation(`ev-${id}`, predicted.get(id)!)).decision.kind === 'warning';
  // A fresh model per item avoids the cooldown between unrelated messages.
  const verdict = (item: CorpusItem) => new CalmGuardModel().decide(toObservation(`ev-${item.id}`, predicted.get(item.id)!)).decision.kind === 'warning';
  void warned;
  const multi = items.filter(i => i.scam && Object.values(i.cues).filter(Boolean).length >= 2);
  const single = items.filter(i => i.scam && Object.values(i.cues).filter(Boolean).length < 2);
  const benign = items.filter(i => !i.scam);
  return {
    name: extractor.name, perCue,
    multiCueScamsWarned: `${multi.filter(verdict).length}/${multi.length}`,
    singleCueScamsWarned: `${single.filter(verdict).length}/${single.length}`,
    benignWarned: `${benign.filter(verdict).length}/${benign.length}`,
    benignWarnedIds: benign.filter(verdict).map(i => i.id),
    missedMultiIds: multi.filter(i => !verdict(i)).map(i => i.id),
  };
}
const pct = (n: number) => (100 * n).toFixed(0).padStart(3) + '%';
export function format(r: Awaited<ReturnType<typeof evaluateExtractor>>): string {
  const cues = cueNames.map(c => `${c} P${pct(r.perCue[c].precision)} R${pct(r.perCue[c].recall)}`).join(' | ');
  return `${r.name.padEnd(28)} ${cues}\n${''.padEnd(28)} warns: multi-cue scams ${r.multiCueScamsWarned}, single-cue scams ${r.singleCueScamsWarned}, benign ${r.benignWarned}`
    + (r.benignWarnedIds.length ? ` (benign flagged: ${r.benignWarnedIds.join(',')})` : '')
    + (r.missedMultiIds.length ? ` (multi-cue missed: ${r.missedMultiIds.join(',')})` : '');
}

if (import.meta.main) {
  const clauses: CueExtractor = { name: 'clause-rules', extract(text) {
    const cues = analyze(text);
    return { urgency: cues.urgency === 'yes', credentialRequest: cues.credentialRequest === 'yes', unusualPayment: cues.unusualPayment === 'yes' };
  } };
  const extractors: CueExtractor[] = [fixtureRegex, lexicon, clauses, ...process.argv.slice(2).map(m => {
    if (m === 'ivonnet') return ivonnetExtractor(process.env.IVONNET_HOST);
    return m.startsWith('ollama:') ? ollamaExtractor(m.slice(7)) : localOpenAiExtractor(m);
  })];
  for (const split of ['all', 'test'] as const) {
    console.log(`\n== ${split} split (${corpus.filter(i => split === 'all' || i.split === split).length} messages)`);
    for (const extractor of extractors) {
      const items = corpus.filter(i => split === 'all' || i.split === split);
      console.log(format(await evaluateExtractor(extractor, items)));
    }
  }
  for (const e of extractors) if ('latenciesMs' in e) {
    const l = (e as { latenciesMs: number[] }).latenciesMs.sort((a, b) => a - b);
    console.log(`\n${e.name} latency on this host: median ${l[Math.floor(l.length / 2)]?.toFixed(0)} ms, max ${l.at(-1)?.toFixed(0)} ms`);
  }
}
