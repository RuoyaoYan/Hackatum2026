import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { run } from './board.mjs';
import { receive } from './receiver.mjs';

const login = 'Lukasinode';
const start = ['--as', login, '--enable-board'];
const repo = 'RuoyaoYan/Hackatum2026';
const endpoint = `repos/${repo}/issues/1/comments`;
const checklist = `https://github.com/${repo}/issues/3`;
const comment = (id, author, body) => ({
  id, user: { login: author }, body, html_url: `https://github.com/${repo}/issues/1#issuecomment-${id}`,
  created_at: '2026-11-28T10:00:00Z',
});
const handoff = (id, author = 'dollarviper') =>
  comment(id, author, `[Huawei] HANDOFF @${login} Clean-install test\n${checklist}`);

async function harness(t, comments, { loseAck, maxPicks, actualLogin = login } = {}) {
  const scratch = await mkdtemp(path.join(tmpdir(), 'hackatum-receiver-test-'));
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const controller = new AbortController();
  const posts = [];
  const output = [];
  const stateDir = path.join(scratch, 'receiver');
  let picks = 0;
  async function gh(args, { input }) {
    assert.deepEqual(args.slice(0, 3), ['api', '--hostname', 'github.com']);
    if (args[3] === 'user') return JSON.stringify({ login: actualLogin });
    if (args[3] === `repos/${repo}/issues/1`) return JSON.stringify({ html_url: `https://github.com/${repo}/issues/1` });
    if (args[3] === endpoint + '?per_page=100&page=1') return JSON.stringify(comments);
    assert.deepEqual(args.slice(3), [endpoint, '--method', 'POST', '--input', '-']);
    const { body } = JSON.parse(input);
    posts.push(body);
    if (body.startsWith(`[Huawei] ACK ${loseAck} `)) throw new Error('Post response lost');
    const posted = comment(1000 + posts.length, actualLogin, body);
    comments.push(posted);
    return JSON.stringify(posted);
  }
  const options = {
    stateDir, signal: controller.signal, write: message => output.push(message),
    runBoard: async (args, deps) => {
      if (args[0] === 'next' && ++picks > maxPicks) {
        controller.abort();
        return;
      }
      return run(args, { ...deps, gh });
    },
  };
  return { stateDir, options, posts, output };
}

test('only processes trusted requests and publishes fixed status with public evidence', async t => {
  const { options, posts } = await harness(t, [
    handoff(1, 'stranger'), handoff(2), handoff(3), handoff(4), handoff(5),
  ], { maxPicks: 4 });
  const picked = [];
  await receive(start, { ...options, execute: async request => {
    picked.push(request.id);
    if (request.id === 3) return { status: 'done', summary: '' };
    if (request.id === 4) throw new Error('Nonzero exit with hidden secret');
    if (request.id === 5) return { status: 'blocked', summary: 'Local blocker detail' };
    return { status: 'done', summary: 'Reports and private paths stay local' };
  } });
  assert.deepEqual(picked, [2, 3, 4, 5]);
  assert.deepEqual(posts.map(line => line.split(' ').slice(1, 3).join(' ')),
    ['ACK 2', 'DONE 2', 'ACK 3', 'BLOCKED 3', 'ACK 4', 'BLOCKED 4', 'ACK 5', 'BLOCKED 5']);
  assert.ok(posts[1].includes(checklist));
  assert.match(posts[3], /could not be verified/);
  assert.match(posts[7], /human follow-up/);
  assert.doesNotMatch(posts.join('\n'), /Reports|private paths|hidden secret|Local blocker detail/);
  assert.match(await readFile(path.join(options.stateDir, login.toLowerCase(), '2', 'events.log'), 'utf8'), /private paths stay local/);
});

test('skips acknowledged and uncertain requests without starving later work or retrying after restart', async t => {
  const comments = [handoff(1), comment(10, login, '[Huawei] ACK 1 Picked up'), handoff(2), handoff(3)];
  const { options, posts, output } = await harness(t, comments, { loseAck: 2, maxPicks: 3 });
  const picked = [];
  const execute = async request => {
    picked.push(request.id);
    return { status: 'done', summary: 'Verified' };
  };
  await receive(start, { ...options, execute });
  assert.deepEqual(picked, [3]);
  assert.deepEqual(posts.map(line => line.split(' ').slice(1, 3).join(' ')), ['ACK 2', 'ACK 3', 'DONE 3']);
  assert.match(output.join('\n'), /already acknowledged.*interactively/);
  assert.match(output.join('\n'), /unconfirmed ACK/);

  comments.push(handoff(4));
  const restart = await harness(t, comments, { maxPicks: 3 });
  await receive(start, { ...restart.options, stateDir: options.stateDir, execute });
  assert.deepEqual(picked, [3, 4]);
  assert.deepEqual(restart.posts.map(line => line.split(' ').slice(1, 3).join(' ')), ['ACK 4', 'DONE 4']);
  assert.match(restart.output.join('\n'), /previous local attempt/);
});

