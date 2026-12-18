#!/usr/bin/env node
/**
 * Checks commit messages and pull request titles against the project's rules (the git-workflow
 * skill): Conventional Commits, written in English.
 *
 *   node scripts/check-commit-msg.mjs <message file>       the commit-msg hook (.githooks/commit-msg)
 *   node scripts/check-commit-msg.mjs --range <base>..<head> [--title <pull request title>]   CI
 *
 * Messages git writes itself (merges, reverts, fixup!/squash!) are let through.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const TYPES = ['feat', 'fix', 'perf', 'refactor', 'docs', 'chore', 'test', 'ci', 'build', 'style', 'revert'];
const SUBJECT = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9 ._/-]+\\))?!?: \\S`);
const MAX_SUBJECT = 100;
/** Scripts that mean the text isn't English: Cyrillic and Chinese, Japanese, Korean */
const NOT_ENGLISH = /[\p{Script=Cyrillic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

/** The problems of one message (empty when it is fine); `what` names it in the errors */
export function checkMessage(message, what = 'commit message') {
  const text = message
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .trim();
  const subject = text.split('\n')[0] ?? '';
  if (/^(Merge |Revert "|fixup! |squash! |amend! )/.test(subject)) return [];
  const problems = [];
  if (!SUBJECT.test(subject)) {
    problems.push(`${what}: "${subject}" is not a Conventional Commit: <type>[(scope)][!]: <summary>, type one of ${TYPES.join(', ')}`);
  } else if (subject.length > MAX_SUBJECT) {
    problems.push(`${what}: the first line is ${subject.length} characters, at most ${MAX_SUBJECT}`);
  }
  const line = text.split('\n').find((l) => NOT_ENGLISH.test(l));
  if (line) problems.push(`${what}: write it in English, UI names translated too: "${line.trim()}"`);
  return problems;
}

function commitsIn(range) {
  const out = execFileSync('git', ['log', '--format=%H%x00%B%x01', range], { encoding: 'utf8' });
  return out
    .split('\x01')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [sha, body] = entry.split('\x00');
      return { sha, body };
    });
}

function main(args) {
  const problems = [];
  if (args[0] === '--range' || args[0] === '--title') {
    for (let i = 0; i < args.length; i += 2) {
      const [flag, value] = [args[i], args[i + 1] ?? ''];
      if (flag === '--title') problems.push(...checkMessage(value, 'pull request title'));
      else if (flag === '--range') for (const c of commitsIn(value)) problems.push(...checkMessage(c.body, `commit ${c.sha.slice(0, 7)}`));
      else throw new Error(`unknown argument ${flag}`);
    }
  } else if (args[0]) {
    problems.push(...checkMessage(readFileSync(args[0], 'utf8')));
  } else {
    throw new Error('usage: check-commit-msg.mjs <message file> | --range <base>..<head> [--title <title>]');
  }
  for (const p of problems) console.error(p);
  if (problems.length) {
    console.error('Rules: the git-workflow skill (.claude/skills/git-workflow/SKILL.md)');
    process.exit(1);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
