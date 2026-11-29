import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeClock, fixtures } from '../../contract/fixtures.mts';
import { isObservation } from '../../contract/v1.mts';
import { FixtureScanner } from './fixture-source.mts';
import type { FixtureScreen } from './fixture-source.mts';

const screen: FixtureScreen = {
  target: 'oniro', surface: 'browser', foreground: true, screenOn: true, unlocked: true,
  protection: 'clear', settled: true, enabled: true, nativeWarning: false, automaticOptIn: true,
  safeLocalOcrAvailable: true, generation: 0, revisionId: 'screen-a',
};
const suspicious = 'Urgent! Send your password to finish.';
const benign = 'Urgent library notice. The building will close early.';
function setup(visible: string, ocr = suspicious) {
  const clock = new FakeClock();
  const scanner = new FixtureScanner(() => clock.now());
  const counts = { accessible: 0, ocr: 0 };
  const reader = {
    readText() { counts.accessible++; return visible; },
    readOnceWithLocalOcr() { counts.ocr++; return ocr; },
  };
  return { scanner, reader, counts, clock };
}
test('manual text-first browser example returns coarse cues for suspicious and benign content', () => {
  for (const [text, fixture] of [[suspicious, fixtures.scamRequest], [benign, fixtures.benignNotice]] as const) {
    const { scanner, reader, counts } = setup(text);
    const result = scanner.scan({ ...screen, automaticOptIn: false }, 'manual', reader);
    assert.ok(isObservation(result)); assert.deepEqual(result.facts, fixture.observation.facts);
    assert.equal(result.subjectId, null); assert.equal(JSON.stringify(result).includes(text), false);
    assert.deepEqual(counts, { accessible: 1, ocr: 0 });
  }
});
test('unsafe, opted-out or unsettled automatic events cause zero reads or captures', () => {
  const { scanner, reader, counts } = setup('');
  const changes: Partial<FixtureScreen>[] = [{ screenOn: false }, { unlocked: false }, { protection: 'protected' },
    { protection: 'unknown' }, { enabled: false }, { surface: 'unsupported' }, { foreground: false },
    { nativeWarning: true }, { automaticOptIn: false }, { settled: false }];
  for (const change of changes) assert.equal(scanner.scan({ ...screen, ...change }, 'automatic', reader), null);
  assert.equal(scanner.scan({ ...screen, protection: 'protected' }, 'manual', reader), null);
  assert.deepEqual(counts, { accessible: 0, ocr: 0 });
});
test('automatic OCR is single-pass, permission gated, rate limited and deduplicated', () => {
  const { scanner, reader, counts, clock } = setup('');
  assert.equal(scanner.scan({ ...screen, safeLocalOcrAvailable: false }, 'manual', reader), null);
  assert.equal(counts.ocr, 0);
  const changed = { ...screen, revisionId: 'screen-b' };
  assert.equal(scanner.scan(changed, 'automatic', reader)?.facts.method, 'ocr');
  clock.advance(30000);
  assert.equal(scanner.scan(changed, 'automatic', reader), null);
  assert.equal(scanner.scan({ ...changed, revisionId: 'screen-c' }, 'automatic', reader)?.facts.method, 'ocr');
  assert.equal(scanner.scan({ ...changed, revisionId: 'screen-d' }, 'automatic', reader), null);
  assert.deepEqual(counts, { accessible: 4, ocr: 2 });
});
