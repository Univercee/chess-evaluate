/**
 * The page's SEO text (SEO config `text`, edited in seo.defaults.json) as blocks. Plain text, no HTML:
 * blocks are separated by blank lines; a block starting with "## " is a heading, one whose lines
 * all start with "- " is a list, with "1. " a numbered list, anything else a paragraph.
 * Used by both the build (seo-plugin.js, static HTML for crawlers) and the app (SeoText).
 */
export type SeoBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] };

const BULLET = /^[-*]\s+/;
const NUMBER = /^\d+[.)]\s+/;

export function parseSeoText(text: string): SeoBlock[] {
  const blocks: SeoBlock[] = [];
  for (const chunk of text.replace(/\r\n?/g, '\n').split(/\n\s*\n/)) {
    const lines = chunk
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    if (lines[0].startsWith('## ')) {
      blocks.push({ type: 'heading', text: lines[0].slice(3).trim() });
      // Text right under a heading, without a blank line, is the next block
      const rest = lines.slice(1);
      if (rest.length) blocks.push(...parseSeoText(rest.join('\n')));
    } else if (lines.every((line) => BULLET.test(line))) {
      blocks.push({ type: 'list', ordered: false, items: lines.map((line) => line.replace(BULLET, '')) });
    } else if (lines.every((line) => NUMBER.test(line))) {
      blocks.push({ type: 'list', ordered: true, items: lines.map((line) => line.replace(NUMBER, '')) });
    } else {
      blocks.push({ type: 'paragraph', text: lines.join(' ') });
    }
  }
  return blocks;
}
