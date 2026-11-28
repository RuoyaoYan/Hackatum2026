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
