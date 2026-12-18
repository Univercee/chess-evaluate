import { describe, expect, it } from 'vitest';
import { checkMessage } from './check-commit-msg.mjs';

describe('checkMessage', () => {
  it('lets Conventional Commits in English through, with a scope, a ! and a body', () => {
    expect(checkMessage('feat(play): start sound')).toEqual([]);
    expect(checkMessage('feat!: a new review format\n\nBREAKING CHANGE: old reviews are dropped')).toEqual([]);
    expect(checkMessage('chore(master): release 1.2.0')).toEqual([]);
    expect(checkMessage('fix: the Publish button\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\n')).toEqual([]);
  });

  it('lets the messages git writes itself through', () => {
    expect(checkMessage("Merge branch 'master' into feat/x")).toEqual([]);
    expect(checkMessage('Merge pull request #19 from Univercee/chore/split-admin')).toEqual([]);
    expect(checkMessage('Revert "feat: something"')).toEqual([]);
    expect(checkMessage('fixup! fix: something')).toEqual([]);
  });

  it('ignores the comment lines of the commit-msg file', () => {
    expect(checkMessage('fix: a typo\n# Пожалуйста, введите сообщение коммита\n#\tизменено: CLAUDE.md')).toEqual([]);
  });

  it('refuses another form, an unknown type or a long first line', () => {
    expect(checkMessage('Fixed the board')).toHaveLength(1);
    expect(checkMessage('feature: x')).toHaveLength(1);
    expect(checkMessage('fix:no space')).toHaveLength(1);
    expect(checkMessage('Feat: x')).toHaveLength(1);
    expect(checkMessage(`fix: ${'x'.repeat(100)}`)).toHaveLength(1);
  });

  it('refuses Russian or Chinese anywhere, a quoted UI name too', () => {
    expect(checkMessage('fix: кнопка')).toHaveLength(1);
    expect(checkMessage('fix: the «Проект» tab')).toHaveLength(1);
    expect(checkMessage('fix: a label\n\n中文 text')).toHaveLength(1);
    expect(checkMessage('Исправление', 'pull request title')).toHaveLength(2);
  });
});
