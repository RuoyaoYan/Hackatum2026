import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { run } from './board.mjs';

const repo = 'team/project';
const issue = '1';
const endpoint = `repos/${repo}/issues/${issue}/comments`;
const permalink = (id, targetRepo = repo, targetIssue = issue) =>
  `https://github.com/${targetRepo}/issues/${targetIssue}#issuecomment-${id}`;

function comment(id, body, login = 'teammate') {
  return {
    id,
    body,
    user: { login },
    created_at: '2026-11-28T09:00:00Z',
    html_url: permalink(id),
  };
}

async function fakeBoard(t, initialComments = []) {
  const stateDir = await mkdtemp(join(tmpdir(), 'hackatum-board-'));
  t.after(() => rm(stateDir, { recursive: true, force: true }));
  const boards = new Map([[endpoint, initialComments]]);
  const calls = [];
  const posted = [];

  async function invoke(args, {
    as = 'reader',
    targetRepo = repo,
    targetIssue = issue,
    readAccount = () => as,
    readComments = (board) => boards.get(board) ?? [],
    issueUrl = `https://github.com/${targetRepo}/issues/${targetIssue}`,
    observeWrite,
    postError,
    runCommand = run,
    runOptions = {},
    returnResult = false,
  } = {}) {
    const output = [];
    const result = await runCommand([args[0], '--repo', targetRepo, '--issue', targetIssue, ...args.slice(1)], {
      ...runOptions,
      stateDir,
      write: async (text) => {
        output.push(text);
        await observeWrite?.(text);
      },
      gh: async ([verb, hostFlag, hostname, path, ...flags], { input, timeoutMs } = {}) => {
        assert.deepEqual([verb, hostFlag, hostname], ['api', '--hostname', 'github.com']);
        calls.push({ path, timeoutMs });
        if (path === 'user') {
          assert.deepEqual(flags, []);
          return JSON.stringify({ login: readAccount() });
        }

        const issuePath = `repos/${targetRepo}/issues/${targetIssue}`;
        if (path === issuePath) {
          assert.deepEqual(flags, []);
          return JSON.stringify({ html_url: issueUrl });
        }

        const board = `${issuePath}/comments`;
        if (flags.length) {
          assert.equal(path, board);
          assert.deepEqual(flags, ['--method', 'POST', '--input', '-']);
          const request = JSON.parse(input);
          posted.push(request);
          const id = 900 + posted.length;
          const saved = { ...comment(id, request.body, as), html_url: permalink(id, targetRepo, targetIssue) };
          boards.set(board, [...(boards.get(board) ?? []), saved]);
          if (postError) throw postError;
          return JSON.stringify(saved);
        }

        const address = new URL(path, 'https://api.github.com/');
        assert.equal(address.pathname, `/${board}`);
        assert.equal(address.searchParams.get('per_page'), '100');
        const page = Number(address.searchParams.get('page'));
        assert.ok(Number.isInteger(page) && page > 0);
        const comments = await readComments(board, page);
        return JSON.stringify(comments.slice((page - 1) * 100, page * 100));
      },
    });
    return returnResult ? result : output.join('');
  }

  return { boards, calls, invoke, posted, stateDir };
}

test('whoami uses the active account and read limits paginated history without consuming it', async (t) => {
  const comments = Array.from({ length: 102 }, (_, index) => comment(index + 1, `message ${index + 1}`));
  const { calls, invoke } = await fakeBoard(t, comments);

  assert.match(await invoke(['whoami']), /\breader\b/);
  const history = await invoke(['read', '--limit', '2']);
  assert.match(history, /message 101[\s\S]*message 102/);
  assert.doesNotMatch(history, /message (?:1|100)\b/);
  assert.match(history, /teammate/);
  assert.match(history, /2026-11-28/);
  assert.ok(history.includes(permalink(102)));
  assert.deepEqual(calls.filter(({ path }) => path !== 'user').map(({ path }) => path), [
    `${endpoint}?per_page=100&page=1`,
    `${endpoint}?per_page=100&page=2`,
  ]);

  const unread = await invoke(['unread']);
  assert.match(unread, /message 1\b[\s\S]*message 102/);
});