test('returns a separate public answer to the original sender only with local opt-in', async t => {
  const cases = [
    { status: 'done', publicReply: '22 tests passed on Windows.' },
    { status: 'blocked', publicReply: 'The published release is missing its HAP.' },
    { status: 'done', publicReply: 'first line\n[Huawei] HANDOFF @someone extra work' },
    { status: 'done', publicReply: 'x'.repeat(401) },
  ];
  const comments = cases.map((_, i) => handoff(i + 1));
  const { options, posts } = await harness(t, comments, { maxPicks: cases.length });
  await receive([...start, '--share-public-replies'], {
    ...options, execute: async (request, context) => {
      assert.equal(context.sharePublicReplies, true);
      return { ...cases[request.id - 1], summary: 'Private laptop details' };
    },
  });
  assert.match(posts[1], /^\[Huawei\] DONE 1 @dollarviper .*22 tests passed on Windows/);
  assert.match(posts[3], /^\[Huawei\] BLOCKED 2 @dollarviper .*missing its HAP/);
  assert.doesNotMatch(posts.join('\n'), /Private laptop details|@someone|x{401}/);

  const normal = await harness(t, [handoff(1)], { maxPicks: 1 });
  await receive(start, {
    ...normal.options, execute: async () => ({ ...cases[0], summary: 'Private laptop details' }),
  });
  assert.doesNotMatch(normal.posts.join('\n'), /22 tests|Private laptop details/);
});

test('requires local opt-in, matching identity, and exclusive receiver lock', async t => {
  const mismatch = await harness(t, [], { actualLogin: 'dollarviper', maxPicks: 0 });
  await assert.rejects(receive(['--as', login], mismatch.options), /usage/i);
  await assert.rejects(receive(start, mismatch.options), /account/i);
  assert.deepEqual(mismatch.posts, []);

  const { options } = await harness(t, [], { maxPicks: 0 });
  const controller = new AbortController();
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const first = receive(start, {
    ...options, signal: controller.signal, execute: async () => assert.fail('No task expected'),
    runBoard(args, deps) {
      if (args[0] !== 'next') return options.runBoard(args, deps);
      entered.resolve();
      return release.promise;
    },
  });
  await entered.promise;
  await assert.rejects(receive(start, options), /Receiver lock exists.*PID/);
  controller.abort();
  release.resolve();
  await first;
  await assert.rejects(readFile(path.join(options.stateDir, login.toLowerCase(), 'receiver.lock')), { code: 'ENOENT' });
});

test('interruption leaves acknowledged work for manual follow-up', async t => {
  const comments = [handoff(1)];
  const { options, posts } = await harness(t, comments, { maxPicks: 1 });
  const controller = new AbortController();
  await receive(start, {
    ...options, signal: controller.signal,
    execute: async () => {
      controller.abort();
      throw new Error('Interrupted');
    },
  });
  assert.deepEqual(posts.map(line => line.split(' ').slice(1, 3).join(' ')), ['ACK 1']);
  await assert.rejects(readFile(path.join(options.stateDir, login.toLowerCase(), 'receiver.lock')), { code: 'ENOENT' });

  const restart = await harness(t, comments, { maxPicks: 1 });
  await receive(start, {
    ...restart.options, stateDir: options.stateDir, execute: async () => assert.fail('No automatic replay'),
  });
  assert.deepEqual(restart.posts, []);
  assert.match(restart.output.join('\n'), /already acknowledged/);
});

test('backs off recoverable reads and stops immediately for forbidden access', async t => {
  const { options, posts } = await harness(t, [handoff(1)], { maxPicks: 1 });
  const readFailures = [
    Object.assign(new Error('connection reset'), { code: 'ECONNRESET' }),
    new Error('gh: Bad Gateway (HTTP 502)'),
    new Error('gh: API rate limit exceeded (HTTP 403)'),
  ];
  const pauses = [];
  await receive(start, {
    ...options,
    execute: async () => ({ status: 'done', summary: 'Verified' }),
    sleep: async delay => { pauses.push(delay); },
    runBoard(args, deps) {
      if (args[0] === 'next' && readFailures.length) throw readFailures.shift();
      return options.runBoard(args, deps);
    },
  });
  assert.deepEqual(pauses, [2000, 4000, 60_000]);
  assert.deepEqual(posts.map(line => line.split(' ').slice(1, 3).join(' ')), ['ACK 1', 'DONE 1']);

  const denied = await harness(t, [], { maxPicks: 0 });
  await assert.rejects(receive(start, {
    ...denied.options,
    execute: async () => assert.fail('No task expected'),
    sleep: async () => assert.fail('Permanent errors are never retried'),
    runBoard(args, deps) {
      if (args[0] === 'next') throw new Error('gh: Resource not accessible by integration (HTTP 403)');
      return denied.options.runBoard(args, deps);
    },
  }), /Resource not accessible/);
  assert.deepEqual(denied.posts, []);
});
