const MAX_PAGE_CHARS = 220;

export function fitAnswerPages(pages: string[]): string[] {
  return pages.flatMap(page => {
    const fitted: string[] = [];
    let remaining = page;
    while (formatAnswerText(remaining).length > MAX_PAGE_CHARS) {
      const characters = Array.from(remaining);
      let fits = 0;
      let overflows = characters.length;
      while (overflows - fits > 1) {
        const midpoint = Math.floor((fits + overflows) / 2);
        const prefix = characters.slice(0, midpoint).join('');
        if (formatAnswerText(prefix).length <= MAX_PAGE_CHARS) {
          fits = midpoint;
        } else {
          overflows = midpoint;
        }
      }

      // Keep the original characters for the phone view. Measure the display
      // text because normalization can expand characters such as an ellipsis.
      const prefix = characters.slice(0, fits).join('');
      const wordBreak = prefix.search(/\s+\S*$/u);
      const splitAt = wordBreak > 0 && formatAnswerText(prefix.slice(0, wordBreak)).length > MAX_PAGE_CHARS / 2
        ? wordBreak
        : prefix.length;
      fitted.push(remaining.slice(0, splitAt).trimEnd());
      remaining = remaining.slice(splitAt).trimStart();
    }
    return [...fitted, remaining];
  });
}

export function formatForGlasses(value: string): string {
  const normalized = formatAnswerText(value);
  return normalized.length <= MAX_PAGE_CHARS
    ? normalized
    : `${normalized.slice(0, MAX_PAGE_CHARS - 3).trim()}...`;
}

export function formatAnswerText(value: string): string {
  return normalizeForEvenDisplay(value)
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .trim();
}

export function normalizeForEvenDisplay(value: string): string {
  return value
    .replace(/\r\n/g, '\n')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u2022\u2023\u25E6\u2043\u2219]/g, '-')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/[^\x09\x0A\x20-\x7E]/g, '');
}
