import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeClock, fixtures } from './fixtures.mts';
import type { CapabilityV1, DecisionV1 } from './v1.mts';
import { FixtureCallSink } from '../workstreams/platform/fixture-adapter.mts';
import { FixturePresenter } from '../workstreams/warnings/fixture-presenter.mts';

test('answer wins both observable callback orders at the five-second boundary', () => {
  const cap: CapabilityV1 = { version: 1, operation: 'conditionalEnd', target: 'oniro', build: 'fixture-a',
    status: 'available', permission: 'granted', evidence: 'fixture' };
  const { observation, expected } = fixtures.pocketCall;
  assert.ok(observation.feature === 'outgoingCall');
  const answer = { ...observation, facts: { ...observation.facts, callState: 'connected' as const } };
  const guarded: DecisionV1 = { ...expected, mode: 'guardedTimeout', choices: ['keepCall', 'endCall'] };
  for (const deliveredBeforeTick of [true, false]) {
    const clock = new FakeClock();
    const presenter = new FixturePresenter(() => clock.now(), cap.build);
    presenter.show(guarded, observation, cap);
    presenter.presentation({ ...guarded, event: 'operable', atMs: clock.now() });
    clock.advance(5000);
    if (deliveredBeforeTick) presenter.callChanged(answer);
    const request = presenter.tick(cap);
    if (deliveredBeforeTick) {
      assert.equal(request, null);
      assert.equal(presenter.active?.deadline, 8000);
    } else {
      // The callback is late. The telephony owner's atomic check already sees the answer.
      assert.ok(request);
      const outcome = new FixtureCallSink().commit(request, answer, cap,
        { target: cap.target, build: cap.build, generation: 0, enabled: true });
      assert.equal(outcome.outcome, 'noLongerApplicable');
      presenter.actionResult(outcome);
      presenter.callChanged(answer);
      assert.equal(presenter.active?.deadline, 8000);
    }
    clock.advance(3000);
    assert.equal(presenter.tick(cap), null);
    assert.equal(presenter.active, null);
  }
});
