import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { activeClaims, checkTeamAccount, checkTeamBoard, openRequests, teamBoardUrl } from './handoffs.mjs';

const help = `Usage: node tools/board.mjs COMMAND --repo OWNER/REPO --issue NUMBER [options]

  whoami                        Show the signed-in github.com account.
  read [--limit N]              Show all comments or the newest N, oldest first.
  unread                        Deliver all previously unseen comments.
  post --body TEXT              Publish one comment and print its link.
  post --body-file PATH         Read the comment from a UTF-8 file.
  wait [--timeout SECONDS] [--interval SECONDS]
                                Wait for comments by other accounts (defaults: 60s, 5s).
  inbox                         List open team requests addressed to your account.
  claims                        Show who currently holds each team task.
  next [--timeout SECONDS] [--interval SECONDS]
                                Return the oldest open team request or wait (same defaults).

read leaves the cursor alone. unread and wait share local delivery receipts for
the account, repo and issue. First use includes existing comments. wait skips
your own comments and records them as seen. An interrupted or overlapping
delivery can repeat a comment. Set BOARD_STATE_DIR to override local storage.
inbox and next use RuoyaoYan/Hackatum2026#1. ACK keeps a request open.
DONE or BLOCKED from its recipient on the same track closes it.
Use post only with authorization. After an uncertain result, read before retrying.
`;

function clean(text) {
  return stripVTControlCharacters(text.replaceAll('\r\n', '\n'))
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ');
}

function parse(argv) {
  const [command, ...args] = argv;
  const timing = ['--timeout', '--interval'];
  const extra = { whoami: [], read: ['--limit'], unread: [], post: ['--body', '--body-file'], wait: timing, inbox: [], next: timing, claims: [] };
  if (!Object.hasOwn(extra, command)) throw new Error('Unknown command. Run with --help for usage.');
  const allowed = ['--repo', '--issue', ...extra[command]];
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i];
    if (!allowed.includes(key) || Object.hasOwn(options, key) || args[i + 1] === undefined) {
      throw new Error(`Invalid or incomplete option ${key}. Run with --help for usage.`);
    }
    options[key] = args[i + 1];
  }
  const repo = options['--repo'] ?? '';
  const issue = options['--issue'] ?? '';
  if (!/^[\w-]+\/[\w.-]+$/.test(repo) || ['.', '..'].includes(repo.split('/')[1])) {
    throw new Error('Supply --repo OWNER/REPO.');
  }
  if (!/^[1-9]\d*$/.test(issue)) throw new Error('Supply --issue with a positive issue number.');
  if ('--limit' in options && (!/^[1-9]\d*$/.test(options['--limit']) || !Number.isSafeInteger(Number(options['--limit'])))) {
    throw new Error('--limit must be a positive integer.');
  }
  if (command === 'post' && ('--body' in options) === ('--body-file' in options)) {
    throw new Error('Supply exactly one of --body or --body-file.');
  }
  return { command, options, repo, issue };
}

function duration(value, name, allowZero) {
  const ms = Number(value) * 1000;
  if (!/^\d*\.?\d+$/.test(value) || ms > 2_147_483_647 || (!allowZero && ms < 1)) {
    throw new Error(`${name} must be a duration in seconds within the system timer range.`);
  }
  return Math.ceil(ms);
}

