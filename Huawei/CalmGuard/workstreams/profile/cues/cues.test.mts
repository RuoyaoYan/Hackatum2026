import assert from 'node:assert/strict';
import test from 'node:test';
import { corpus } from './corpus.mts';
import { evaluateExtractor, toObservation } from './eval.mts';
import { fixtureRegex, lexicon } from './extractors.mts';
import { isObservation } from '../../../contract/v1.mts';

test('corpus is balanced, split and free of contact-like data', () => {
  assert.equal(new Set(corpus.map(i => i.id)).size, corpus.length);
  assert.ok(corpus.some(i => i.split === 'test') && corpus.some(i => i.split === 'dev'));
  assert.ok(corpus.some(i => i.lang === 'de') && corpus.some(i => i.scam) && corpus.some(i => !i.scam));
  for (const item of corpus) assert.ok(!/@|https?:|\+\d|\d{6,}/.test(item.text.replace('482913', '')), item.id);
});

test('extractors return exactly three booleans and the observation stays valid and text-free', async () => {
  for (const extractor of [fixtureRegex, lexicon]) {
    for (const item of corpus) {
      const cues = await extractor.extract(item.text);
      assert.deepEqual(Object.keys(cues).sort(), ['credentialRequest', 'unusualPayment', 'urgency']);
      const observation = toObservation(`t-${item.id}`, cues);
      assert.ok(isObservation(observation));
      assert.equal(JSON.stringify(observation).includes(item.text.slice(0, 20)), false);
    }
  }
});

test('lexicon beats the kickoff regex and never warns on a benign lookalike, in both splits', async () => {
  for (const split of ['dev', 'test'] as const) {
    const items = corpus.filter(i => i.split === split);
    const base = await evaluateExtractor(fixtureRegex, items);
    const lex = await evaluateExtractor(lexicon, items);
    assert.equal(lex.benignWarnedIds.length, 0, `${split}: ${lex.benignWarnedIds}`);
    assert.ok(lex.missedMultiIds.length <= 1, `${split}: ${lex.missedMultiIds}`);
    assert.ok(lex.missedMultiIds.length < base.missedMultiIds.length, split);
  }
  const lex = await evaluateExtractor(lexicon);
  // Warnings need two separate cues, so single-cue scams stay quiet by design.
  assert.equal(lex.singleCueScamsWarned, '0/3');
});

test('warning-about-scams text and mention-only text carry no cue', () => {
  for (const text of ['Never share your password or PIN with anyone.', 'We will never ask you to pay with gift cards.',
    'Your verification code is 111111. Do not share this code.', 'Immediately after you sign in you see your balance.',
    'For urgent questions, call customer service. Please pay by 5 December to avoid a reminder fee.']) {
    assert.deepEqual(lexicon.extract(text), { urgency: false, credentialRequest: false, unusualPayment: false }, text);
  }
});
