const teamRepo = 'RuoyaoYan/Hackatum2026';
export const teamBoardUrl = `https://github.com/${teamRepo}/issues/1`;
const team = new Set(['ruoyaoyan', 'lukasinode', 'dollarviper', 'mortar3108']);
const requestLine = /^\[(Optiver|Huawei)\][ \t]+(?:HANDOFF|REVIEW|BLOCKER)[ \t]+@([a-z0-9-]+)[ \t]+\S.*$/i;
const statusLine = /^\[(Optiver|Huawei)\][ \t]+(ACK|DONE|BLOCKED)[ \t]+([1-9]\d*)(?:[ \t]+.*)?$/i;

export function checkTeamBoard(repo, issue) {
  if (repo.toLowerCase() !== teamRepo.toLowerCase() || issue !== '1') {
    throw new Error(`The team inbox is available only on ${teamRepo}#1.`);
  }
}

export function checkTeamAccount(login) {
  if (!team.has(login.toLowerCase())) throw new Error(`@${login} is outside the four-account team roster.`);
}

// GitHub lists issue comments oldest first. A losing claim never becomes active implicitly.
export function activeClaims(comments) {
  const claims = new Map();
  for (const comment of comments) {
    const author = comment.user?.login;
    if (!author || !team.has(author.toLowerCase())) continue;
    if (comment.html_url.toLowerCase() !== `${teamBoardUrl}#issuecomment-${comment.id}`.toLowerCase()) {
      throw new Error('GitHub returned a comment outside the team board.');
    }
    const firstLine = comment.body.split(/\r?\n/, 1)[0];
    // A third teammate records a recovery agreed with the replacement. Tying it to the
    // observed claim ID prevents two recoveries from replacing each other silently.
    const transfer = /^\[(Huawei|Optiver)\] +REASSIGN +#([1-9]\d*) +@([a-z0-9-]+) +from +([1-9]\d*) +(.+)$/i.exec(firstLine);
    if (transfer) {
      const [, track, issue, replacement, observedId, detail] = transfer;
      const current = claims.get(issue);
      if (current?.id === Number(observedId) && current.track.toLowerCase() === track.toLowerCase() &&
          team.has(replacement.toLowerCase()) && new Set([author, replacement, current.author].map(s => s.toLowerCase())).size === 3) {
        claims.set(issue, { track, issue, author: replacement, detail, url: comment.html_url, id: comment.id });
      }
      continue;
    }
    const match = /^\[(Huawei|Optiver)\] +(CLAIM|RELEASE) +#([1-9]\d*)(?: +(.+))?$/i.exec(firstLine);
    if (!match || Number(match[3]) <= 3) continue;
    const [, track, action, issue, detail] = match;
    const current = claims.get(issue);
    if (action.toUpperCase() === 'CLAIM') {
      if (!current) claims.set(issue, { track, issue, author, detail: detail || '', url: comment.html_url, id: comment.id });
    } else if (current?.author.toLowerCase() === author.toLowerCase() && current.track.toLowerCase() === track.toLowerCase()) {
      claims.delete(issue);
    }
  }
  return [...claims.values()];
}

// GitHub returns issue comments oldest first. The board itself is the durable queue.
export function openRequests(comments, login) {
  const recipient = login.toLowerCase();
  const requests = new Map();
  for (const comment of comments) {
    const url = `${teamBoardUrl}#issuecomment-${comment.id}`;
    if (comment.html_url.toLowerCase() !== url.toLowerCase()) {
      throw new Error('GitHub returned a comment outside the team board.');
    }
    const sender = comment.user?.login?.toLowerCase();
    if (!team.has(sender)) continue;
    const firstLine = comment.body.split(/\r?\n/, 1)[0];
    if (sender === recipient) {
      const status = statusLine.exec(firstLine);
      if (!status) continue;
      const entry = requests.get(status[3]);
      if (entry && entry.track === status[1].toLowerCase() && entry.state !== 'closed') {
        entry.state = status[2].toUpperCase() === 'ACK' ? 'acknowledged' : 'closed';
      }
    } else {
      const request = requestLine.exec(firstLine);
      const id = String(comment.id);
      if (request && request[2].toLowerCase() === recipient && !requests.has(id)) {
        requests.set(id, { comment, track: request[1].toLowerCase(), state: 'pending' });
      }
    }
  }
  return [...requests.values()].filter(entry => entry.state !== 'closed');
}