function github(args, { input, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = execFile('gh', args, {
      timeout: timeoutMs, killSignal: 'SIGKILL', windowsHide: true, maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      if (error.code === 'ENOENT') return reject(new Error('Install GitHub CLI (gh), then run gh auth login --hostname github.com.'));
      const message = error.killed ? 'GitHub request timed out.' : stderr.trim() || error.message;
      reject(Object.assign(new Error(message), { timedOut: error.killed }));
    });
    // A failed gh process may close stdin before we finish sending the body.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

function localState() {
  if (process.env.BOARD_STATE_DIR) return process.env.BOARD_STATE_DIR;
  const base = process.platform === 'win32'
    ? process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local')
    : process.env.XDG_STATE_HOME || path.join(homedir(), '.local', 'state');
  return path.join(base, 'hackatum-board');
}

function stdout(text) {
  return new Promise((resolve, reject) => process.stdout.write(text, error => error ? reject(error) : resolve()));
}

class WaitExpired extends Error {}

export async function run(argv, { gh = github, write = stdout, stateDir = localState(), expectedLogin, excludeIds = [] } = {}) {
  if (!argv.length || ['help', '-h', '--help'].includes(argv[0]) || (argv.length === 2 && argv[1] === '--help')) {
    return write(help);
  }
  const { command, repo, issue, options } = parse(argv);
  const inbox = command === 'inbox' || command === 'next';
  const guardedPost = command === 'post' && expectedLogin !== undefined;
  if (inbox || guardedPost || command === 'claims') checkTeamBoard(repo, issue);
  if (expectedLogin !== undefined) checkTeamAccount(expectedLogin);
  const waiting = command === 'wait' || command === 'next';
  const deadline = waiting ? performance.now() + duration(options['--timeout'] ?? '60', '--timeout', true) : Infinity;
  const interval = waiting ? duration(options['--interval'] ?? '5', '--interval', false) : 0;
  const issueEndpoint = `repos/${repo}/issues/${issue}`;
  const endpoint = `${issueEndpoint}/comments`;

  async function pause() {
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw new WaitExpired();
    await sleep(Math.min(interval, remaining));
  }

  async function api(endpoint, args = [], input) {
    const remaining = Math.ceil(deadline - performance.now());
    if (remaining <= 0) throw new WaitExpired();
    let result;
    try {
      result = await gh(['api', '--hostname', 'github.com', endpoint, ...args], { input, timeoutMs: Math.min(30_000, remaining) });
    } catch (error) {
      if (error.timedOut && remaining <= 30_000) throw new WaitExpired();
      throw error;
    }
    if (performance.now() >= deadline) throw new WaitExpired();
    return JSON.parse(result);
  }

  async function account(expected = expectedLogin) {
    const { login } = await api('user');
    if (typeof login !== 'string' || !/^[\w-]+(?:\[bot\])?$/i.test(login)) {
      throw new Error('GitHub returned an invalid account. Check gh auth status --hostname github.com.');
    }
    if (expected !== undefined && login.toLowerCase() !== expected.toLowerCase()) {
      throw new Error(`The active GitHub account is @${login}. This receiver expects @${expected}.`);
    }
    return login;
  }

  async function history() {
    const comments = [];
    for (let page = 1; ; page++) {
      const batch = await api(`${endpoint}?per_page=100&page=${page}`);
      if (!Array.isArray(batch)) throw new Error('Unexpected GitHub comments response.');
      for (const comment of batch) {
        if (!Number.isSafeInteger(comment?.id) || comment.id <= 0 || typeof comment.body !== 'string' ||
            typeof comment.html_url !== 'string' || typeof comment.created_at !== 'string' ||
            (comment.user != null && typeof comment.user.login !== 'string')) {
          throw new Error('Incomplete GitHub comment. Retry the read.');
        }
        comments.push(comment);
      }
      if (batch.length < 100) return comments;
    }
  }

  if (command === 'post') {
    const body = options['--body'] ?? await readFile(options['--body-file'], 'utf8');
    if (!body.trim()) throw new Error('The comment body is empty.');
    if (guardedPost) {
      await account();
      const issue = await api(issueEndpoint);
      if (issue.html_url?.toLowerCase() !== teamBoardUrl.toLowerCase()) {
        throw new Error('GitHub returned an issue outside the team board.');
      }
      await account();
    }
    let url;
    try {
      const posted = await api(endpoint, ['--method', 'POST', '--input', '-'], JSON.stringify({ body }));
      url = posted.html_url;
      if (typeof url !== 'string' || !url) throw new Error('Missing comment URL.');
      if (guardedPost && (posted.user?.login?.toLowerCase() !== expectedLogin.toLowerCase() ||
          url.toLowerCase() !== `${teamBoardUrl}#issuecomment-${posted.id}`.toLowerCase())) {
        throw new Error('The published comment has an unexpected board or author.');
      }
    } catch (error) {
      throw new Error(`${error.message}\nRead the board before retrying this post to avoid duplicates.`);
    }
    await write(clean(url) + '\n');
    return url;
  }

  try {
    const login = await account();
    if (command === 'whoami') {
      await write(login + '\n');
      return login;
    }
    if (command === 'claims') {
      checkTeamAccount(login);
      const claims = activeClaims(await history());
      for (const claim of claims) {
        await write(clean(`[${claim.track}] #${claim.issue} @${claim.author} ${claim.detail}\n${claim.url}`) + '\n');
      }
      if (!claims.length) await write('No active claims.\n');
      return claims;
    }
    const escapedLogin = login.replaceAll('[', '\\[').replaceAll(']', '\\]');
    const mention = new RegExp(`(?:^|[^\\w@-])@${escapedLogin}(?![\\w/-])`, 'i');
    function format(comment) {
      const author = comment.user?.login ?? 'deleted account';
      const label = mention.test(comment.body) ? ' [mentions you]' : '';
      const body = clean(comment.body).split('\n').map(line => '  ' + line).join('\n');
      return `${clean(comment.created_at)} @${clean(author)}${label}\n${clean(comment.html_url)}\n${body}\n\n`;
    }
    if (command === 'read') {
      const comments = await history();
      const recent = '--limit' in options ? comments.slice(-Number(options['--limit'])) : comments;
      for (const comment of recent) await write(format(comment));
      if (!recent.length) await write('No comments.\n');
      return;
    }
    if (inbox) {
      checkTeamAccount(login);
      const excluded = new Set(excludeIds);
      for (;;) {
        const open = openRequests(await history(), login).filter(({ comment }) => !excluded.has(comment.id));
        if (open.length) {
          if (expectedLogin !== undefined) await account(login);
          const entries = [];
          for (const { comment, track, state } of waiting ? open.slice(0, 1) : open) {
            await write(`Request #${comment.id} [${state}]\n${format(comment)}`);
            entries.push({
              id: comment.id, track: track === 'optiver' ? 'Optiver' : 'Huawei', state,
              author: comment.user.login, recipient: login, body: comment.body, url: comment.html_url,
            });
          }
          return waiting ? entries[0] : entries;
        }
        if (!waiting) {
          await write('No open requests.\n');
          return [];
        }
        await pause();
        await account(login);
      }
    }

    const key = createHash('sha256').update(`github.com/${repo}/${issue}/${login}`.toLowerCase()).digest('hex');
    const cursor = path.join(stateDir, key);
    await mkdir(cursor, { recursive: true, mode: 0o700 });
    for (;;) {
      const comments = await history();
      const seen = new Set(await readdir(cursor));
      let delivered = 0;
      for (const comment of comments) {
        if (performance.now() >= deadline) {
          if (delivered) return;
          throw new WaitExpired();
        }
        const id = String(comment.id);
        if (seen.has(id)) continue;
        const own = comment.user?.login?.toLowerCase() === login.toLowerCase();
        if (!(waiting && own)) {
          await write(format(comment));
          delivered++;
        }
        // A receipt is atomic and monotonic. Concurrent or interrupted output can replay.
        await mkdir(path.join(cursor, id), { recursive: true, mode: 0o700 });
        seen.add(id);
      }
      if (delivered) return;
      if (!waiting) return write('No unread comments.\n');
      await pause();
    }
  } catch (error) {
    if (error instanceof WaitExpired) {
      await write('Wait timed out.\n');
      return;
    }
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.stdout.on('error', () => {}); // The write callback propagates pipe failures.
  run(process.argv.slice(2)).catch(error => {
    process.stderr.write(`board: ${clean(error.message)}\n`);
    process.exitCode = 1;
  });
}
