// Fixture stand-in for the accessibility tree of a browser page: the visible text, alt text and
// ARIA labels a screen reader would expose. Used only by host tests on the synthetic pages.

const entities: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', euro: '€', mdash: '—', ndash: '–', hellip: '…',
};

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] === '#') {
      const value = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return entities[code.toLowerCase()] ?? match;
  });
}

/** Returns one line per text block, in document order. Scripts, styles and form values are skipped. */
export function accessibleLines(html: string): string[] {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<head\b[\s\S]*?<\/head>/gi, ' ');
  const labelled = body.replace(/<[^>]*\b(?:alt|aria-label)\s*=\s*"([^"]*)"[^>]*>/gi, (_tag, label: string) => `\n${label}\n`);
  return decode(labelled
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|button|a|section|header|footer|main|article|tr|td|th|label|span)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .split('\n').map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
}
