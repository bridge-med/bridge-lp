import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gitOps, pushBlock, decideGate } from '../pre-commit-gate.mjs';

const check = (c, b) => decideGate(c, b).check;
const block = (c, b = 'claude/work') => decideGate(c, b).block;

test('検査を走らせる: commit / merge / cherry-pick / push(書き方の揺れを含む)', () => {
  for (const c of [
    'git commit -m "x"',
    'git add -A && git commit -m "x"',
    'cd /repo && git -C /repo commit --amend --no-edit',
    'git -c user.name=x commit -m y',
    'git merge origin/master',
    'git merge --no-ff feature',
    'git merge --continue',
    'git cherry-pick abc123',
    'git push',
    'git push -u origin claude/work',
    'GIT_TRACE=1 git push origin HEAD',
    'echo ok; git push origin claude/work',
    'echo x | xargs git commit -m',
    'bash -c "git commit -m x"',
    'git commit -m "$(cat <<\'EOF\'\n件名\n\n本文\nEOF\n)"',
  ]) assert.equal(check(c), true, c);
});

test('検査を走らせない: 読むだけの操作・別のコマンド・やめる操作(通常の作業を止めない)', () => {
  for (const c of [
    'git status',
    'git diff --stat',
    'git log --oneline --merges',
    'git log --grep merge',
    'git log --grep=push -5',
    'git branch --merged',
    'git merge-base HEAD origin/master',
    'git stash push -m wip',
    'git merge --abort',
    'git cherry-pick --abort',
    'git cherry-pick --quit',
    'git push --dry-run origin claude/work',
    'git push -n',
    'git show HEAD:scripts/pre-commit-gate.mjs',
    'ls scripts && node scripts/check-site.mjs',
    'grep -rn "git push" docs',
    'echo "git merge は使わない"',
    "cat > notes.txt <<'EOF'\ngit push origin master\ngit merge x\nEOF",
    '',
  ]) assert.equal(check(c), false, c);
});

test('push: master / main への直接と、強制を止める', () => {
  for (const c of [
    'git push origin master',
    'git push origin main',
    'git push origin HEAD:master',
    'git push origin claude/work:refs/heads/master',
    'git push -u origin "master"',
    'git push --force origin claude/work',
    'git push -f',
    'git push origin claude/work --force-with-lease',
    'git push origin +claude/work',
    'git push --mirror',
    'git add . && git commit -m x && git push origin master',
  ]) assert.ok(block(c), c);
  assert.ok(block('git push', 'master'), '引数なしで master にいる');
  assert.ok(block('git push origin HEAD', 'main'), 'HEAD が main');
});

test('push: 作業の枝への push は止めない。本文や文面の中の文字では止めない', () => {
  for (const c of [
    'git push',
    'git push -u origin claude/work',
    'git push origin HEAD',
    'git push origin claude/master-plan',
    'git push --follow-tags origin claude/work',
    'git push origin --tags',
    'git commit -m "fix; git push origin master は後で"',
    "git commit -m 'git push --force を禁止する'",
    "cat > .claude/settings.json <<'EOF'\n\"Bash(git push * +*)\"\n\"Bash(git push * master)\"\nEOF",
    'echo "git push origin master"',
  ]) assert.equal(block(c), null, c);
});

test('gitOps: 全体の指定(-C など)を飛ばして、操作の名前を読む', () => {
  assert.deepEqual(gitOps('git -C /x --no-pager push origin a').map((o) => o.sub), ['push']);
  assert.deepEqual(gitOps('git status && /usr/bin/git merge x').map((o) => o.sub), ['status', 'merge']);
  assert.equal(pushBlock(['origin', 'claude/x']), null);
  assert.ok(pushBlock(['origin', 'master']));
});

test('push: シェルに渡す文字列(bash -c / sh -c / eval)の中の push も読む', () => {
  for (const c of ['bash -c "git push origin master"', "sh -c 'git push -f origin claude/x'", 'eval "git push origin HEAD:main"', 'cd x && bash -lc "git push origin master"']) {
    assert.ok(decideGate(c).block, c);
  }
  assert.equal(decideGate('bash -c "git push -u origin claude/x"').block, null);
  assert.equal(decideGate('bash -c "git push -u origin claude/x"').check, true);
  assert.equal(decideGate('echo "bash -c git push origin master"').block, null);
  assert.equal(decideGate("cat > note.md <<'EOF'\nbash -c \"git push origin master\"\nEOF").block, null);
});