test('read marks exact, case-insensitive mentions at GitHub handle boundaries', async (t) => {
  const { boards, invoke } = await fakeBoard(t);
  for (const [body, expected] of [
    ['(@READER), please reply.', true],
    ['Please ask @reader', true],
    ['Prefix x@reader', false],
    ['Similar accounts @reader-other and @reader2', false],
    ['Team @reader/squad', false],
  ]) {
    boards.set(endpoint, [comment(1, body)]);
    const output = await invoke(['read']);
    assert.ok(output.includes(body));
    assert.equal(output.includes('[mentions you]'), expected, body);
  }
});

test('unread remembers delivery across a fresh load and isolates account, repository and issue', async (t) => {
  const first = comment(1, 'initial handoff');
  const next = comment(2, 'new handoff');
  const { boards, invoke } = await fakeBoard(t, [first]);
  boards.set('repos/team/other/issues/1/comments', [first]);
  boards.set('repos/team/project/issues/2/comments', [first]);

  assert.match(await invoke(['unread']), /initial handoff/);
  boards.set(endpoint, [first, next]);
  const { run: runCommand } = await import('./board.mjs?restart');
  const resumed = await invoke(['unread'], { runCommand });
  assert.match(resumed, /new handoff/);
  assert.doesNotMatch(resumed, /initial handoff/);
  assert.doesNotMatch(await invoke(['unread']), /handoff/);

  assert.match(await invoke(['unread'], { as: 'other-account' }), /initial handoff/);
  assert.match(await invoke(['unread'], { targetRepo: 'team/other' }), /initial handoff/);
  assert.match(await invoke(['unread'], { targetIssue: '2' }), /initial handoff/);
  assert.match(await invoke(['read']), /initial handoff/);
});

test('overlapping consumers retain the newer delivery', { timeout: 4000 }, async (t) => {
  const first = comment(1, 'earlier revision');
  const newer = comment(2, 'latest revision');
  const { invoke } = await fakeBoard(t, [first, newer]);
  let updated;

  const stale = await invoke(['unread'], {
    readComments: () => [first],
    observeWrite: async () => { updated = await invoke(['unread']); },
  });

  assert.match(stale, /earlier revision/);
  assert.match(updated, /latest revision/);
  assert.doesNotMatch(await invoke(['unread']), /revision/);
});

test('a failed later page leaves unread comments available for retry', async (t) => {
  const first = comment(1, 'already delivered');
  const comments = [first, ...Array.from({ length: 100 }, (_, index) => comment(index + 2, `unread ${index + 2}`))];
  const { boards, invoke } = await fakeBoard(t, [first]);
  assert.match(await invoke(['unread']), /already delivered/);
  boards.set(endpoint, comments);

  await assert.rejects(invoke(['unread'], {
    readComments: (_board, page) => {
      if (page === 2) throw new Error('GitHub returned HTTP 503');
      return comments;
    },
  }), /503/);
  const recovered = await invoke(['unread']);
  assert.match(recovered, /unread 2\b[\s\S]*unread 101/);
  assert.doesNotMatch(recovered, /already delivered/);
});

test('interrupted output leaves the undelivered comment available', async (t) => {
  const { invoke } = await fakeBoard(t, [comment(1, 'written handoff'), comment(2, 'pending handoff')]);
  await assert.rejects(invoke(['unread'], {
    observeWrite: (text) => {
      if (text.includes('pending handoff')) throw new Error('Output pipe closed');
    },
  }), /pipe closed/);

  const recovered = await invoke(['unread']);
  assert.match(recovered, /pending handoff/);
  assert.doesNotMatch(recovered, /written handoff/);
});

test('post sends exactly one JSON body and returns its permalink', async (t) => {
  const { invoke, posted, stateDir } = await fakeBoard(t);
  const inline = '@teammate Please check https://example.com/work?x=1&y=2.';
  const multiline = '@teammate Please confirm.\r\n\r\nResult `x` ≠ 0.\r\n';
  const bodyFile = join(stateDir, 'post body.md');
  await writeFile(bodyFile, multiline);

  assert.ok((await invoke(['post', '--body', inline])).includes(permalink(901)));
  assert.ok((await invoke(['post', '--body-file', bodyFile])).includes(permalink(902)));
  await assert.rejects(invoke(['post', '--body', inline, '--body-file', bodyFile]));
  await assert.rejects(invoke(['post', '--body', '\n  ']));
  await assert.rejects(invoke(['post', '--body', 'uncertain handoff'], {
    postError: new Error('Server response interrupted'),
  }), /Server response interrupted[\s\S]*read the board before retrying/i);

  assert.deepEqual(posted, [{ body: inline }, { body: multiline }, { body: 'uncertain handoff' }]);
});

