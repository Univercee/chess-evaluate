import { describe, expect, it } from 'vitest';
import { parseSeoText } from './seoText';

describe('parseSeoText', () => {
  it('headings, paragraphs and both kinds of lists, split by blank lines', () => {
    const text = '## How it works\n\nFirst line\nsame paragraph\n\n- one\n- two\n\n1. first\n2) second';
    expect(parseSeoText(text)).toEqual([
      { type: 'heading', text: 'How it works' },
      { type: 'paragraph', text: 'First line same paragraph' },
      { type: 'list', ordered: false, items: ['one', 'two'] },
      { type: 'list', ordered: true, items: ['first', 'second'] },
    ]);
  });

  it('text right under a heading is its own block', () => {
    expect(parseSeoText('## Title\n- a\n- b')).toEqual([
      { type: 'heading', text: 'Title' },
      { type: 'list', ordered: false, items: ['a', 'b'] },
    ]);
  });

  it('a block mixing list lines and text is a paragraph; Windows line ends work; empty text is no blocks', () => {
    expect(parseSeoText('- a\nplain')).toEqual([{ type: 'paragraph', text: '- a plain' }]);
    expect(parseSeoText('one\r\n\r\ntwo')).toHaveLength(2);
    expect(parseSeoText('  \n\n ')).toEqual([]);
  });

  it('keeps HTML as text (escaping is up to whoever renders it)', () => {
    expect(parseSeoText('<b>x</b>')).toEqual([{ type: 'paragraph', text: '<b>x</b>' }]);
  });
});
