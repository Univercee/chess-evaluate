---
name: git-workflow
description: How to branch, review and commit in this project. Use when starting a task that changes code (to decide whether it needs its own branch), before every commit (a code review of the diff), and when the user asks to commit, push, open a pull request or clean up branches.
---

# Branches and commits

Commit or push only when the user asks. Talk to the user in Russian.

Commit messages, pull request titles, descriptions and comments are written in English, whatever
language the conversation or the UI is in. Name UI elements (buttons, tabs, cards, settings, statuses) in
English as well, translated, never quoted in another language: "the Project tab", "the Publish button".

## 1. Does the task need its own branch?

**A complex task gets its own branch**, made from a fresh master, before the first change:
- a new feature or screen, a new animation or effect, a new platform or API;
- changes across several areas (UI + rules + tests, the site + its deploy);
- anything that needs several commits, E2E tests, a cache or data migration, or touches deploys;
- anything you'd want to review or revert as a whole.

**A small fix needs none**: a typo, a text or translation tweak, a one-line fix, a style value, a doc
line. It goes into the current branch if one is open for related work, otherwise onto master as one
commit (when the user asks to commit). Unsure → ask, or treat it as complex.

Master is protected (two rulesets): nobody may force-push or delete it; other changes come through pull
requests with green CI (`tests / unit`, `tests / e2e`), which admins may bypass. The
user's pushes bypass it, so a small fix pushed to master goes through (GitHub prints a bypass notice);
don't use that for a complex task.

Video posts, covers and texts (`brand/`, `posts/`) are local-only: no branch, nothing to commit.

## 2. Making the branch

```bash
git switch master && git pull --ff-only
git switch -c <type>/<topic>      # feat/crimson-eye, fix/knight-prelude, perf/quake-safari, chore/video-build
```

- `<type>` is the Conventional Commits type of the main change; `<topic>` 2–4 words, kebab-case, English.
- One branch = one topic = one pull request. Never reuse a merged branch for new work: start a new one.
- Uncommitted changes of another task in the working tree: tell the user before switching.

## 3. Code review before every commit

Before each commit, review the change yourself, fix what you find, then commit. Don't skip it for a
small fix: it is short then.

1. **Read the whole diff**: `git status` (new and deleted files too) and `git diff` / `git diff --cached`,
   every hunk, as a reviewer who didn't write it.
2. **Correctness**: logic and edge cases; error messages, labels and texts that still tell the truth
   (no pointer to a tab, button or setting that no longer exists); all three languages (`t()` keys) when
   UI text changed.
3. **Nothing left over**, above all after removing or renaming something:
   - grep the repository (code, tests, e2e, docs, configs) for its names, types, endpoints, texts,
     settings and translation keys;
   - follow the chain: a removed UI may leave a server endpoint, a function, a type or a helper with no
     caller left; remove those too, or say why they stay (another caller, an API for scripts);
   - dead code check, not part of `typecheck`:
     `npx tsc --noEmit --noUnusedLocals -p <tsconfig>` (per tsconfig of the project), and grep the
     callers of exports the change touched.
4. **Only what belongs**: no debug output, temporary files, unrelated edits, secrets (`.env`, tokens),
   a BOM or broken line endings (PowerShell 5.1 `Set-Content -Encoding utf8` adds a BOM).
5. **Project rules**: CLAUDE.md's (brand colors, `t()`, `withLang()`, `BASE_URL`, reduced motion through
   the store, `CACHE_VERSION` when review rules change, performance rules of effects…), and CLAUDE.md,
   the area's skill (`.claude/skills/`), README and other docs updated with the change they describe.
6. **Checks**: `npm run typecheck`, `npm test`, and the E2E tests the change affects.

Then tell the user in a few lines what the review found and fixed, and what was deliberately kept.
For a complex branch, before the push, also run the `code-review` skill on the branch (level `medium` or
`high`; `max`/`ultra` only when the user asks) and fix its confirmed findings.

## 4. Commits: one per subtask

- Split the work into subtasks as you go (the fix, its test, a refactor it needed, docs) and commit each
  when it's done, not everything at the end.
- Each commit is reviewed (section 3) and stands on its own: it builds, `npm run typecheck` and `npm test` pass (run the E2E tests it
  affects), so any commit can be reverted or bisected.
- A refactor without behavior change is its own commit (`refactor:`), before the change that needs it.
- Tests go with the change they test; CLAUDE.md and skill lines go with the change they describe.
- A file with changes of two subtasks: stage the parts separately (a patch with `git apply --cached`, or
  temporarily take the other part out of the file, stage, put it back); `git add -p` is interactive and
  not available.
- Messages: Conventional Commits (release-please builds the changelog from them): `feat:` → minor,
  `fix:`/`perf:` → patch, `feat!:` or a `BREAKING CHANGE:` footer → major. `feat`/`fix`/`perf`
  summaries are written for the site's users; `chore`/`refactor`/`test`/`docs`/`ci`/`build` stay out of
  the changelog. Optional scope: `feat(play): …`. Body: why, if not obvious. End with the attribution
  line from the system reminder. The commit-msg hook refuses another form (`git config core.hooksPath
  .githooks` once per clone), and `commit-messages.yml` checks a pull request's commits and title.
- Never amend or force-push a commit that has been pushed; add a new commit instead.

## 5. Pushing and the pull request

- `git push -u origin <branch>`, then a PR to master with `gh pr create`. The PR title in Conventional
  Commits form too (`feat(fx): Crimson Eye, a new animation for a brilliant knight move`); the body: what
  changed for users, how it was checked.
- Merge with "Create a merge commit" (or "Rebase and merge"); squash is turned off in the repository:
  release-please reads every commit, and a squash would keep only the PR title.
- release-please's own pull request gets no CI run (it is opened by GITHUB_TOKEN): its workflow sets the
  required checks itself while it holds only the version and the changelog, so it merges like any other;
  if they are missing, it changes something else: look at it before merging with the admin bypass.
- Master moved on while the branch is open: before the first push, `git rebase origin/master` is fine;
  after it, merge master into the branch instead (no force-push).

## 6. After the merge

```bash
git switch master && git pull --ff-only
git branch -d <branch>                 # GitHub deletes the remote branch on merge (repo setting)
```

`git branch -d` refuses a branch that isn't merged by ancestry; check with
`git cherry -v origin/master <branch>` (`-` = already in master) before using `-D`. Leave
`release-please--branches--…` alone: it is release-please's.