test('wait ignores an own comment and returns when another account posts', async (t) => {
  const own = comment(1, 'own message', 'Reader');
  const handoff = comment(2, 'incoming handoff');
  const { boards, invoke } = await fakeBoard(t, [own]);
  let polls = 0;

  const output = await invoke(['wait', '--timeout', '2', '--interval', '0.01'], {
    readComments: () => {
      if (++polls === 2) boards.set(endpoint, [own, handoff]);
      return boards.get(endpoint);
    },
  });

  assert.equal(polls, 2);
  assert.match(output, /incoming handoff/);
  assert.doesNotMatch(output, /own message/);
  assert.doesNotMatch(await invoke(['unread']), /incoming handoff|own message/);
});

test('wait respects its deadline and reports GitHub failures', { timeout: 4000 }, async (t) => {
  const { calls, invoke } = await fakeBoard(t);
  const output = await invoke(['wait', '--timeout', '0.15', '--interval', '5']);
  assert.match(output, /timed out|timeout/i);
  const polls = calls.filter(({ path }) => path !== 'user');
  assert.ok(polls.length > 0);
  assert.ok(polls.every(({ timeoutMs }) => timeoutMs > 0 && timeoutMs <= 150));

  await assert.rejects(invoke(['wait', '--timeout', '2', '--interval', '0.01'], {
    readComments: () => { throw new Error('GitHub returned HTTP 401'); },
  }), /401/);
});

const teamRepo = 'RuoyaoYan/Hackatum2026';
const teamEndpoint = `repos/${teamRepo}/issues/1/comments`;
const sender = 'RuoyaoYan';
const recipient = 'Lukasinode';
const observers = ['dollarviper', 'mortar3108'];

function teamComment(id, body, author = sender) {
  return { ...comment(id, body, author), html_url: permalink(id, teamRepo) };
}

async function fakeTeamBoard(t, initial = []) {
  const { boards, calls, invoke, posted } = await fakeBoard(t);
  boards.set(teamEndpoint, initial);
  return {
    boards,
    calls,
    posted,
    as: (login, args, options) => invoke(args, { as: login, targetRepo: teamRepo, ...options }),
  };
}

