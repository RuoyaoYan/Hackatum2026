// Scores this lane's cue extractor with the profile lane's labelled corpus and prediction model (#21),
// next to the profile lane's own baselines. Nothing leaves the laptop; no LLM is called.
//   node Huawei/CalmGuard/workstreams/scam/profile-eval.mts --profile-cues <path to profile/cues>
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyze } from './cues.mts';

export const clauseExtractor = {
  name: 'scam-lane clause rules',
  extract(text: string) {
    const cues = analyze(text);
    return { urgency: cues.urgency === 'yes', credentialRequest: cues.credentialRequest === 'yes',
      unusualPayment: cues.unusualPayment === 'yes' };
  },
};

interface Extractor { name: string; extract(text: string): unknown }
interface EvalModule {
  evaluateExtractor(extractor: Extractor, items?: unknown[]): Promise<unknown>;
  format(result: unknown): string;
}
interface CorpusModule { corpus: { split: string }[] }
interface ExtractorsModule { fixtureRegex: Extractor; lexicon: Extractor }

async function main(argv: string[]): Promise<number> {
  const at = argv.indexOf('--profile-cues');
  if (at < 0 || !argv[at + 1]) {
    console.error('Usage: node profile-eval.mts --profile-cues <path to Huawei/CalmGuard/workstreams/profile/cues>');
    return 2;
  }
  const dir = resolve(argv[at + 1]);
  const load = async <T,>(file: string) => await import(pathToFileURL(resolve(dir, file)).href) as T;
  const { evaluateExtractor, format } = await load<EvalModule>('eval.mts');
  const { corpus } = await load<CorpusModule>('corpus.mts');
  const { fixtureRegex, lexicon } = await load<ExtractorsModule>('extractors.mts');
  for (const split of ['all', 'test'] as const) {
    const items = corpus.filter(i => split === 'all' || i.split === split);
    console.log(`\n== ${split} split (${items.length} messages)`);
    for (const extractor of [fixtureRegex, lexicon, clauseExtractor]) console.log(format(await evaluateExtractor(extractor, items)));
  }
  return 0;
}

if (import.meta.main) process.exitCode = await main(process.argv.slice(2));
