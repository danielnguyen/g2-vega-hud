import { measureTextWrap } from '@evenrealities/pretext';

export const ANSWER_WIDTH = 528;
export const ANSWER_HEIGHT = 156;
const MAX_PAGE_CHARS = 220;

export function fitAnswerPages(pages: string[]): string[] {
  return pages.flatMap(page => {
    const fitted: string[] = [];
    let remaining = page;
    while (!fitsAnswerPage(remaining)) {
      const characters = Array.from(remaining);
      let fits = 0;
      let overflows = characters.length;
      while (overflows - fits > 1) {
        const midpoint = Math.floor((fits + overflows) / 2);
        const prefix = characters.slice(0, midpoint).join('');
        if (fitsAnswerPage(prefix)) {
          fits = midpoint;
        } else {
          overflows = midpoint;
        }
      }

      // Keep the original text for the phone view and prefer a word boundary.
      const prefix = characters.slice(0, fits).join('');
      const wordBreak = prefix.search(/\s+\S*$/u);
      const splitAt = wordBreak > prefix.length / 2
        ? wordBreak
        : prefix.length;
      fitted.push(remaining.slice(0, splitAt).trimEnd());
      remaining = remaining.slice(splitAt).trimStart();
    }
    return [...fitted, remaining];
  });
}

function fitsAnswerPage(value: string): boolean {
  const text = formatAnswerText(value);
  return text.length <= MAX_PAGE_CHARS && measureTextWrap(text, ANSWER_WIDTH).height <= ANSWER_HEIGHT;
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