test('competing claims, witnessed takeover, stale replay and release converge across accounts', async t => {
  const log = [
    teamComment(1, '[Huawei] CLAIM #104 scratch', 'outsider'),
    teamComment(2, '[Huawei] CLAIM #3 track checklist'),
    teamComment(3, '[Huawei] CLAIM #104 gallery check'),
    teamComment(4, '[Optiver] CLAIM #104 competing edit', recipient),
    teamComment(5, '[Huawei] RELEASE #104 still reviewing', recipient),
    teamComment(6, '[Huawei] REASSIGN #104 @Lukasinode from 3 self takeover', recipient),
  ];
  const { as } = await fakeTeamBoard(t, log);
  assert.match(await as(recipient, ['claims']), /#104 @RuoyaoYan gallery check/);
  assert.doesNotMatch(await as(sender, ['claims']), /#3 @/);
  log.push(teamComment(7, '[Huawei] REASSIGN #104 @Lukasinode from 3 missed check-in; replacement agreed', observers[0]));
  log.push(teamComment(8, '[Huawei] REASSIGN #104 @mortar3108 from 3 stale reference', observers[0]));
  log.push(teamComment(9, '[Huawei] RELEASE #104 former claimant', sender));
  for (const actor of [sender, recipient, ...observers]) {
    assert.match(await as(actor, ['claims']), /#104 @Lukasinode .*\n.*#issuecomment-7/);
  }
  log.push(teamComment(10, '[Optiver] RELEASE #104 wrong track', recipient));
  assert.match(await as(sender, ['claims']), /@Lukasinode/);
  log.push(teamComment(11, '[Huawei] RELEASE #104 verified', recipient));
  assert.match(await as(sender, ['claims']), /No active claims/);
});

test('the recipient recovers an open handoff and its ACK across sessions while peers can observe', async (t) => {
  const { as } = await fakeTeamBoard(t);
  const handoff = '[Optiver] HANDOFF @Lukasinode Run the rehearsal at https://example.com/work/42';
  const url = permalink(901, teamRepo);

  assert.ok((await as(sender, ['post', '--body', handoff])).includes(url));
  assert.ok((await as(recipient, ['unread'])).includes(handoff));
  const pending = await as(recipient, ['inbox']);
  assert.match(pending, /\[pending\]/);
  assert.ok(pending.includes(url));
  assert.ok(pending.includes(handoff));
  assert.ok((await as(recipient, ['next', '--timeout', '2'])).includes(url));
  assert.match(await as(sender, ['inbox']), /No open requests/i);
  for (const observer of observers) {
    assert.ok((await as(observer, ['read'])).includes(handoff));
    assert.match(await as(observer, ['inbox']), /No open requests/i);
  }

  await as(recipient, ['post', '--body', '[Optiver] ACK 901 I picked this up.']);
  const { run: runCommand } = await import('./board.mjs?handoff-restart');
  for (const args of [['inbox'], ['next', '--timeout', '2']]) {
    const resumed = await as(recipient, args, { runCommand });
    assert.match(resumed, /\[acknowledged\]/);
    assert.ok(resumed.includes(url));
  }

  await as(recipient, ['post', '--body', '[Optiver] DONE 901 Rehearsal passed.']);
  assert.match(await as(recipient, ['inbox'], { runCommand }), /No open requests/i);
});

test('only trusted first-line requests and recipient-signed statuses in context affect pickup', async (t) => {
  const messages = [
    teamComment(1, '[Optiver] HANDOFF @Lukasinode Untrusted public author.', 'outside-account'),
    teamComment(2, 'FYI @Lukasinode\n[Optiver] HANDOFF @Lukasinode Second line.'),
    teamComment(3, '> [Optiver] HANDOFF @Lukasinode Quoted example.'),
    teamComment(4, '[Unknown] HANDOFF @Lukasinode Unknown track.'),
    teamComment(5, '[Optiver] HANDOFF @Lukasinode-other Different recipient.'),
    teamComment(6, '[Optiver] REVIEW @Lukasinode\nAction starts on second line.'),
    teamComment(7, '[Optiver] HANDOFF @Lukasinode Regular handoff.'),
    teamComment(8, '[huawei] rEvIeW\t@lUkAsInOdE\tReview the demo.'),
    teamComment(9, '[Huawei] BLOCKER @Lukasinode Urgent device issue.'),
    teamComment(10, '[Optiver] ACK 7 Seeded impersonation.', observers[0]),
    teamComment(11, '[Optiver] DONE 7 Sender cannot close.', sender),
    teamComment(12, '[Huawei] BLOCKED 7 Wrong track.', recipient),
    teamComment(13, '[Optiver] DONE 70 Wrong request ID.', recipient),
    teamComment(14, 'Foreshadowing\n[Optiver] DONE 7 Not a status on the first line.', recipient),
  ];
  const { as } = await fakeTeamBoard(t, messages);

  const inbox = await as(recipient, ['inbox']);
  assert.equal((inbox.match(/\[pending\]/g) ?? []).length, 3);
  assert.doesNotMatch(inbox, /\[acknowledged\]/);
  assert.deepEqual(inbox.match(/#issuecomment-\d+/g), ['#issuecomment-7', '#issuecomment-8', '#issuecomment-9']);
  const first = await as(recipient, ['next', '--timeout', '2']);
  assert.deepEqual(first.match(/#issuecomment-\d+/g), ['#issuecomment-7']);

  await as(recipient, ['post', '--body', '[Optiver] BLOCKED 7 Missing access.']);
  await as(recipient, ['post', '--body', '[Huawei] DONE 8 Review complete.']);
  const urgent = await as(recipient, ['next', '--timeout', '2']);
  assert.deepEqual(urgent.match(/#issuecomment-\d+/g), ['#issuecomment-9']);
  assert.match(urgent, /Urgent device issue/);
});

test('next waits across unrelated activity and stops when the matching request arrives', async (t) => {
  const progress = [teamComment(1, '[Huawei] BLOCKER @mortar3108 Urgent device issue.')];
  const requested = teamComment(2, '[Huawei] HANDOFF @Lukasinode Verify the demo.');
  const { as } = await fakeTeamBoard(t);
  let polls = 0;
  const next = await as(recipient, ['next', '--timeout', '2', '--interval', '0.01'], {
    readComments: () => ++polls === 1 ? progress : [...progress, requested],
  });
  assert.equal(polls, 2);
  assert.deepEqual(next.match(/#issuecomment-\d+/g), ['#issuecomment-2']);
});

test('next times out when all requests are for other accounts', { timeout: 4000 }, async (t) => {
  const { as } = await fakeTeamBoard(t, [teamComment(1, '[Huawei] BLOCKER @mortar3108 Urgent device issue.')]);
  const output = await as(recipient, ['next', '--timeout', '0.15', '--interval', '5']);
  assert.match(output, /timed out|timeout/i);
  assert.doesNotMatch(output, /Urgent device issue/);
});

test('automatic pickup rejects an untrusted account or foreign board and stays read-only', async (t) => {
  const { as, calls, posted } = await fakeTeamBoard(t, [teamComment(1, '[Huawei] HANDOFF @Lukasinode Check the demo.')]);
  await assert.rejects(as('outside-account', ['inbox']));
  await assert.rejects(as(recipient, ['inbox'], { targetRepo: 'team/foreign' }));
  await assert.rejects(as(recipient, ['next', '--timeout', '2'], { targetIssue: '2' }));

  assert.ok(calls.every(({ path }) => path === 'user'));
  assert.deepEqual(posted, []);
});

test('automatic pickup rejects comments returned from a foreign board', async (t) => {
  const request = teamComment(1, '[Huawei] HANDOFF @Lukasinode Check the demo.');
  const { as, boards } = await fakeTeamBoard(t);
  for (const url of [permalink(1, 'team/foreign'), permalink(1, teamRepo, '2')]) {
    boards.set(teamEndpoint, [{ ...request, html_url: url }]);
    await assert.rejects(as(recipient, ['inbox']));
    await assert.rejects(as(recipient, ['next', '--timeout', '2']));
  }
});

test('embedded receiver gets structured results and skips an older acknowledged request', async (t) => {
  const older = teamComment(1, '[Optiver] HANDOFF @Lukasinode Earlier rehearsal.');
  const ack = teamComment(2, '[Optiver] ACK 1 In progress.', recipient);
  const newer = teamComment(3, '[Huawei] REVIEW @Lukasinode Check the demo.\nBuild evidence is attached.');
  const { as } = await fakeTeamBoard(t, [older, ack]);
  const embedded = { returnResult: true, runOptions: { expectedLogin: recipient.toLowerCase() } };

  assert.equal(await as(recipient, ['whoami'], embedded), recipient);
  assert.deepEqual(await as(recipient, ['inbox'], embedded), [{
    id: 1, track: 'Optiver', state: 'acknowledged', author: sender, recipient, body: older.body, url: older.html_url,
  }]);

  let polls = 0;
  const next = await as(recipient, ['next', '--timeout', '2', '--interval', '0.01'], {
    ...embedded,
    readComments: () => ++polls === 1 ? [older, ack] : [older, ack, newer],
    runOptions: { ...embedded.runOptions, excludeIds: new Set([older.id]) },
  });
  assert.equal(polls, 2);
  assert.deepEqual(next, {
    id: 3, track: 'Huawei', state: 'pending', author: sender, recipient, body: newer.body, url: newer.html_url,
  });
});

test('embedded receiver checks account continuity and the canonical issue before posting', async (t) => {
  const { as, calls, posted } = await fakeTeamBoard(t);
  const guarded = { returnResult: true, runOptions: { expectedLogin: recipient } };
  const body = '[Optiver] ACK 1 In progress.';
  const post = ['post', '--body', body];
  const issuePath = `repos/${teamRepo}/issues/1`;
  const paths = () => calls.splice(0).map(({ path }) => path);

  await assert.rejects(as(observers[0], post, guarded), /active GitHub account.*receiver expects/i);
  assert.deepEqual(paths(), ['user']);

  await assert.rejects(as(recipient, post, {
    ...guarded,
    issueUrl: `https://github.com/${teamRepo}/issues/2`,
  }), /issue outside the team board/i);
  assert.deepEqual(paths(), ['user', issuePath]);

  let accountChecks = 0;
  await assert.rejects(as(recipient, post, {
    ...guarded,
    readAccount: () => accountChecks++ === 0 ? recipient : observers[1],
  }), /active GitHub account.*receiver expects/i);
  assert.deepEqual(paths(), ['user', issuePath, 'user']);
  assert.deepEqual(posted, []);

  assert.equal(await as(recipient, post, guarded), permalink(901, teamRepo));
  assert.deepEqual(paths(), ['user', issuePath, 'user', teamEndpoint]);
  assert.deepEqual(posted, [{ body }]);
});
