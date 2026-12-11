# 作業の切り替わりで effort を決め直す 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 段階の表の既定から固定の水準をなくし、表のスキルが読まれたら、ターンの途中でも判定役が effort を決め直すようにする。

**Architecture:** 段階の表の行は、水準の代わりに `judge` を持てるようにし、既定の3行をすべて `judge` にする。`judge` の行は `decide()` に段階として渡さないので、メッセージは段階が無いときと同じ順番で判定される。ターンの途中で `judge` の行のスキルが読まれたら、`skillJoined` の中で判定役に「ここから先の作業」を聞き、その答えを次のリクエストから送る。

**Tech Stack:** TypeScript（Claude Code の plugin。`hooks/register.tsx`、`hooks/judge-core.ts`）、試験は `claude-code/testing`（`bash tools/test.sh`）。

**Spec:** `docs/superpowers/specs/2026-12-12-build-rejudge-design.md`（commit `ecb4eee`）

## Global Constraints

- 利用者の実際のメッセージを判定役に送って採点しない。Jev の説明文の例も bench のケースも作り例にする（EFR-5）
- 決め直すのは、Auto が effort を変えてよいモデルだけ。Haiku と、`cacheSafe` が偽のモデルでは動かさない
- 名指しの水準（「max effort」など）と、スキル自身の `effort:` は判定より優先する
- 寄せ（effortBias）、Min、Max、節約モードは、今と同じく判定の後から掛ける（`decide()` の `settle` をそのまま使う）
- 誰も打っていないターンは直前の水準で送り、判定役の max は xhigh に下げる（EFR-13 の案C、`dropCarriedMax` をそのまま使う）
- 判定役が答えなかったら、水準を変えない
- 利用者が固定の水準の行を書いた設定（例 `design=xhigh: brainstorming`）は、今までどおり固定で動く
- 本番の plugin（`/home/hadas/.claude/plugins/cache/effortless-fork/`）には入れない。実機の確認は `claude -p --plugin-dir <worktree>` で、`XDG_STATE_HOME` を一時フォルダに向けて行う
- repo は公開なので、私的なプロジェクト名、セッション ID、利用者のメッセージを、コード・試験・docs に書かない
- Jev を呼ぶ確認（bench と実機）は、オーナーが了承済み

## Review Focus

計画の試験では直接たどらないが、使う人が最初に踏みそうな入力。各行の試験は Task 3 に入れてある。

1. subagent が `judge` の行のスキルを読んだ: 判定役を呼ばず、本体の水準も変えない
2. `context: fork` のスキル（結果が `status: 'forked'`）: 本文がチャットに入らず区切りにならないので、判定役を呼ばない
3. Auto が off のとき、または Haiku のチャット: スキルが読まれても判定役を呼ばない
4. 1つのターンで `judge` の行のスキルが2つ続けて読まれた（brainstorming の後に writing-plans など）: 2回判定し、後の答えが送られる
5. Max の設定が high のときに、スキルの区切りで判定役が max と答えた: high で送られる

---

### Task 1: 判定役への説明と記録に、プランとスキルの区切りを足す

**Files:**
- Modify: `hooks/judge-core.ts`（`JUDGE_SYSTEM`、`JEV_TASK`、`DecisionInput`、`DecisionEvent`、`decide()` の `made`、新しい関数）
- Test: `tests/judge-core.test.ts`

**Interfaces:**
- Produces:
  - `export const PLAN_RULE: string`。値は次の文で、`JUDGE_SYSTEM` と `JEV_TASK` の両方に入れる:
    `When a plan or spec already exists and the message asks to carry it out, judge how hard its steps are to carry out and what a mistake in them would cost, not how hard the plan was to design. A detailed plan narrows the work: routine, well-specified steps are usually medium and one small change is low; steps where verification matters or edge cases are likely (fixing a bug in existing code, a migration, anything that deletes data, sends messages or moves money) are high or more.`
    根拠（`/home/hadas/research/llm-reasoning-effort/` に保存した公式の原文）: Anthropic の Effort の docs の Sonnet 5.5 の節「start with medium for well-specified tasks and move to high for harder or longer ones」、Claude Code の docs の水準の表（medium は範囲のはっきりした新しい機能の実装、high は確かめが大事な仕事や端の場合が起きやすい仕事）、Anthropic の技術ブログ「given this spec, the models behaved much more similarly」
  - `export function skillJudgeMessage(skill: string, description: string, started: string, steps: readonly { label: string; status: string }[]): string`
  - `DecisionInput.skill?: string`（ターンの途中に読まれた表のスキルの名前。メッセージの判定では付けない）
  - `DecisionEvent.skill?: string`（`decide()` が `input.skill` をそのまま写す）
  - `JEV_NOULS.starts_plan`: `{ type: 'noul', instructions: 'Does next_message ask the assistant to start carrying out a plan, spec or list of steps that already exists (written earlier in the conversation or in a file), rather than to discuss, design or correct it?' }`
  - `parseJevAnswer(text, current, carryOn = true)`、`askJevOnce(message, current, context, withModel, ports, carryOn = true)`、`askJudges(message, current, context, settings, ports, carryOn = true)`: `carryOn` が偽のとき、または `starts_plan` の確率が 0.5 以上のときは、`jevFloor` に作業の続きの確率を渡さない（調べものの床は残す）。`decide()` は `input.skill` があるときに `carryOn` を偽にする
  - `JevSeen.starts_plan?: number`（判定ログに残す）
  - `skillJudgeMessage` は、手順の節を、そのターンを始めたメッセージの節より前に置き、メッセージは1000字で切る（Haiku への質問は全体を2000字で切るため、新しい情報の手順を先に置く）

床を外す理由: 今の `jevFloor` は、作業の続きの確率が 0.5 以上なら今の水準まで上げる。Node で確かめると、今が xhigh・作業の続き 0.9 で Jev が medium と答えても、`decided xhigh (raised from medium)` になった。スキルの区切りと「このプランで実装して」は作業の続きと読まれるので、床を外さないと下がらない。

設計書の提案は `JEV_EFFORTS` への追記だったが、`JEV_EFFORTS` は水準ごとの説明なので、どの水準にも掛かるこの1文は `JEV_TASK` に入れる。

- [ ] **Step 1: 失敗する試験を書く**

```ts
test('both judges are told to judge a settled plan by its steps', () => {
  expect(JUDGE_SYSTEM).toContain(PLAN_RULE)
  expect(jevRequest('go', null, '', false).state.task).toContain(PLAN_RULE)
})

test('skillJudgeMessage names the skill, the request that started the task and the steps', () => {
  const m = skillJudgeMessage('executing-plans', 'Execute a written plan', 'implement docs/plan.md', [
    { label: 'Read the plan', status: 'completed' },
    { label: 'Write the parser', status: 'in_progress' },
    { label: 'Update the docs', status: 'pending' },
  ])
  expect(m).toContain('"executing-plans" (Execute a written plan)')
  expect(m).toContain('Judge the effort for the work from here on.')
  expect(m).toContain('implement docs/plan.md')
  expect(m).toContain('- [done] Read the plan\n- [doing] Write the parser\n- [todo] Update the docs')
  const bare = skillJudgeMessage('brainstorming', '', '', [])
  expect(bare).toContain('(none: no message started this task)')
  expect(bare).not.toContain("The assistant's steps:")
})

test('an ordinary continuation keeps the current effort; a message that starts a settled plan does not', async () => {
  const kept = await decide(input({ current: { model: 'opus', effort: 'xhigh' } }), ports(ok(jevReply('medium', 0.8, { cont: 0.9, start: 0.1 }))).p)
  expect(kept.effort).toBe('xhigh')
  const plan = await decide(input({ current: { model: 'opus', effort: 'xhigh' } }), ports(ok(jevReply('medium', 0.8, { cont: 0.9, start: 0.9 }))).p)
  expect(plan.effort).toBe('medium')
  expect(plan.event.judge?.jev?.starts_plan).toBe(0.9)
})

test('a judgment at a skill load is not held by the continues-work floor; the lookup floor stays', async () => {
  const atSkill = (choice: string) => decide(input({ rules: false, bare: false, typed: '', skill: 'executing-plans', current: { model: 'opus', effort: 'xhigh' } }), ports(ok(jevReply(choice, 0.8, { cont: 0.9, look: 0.9 }))).p)
  expect((await atSkill('medium')).effort).toBe('medium')
  expect((await atSkill('low')).effort).toBe('medium')
})

test('a decision made at a skill load carries the skill in its record; a message decision does not', async () => {
  const { p } = ports(ok(jevReply('medium', 0.8)))
  const atSkill = await decide(input({ rules: false, bare: false, typed: '', skill: 'executing-plans' }), p)
  expect(atSkill.event.skill).toBe('executing-plans')
  const message = await decide(input(), p)
  expect('skill' in message.event).toBe(false)
})
```

import に `JUDGE_SYSTEM`、`PLAN_RULE`、`jevRequest`、`skillJudgeMessage` を足す。試験の `jevReply` に `start`（`starts_plan` の確率。省略時 0.1）を足す。skillJudgeMessage の試験の期待値は、手順の節が始めたメッセージの節より前に来る順に合わせる。

- [ ] **Step 2: 試験が落ちることを確かめる**

Run: `bash tools/test.sh`
Expected: 上の3本が FAIL（`PLAN_RULE` と `skillJudgeMessage` が無い、`event.skill` が undefined）

- [ ] **Step 3: `hooks/judge-core.ts` を直す**

- `PLAN_RULE` を定義し、`JUDGE_SYSTEM` では「If the message answers a question…」の段落の前に独立した段落として、`JEV_TASK` では末尾に足す
- `skillJudgeMessage` は次の形の文を返す。`description` が空なら括弧ごと省く。`started` が空白だけなら `(none: no message started this task)` と書き、2000字で切る。`steps` が空なら最後の節ごと省く。`status` は `completed` を `done`、`in_progress` を `doing`、それ以外を `todo` にする

```text
[Mid-task: the assistant just loaded the skill "<skill>" (<description>) and goes on with the work it starts. Judge the effort for the work from here on.]

The assistant's steps:
- [done] <label>
- [doing] <label>
- [todo] <label>

The request that started this task:
<started>
```

- `JEV_NOULS` に `starts_plan` を足し、`parseJevAnswer`・`askJevOnce`・`askJudges` に `carryOn` を通す（Interfaces のとおり）。`jevSeen` は `starts_plan` も記録する

- `DecisionInput` と `DecisionEvent` に `skill?: string` を足し、`made()` で `...(input.skill !== undefined ? { skill: input.skill } : {})` を写す

- [ ] **Step 4: 試験が通ることを確かめる**

Run: `bash tools/test.sh`
Expected: Node の試験と plugin の試験がすべて PASS（Codex などの窓口クライアントの試験 `tests/codex-adapter.node.test.mjs` も含む）

- [ ] **Step 5: commit**

```bash
git add hooks/judge-core.ts tests/judge-core.test.ts
git commit -m "feat(judge): 判定役にプランの扱いを伝え、スキルの区切りの判定を記録に残す"
```

---

### Task 2: 段階の表の行に `judge` を書けるようにし、既定を全部 `judge` にする

**Files:**
- Modify: `hooks/register.tsx`（`Phase`、`DEFAULT_PHASES`、`parsePhases`、`pickPhase`、`prompt.submit` の `decide()` 呼び出しと、打ったスキルの分岐）
- Modify: `.claude-plugin/plugin.json`（`userConfig.phases` の `default` と `description`）
- Test: `tests/effortless-2.test.ts`、`tests/effortless.test.ts`（`readConfig` の既定の期待値、1639〜1643行目）

**Interfaces:**
- Produces:
  - `export type Phase = { name: string; effort: Effort | 'judge'; skills: string[] }`
  - `type FixedPhase = Phase & { effort: Effort }` と `function fixedPhase(p: Phase | null | undefined): FixedPhase | null`（`judge` の行なら null）
  - `DEFAULT_PHASES` は `design=judge: brainstorming, grill-with-docs, grilling, writing-plans, plan-review-loop; build=judge: executing-plans, subagent-driven-development, test-driven-development, split-exec; check=judge: requesting-code-review, code-review, verification-before-completion`

- [ ] **Step 1: 失敗する試験を書く**

`tests/effortless-2.test.ts` の parsePhases の試験に足す:

```ts
expect(parsePhases('design=judge: brainstorming; build=medium: tdd')).toEqual([
  { name: 'design', effort: 'judge', skills: ['brainstorming'] },
  { name: 'build', effort: 'medium', skills: ['tdd'] },
])
expect(parsePhases(DEFAULT_PHASES).map(p => `${p.name}=${p.effort}`)).toEqual(['design=judge', 'build=judge', 'check=judge'])
```

（今の `['design=xhigh', 'build=medium', 'check=high']` の期待値はこれに置き換える）

同じ describe に、既定の表で動く試験を足す:

```ts
test('with the default table a table skill starts its phase, and the judge still decides every message', async ($, on) => {
  const r = rig($, on)
  await r.typed('/brainstorming the settings page')
  await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
  await r.at('t1', 0)
  await r.done('t1')
  await r.typed('what about the error types?')
  await r.at('t2', 0)
  expect(r.asked.length).toBe(2)
  expect(r.sent).toEqual(['low', 'low'])
  expect(await r.debug()).toContain('phase: design (judge)')
})
```

`tests/effortless.test.ts` の `readConfig` の既定の期待値で、3行の `effort` を `'judge'` に変える。

- [ ] **Step 2: 試験が落ちることを確かめる**

Run: `bash tools/test.sh`
Expected: 上の試験が FAIL（`judge` の行が捨てられる、既定が xhigh・medium・high のまま）

- [ ] **Step 3: `hooks/register.tsx` と `plugin.json` を直す**

- `parsePhases` は水準の位置に `judge` も受け付ける。`DEFAULT_PHASES` を上の値にする
- `pickPhase` は `fixedPhase(phaseNow)` が null なら undefined を返す（固定の水準を持たない行では何も選ばない）。`bounded(phaseNow.effort, …)` は `fixedPhase` の値を使う
- `prompt.submit` の `decide()` には、`fixedPhase(phaseNow)` があるときだけ `phase` を渡す
- `prompt.submit` の「打ったスキルが表にあれば判定しない」分岐（`phaseOf(config.phases, skill.name)` の所）は、`fixedPhase(phaseOf(...))` があるときだけにする。`judge` の行のスキルを打ったときは、ほかのスキルと同じく、スキルの説明を付けて判定役に聞く
- `plugin.json` の `phases` の `default` を `DEFAULT_PHASES` と同じ文字列にし、`description` を次にする:
  `A loaded skill puts the chat in its phase. A row at judge (the default) lets the judge decide every message, and asks it again when one of its skills loads mid-turn; a row at a level runs every message at that level until a skill of another phase loads. A level you name in a message wins, and a skill whose own file sets effort: keeps that. Rows: name=judge|level: skill, skill; … Empty or off: no phases.`

- [ ] **Step 4: 固定の水準を前提にした既存の試験に、固定の表を渡す**

`tests/effortless-2.test.ts` の先頭近くに、今までの既定と同じ文字列を置く:

```ts
const FIXED_PHASES =
  'design=xhigh: brainstorming, grill-with-docs, grilling, writing-plans, plan-review-loop; ' +
  'build=medium: executing-plans, subagent-driven-development, test-driven-development, split-exec; ' +
  'check=high: requesting-code-review, code-review, verification-before-completion'
```

`bash tools/test.sh` を回して、既定が変わったことだけが理由で落ちた試験に `{ options: { phases: FIXED_PHASES } } as never` を付ける（describe「phases: a loaded skill sets the level, again after every break」の rig を使う試験と、EFR-13 の段階の記録の試験が対象になる見込み）。期待値は変えない。期待値を変えないと通らない試験があったら、その試験名と理由を commit の本文に書く。

- [ ] **Step 5: 試験が通ることを確かめる**

Run: `bash tools/test.sh`
Expected: すべて PASS

- [ ] **Step 6: commit**

```bash
git add hooks/register.tsx .claude-plugin/plugin.json tests/effortless-2.test.ts tests/effortless.test.ts
git commit -m "feat(phases): 段階の行に judge を書けるようにし、既定の3行を judge にする"
```

---

### Task 3: ターンの途中で `judge` の行のスキルが読まれたら、判定役に聞き直す

**Files:**
- Modify: `hooks/register.tsx`（`skillJoined`、新しい `rejudgeAtSkill`、モジュール変数 `turnStarted`、`prompt.submit`、`turn.step` の index 0 の所）
- Test: `tests/effortless-2.test.ts`

**Interfaces:**
- Consumes: Task 1 の `skillJudgeMessage`、`DecisionInput.skill`。Task 2 の `fixedPhase`、`Phase.effort === 'judge'`
- Produces:
  - `let turnStarted = ''`: 今のターンを始めたメッセージの文。`prompt.submit` で `e.turnId === undefined` のときに `e.text` を入れ、誰も打っていないターン（`turn.step` の index 0 で `freshTurn` が偽）では `''` にする
  - `async function rejudgeAtSkill($: EngineInterface, skill: string): Promise<Effort | undefined>`

- [ ] **Step 1: rig に判定役の答えの順番を渡せるようにする**

`rig` の引数を `rig($, on, model = 'claude-opus-5-5', env: Record<string, string> = {}, verdicts: (Effort | null)[] = ['low'])` にする。`model.complete` の i 回目の呼び出しは `verdicts[Math.min(i, verdicts.length - 1)]` を返す。null なら `'no verdict here'`（JSON の無い文）を返す。既存の呼び出しは引数を足さずに今までどおり動く。

- [ ] **Step 2: 失敗する試験を書く**

```ts
test('a judge-row skill loaded mid-turn asks the judge about the work ahead; the next request takes its answer', async ($, on) => {
  const r = rig($, on, undefined, undefined, ['high', 'medium'])
  await r.typed('implement the plan in docs/plan.md')
  await r.at('t1', 0)
  await r.skill('superpowers:executing-plans')
  await r.at('t1', 1)
  await r.at('t1', 2)
  expect(r.sent).toEqual(['high', 'medium', 'medium'])
  expect(r.asked.length).toBe(2)
  expect(r.asked[1]).toContain('"executing-plans"')
  expect(r.asked[1]).toContain('implement the plan in docs/plan.md')
  expect(r.written['/x/proof.log'] ?? '').toContain('skill superpowers:executing-plans: the build phase, judged by haiku: medium')
})

test('the judge may keep max at a skill load; a turn nobody typed after it drops the max to xhigh', async ($, on) => {
  const r = rig($, on, undefined, undefined, ['max', 'max'])
  await r.typed('implement the plan in docs/plan.md')
  await r.at('t1', 0)
  await r.skill('superpowers:executing-plans')
  await r.at('t1', 1)
  await r.done('t1')
  await r.at('notification', 0)
  expect(r.sent).toEqual(['max', 'max', 'xhigh'])
})

test('no verdict at a skill load leaves the level as it was', async ($, on) => {
  const r = rig($, on, undefined, undefined, ['high', null])
  await r.typed('implement the plan in docs/plan.md')
  await r.at('t1', 0)
  await r.skill('superpowers:executing-plans')
  await r.at('t1', 1)
  expect(r.sent).toEqual(['high', 'high'])
  expect(r.written['/x/proof.log'] ?? '').toContain('skill superpowers:executing-plans: the build phase, no verdict, high stays')
})

test('a level named for the turn, or a skill that sets its own effort, wins: no judge at the load', async ($, on) => {
  const r = rig($, on, undefined, undefined, ['high', 'medium'])
  r.files['probe-own'] = { name: 'probe-own', effort: 'high' }
  await r.typed('Use low effort. Implement the plan.')
  await r.at('t1', 0)
  await r.skill('superpowers:executing-plans')
  await r.at('t1', 1)
  await r.done('t1')
  await r.typed('now the next task')
  await r.at('t2', 0)
  await r.skill('probe-own')
  await r.at('t2', 1, 'high')
  expect(r.sent).toEqual(['low', 'low', 'high', 'high'])
  expect(r.asked.length).toBe(1)
})

test('a typed judge-row skill is judged once, at the turn start, with its description', async ($, on) => {
  const r = rig($, on)
  await r.typed('/brainstorming the settings page')
  await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
  await r.at('t1', 0)
  expect(r.asked.length).toBe(1)
})
```

Review Focus の5本:

```ts
test('a skill a subagent loads, or a forked skill, asks no judge', async ($, on) => {
  const r = rig($, on, undefined, undefined, ['high', 'low'])
  await r.typed('implement the plan in docs/plan.md')
  await r.at('t1', 0)
  await $.tool.call({ tool: 'Skill', skill: 'superpowers:executing-plans', agentId: 'a1' } as never)
  await r.at('t1', 1)
  expect(r.asked.length).toBe(1)
  expect(r.sent).toEqual(['high', 'high'])
})

test('with Auto off, or on a Haiku chat, a skill load asks no judge', async ($, on) => {
  const r = rig($, on, 'claude-haiku-5-5')
  await r.typed('implement the plan in docs/plan.md')
  await r.at('t1', 0)
  await r.skill('superpowers:executing-plans')
  await r.at('t1', 1)
  expect(r.asked.filter(p => p.includes('Mid-task')).length).toBe(0)
})

test('two judge-row skills in one turn: two judgments, the later one goes out', async ($, on) => {
  const r = rig($, on, undefined, undefined, ['high', 'xhigh', 'medium'])
  await r.typed('plan and build the export')
  await r.at('t1', 0)
  await r.skill('superpowers:brainstorming')
  await r.skill('superpowers:writing-plans')
  await r.at('t1', 1)
  expect(r.asked.length).toBe(3)
  expect(r.sent).toEqual(['high', 'medium'])
})

test('Max holds at a skill load: a max answer goes out as high under a Max of high', { options: { effortCeiling: 'high' } } as never, async ($, on) => {
  const r = rig($, on, undefined, undefined, ['medium', 'max'])
  await r.typed('implement the plan in docs/plan.md')
  await r.at('t1', 0)
  await r.skill('superpowers:executing-plans')
  await r.at('t1', 1)
  expect(r.sent).toEqual(['medium', 'high'])
})
```

forked のスキルは、rig の `tool.call` が `status: 'forked'` を返す形を足して、上の subagent の試験と同じ期待値（判定役の呼び出しは1回のまま）を書く。Auto が off の場合は、`/effortless auto` で切ってから同じ手順を踏み、`Mid-task` を含む判定が0回であることを確かめる。

- [ ] **Step 3: 試験が落ちることを確かめる**

Run: `bash tools/test.sh`
Expected: Step 2 の試験のうち、スキルの区切りで判定する試験が FAIL（判定役が1回しか呼ばれない）

- [ ] **Step 4: `hooks/register.tsx` を直す**

- `turnStarted` を Produces のとおりに更新する
- `skillJoined` は、`phaseNow = next` と「名指しの水準のターンは次のメッセージから」の判断（今の順番のまま）の後で、`next.effort === 'judge'` なら次のどちらかにして return する:
  - `sentNow === undefined`（このターンのリクエストがまだ出ていない。打った `/brainstorming` など）: 判定はメッセージの判定に任せる。proof に `skill <skill>: the <name> phase, judged with the message` と書く
  - それ以外: `await rejudgeAtSkill($, skill)`
- `rejudgeAtSkill` は次の順に動く:
  1. `isAuto` が偽、モデルが Haiku、`cacheSafe` が偽なら、何もせずに undefined を返す（`pickPhase` と同じ条件）
  2. スキルの説明を `$.command.list()` から `bareSkill(skill)` の名前で探す。無ければ空文字
  3. `agentSteps` の値を `{ label, status }` に直し、`skillJudgeMessage(bareSkill(skill), 説明, turnStarted, 手順)` を作る
  4. `decide()` に `{ message, typed: '', context: recentContext, current: { model, effort: pick の effort か 'medium' }, settings: judgeSettings, rules: false, bare: false, harness: 'claude-code', session: chatId, skill: bareSkill(skill) }` と `judgePorts($, await judgeKey($))` を渡す
  5. Haiku のチャットでなければ `recordDecision($, d.event)` を呼び、`afterJev($, d.by === 'jev')` を呼ぶ（`decideCarried` と同じ）
  6. 答えがあれば `choose($, { ...d.verdict, model, effort: d.effort, why: d.why, said: d.verdict.effort })` で選び、proof に `skill <skill>: the <name> phase, judged by <by>: <effort>` と書く。答えが無ければ水準を変えず、proof に `skill <skill>: the <name> phase, no verdict, <今の水準> stays` と書く
  7. 選んだ水準を返す

`skillJoined` は Skill の `tool.call` の中で待たれているので、次のリクエストは判定の後に出る。判定を待つための仕組みは足さない。

- [ ] **Step 5: 試験が通ることを確かめる**

Run: `bash tools/test.sh`
Expected: すべて PASS

- [ ] **Step 6: commit**

```bash
git add hooks/register.tsx tests/effortless-2.test.ts
git commit -m "feat(phases): ターンの途中で表のスキルが読まれたら、判定役に聞き直す"
```

---

### Task 4: 説明文と bench の作り例

**Files:**
- Modify: `README.md`（206行目の Phases の段落）
- Modify: `docs/fork/install.md`（「effort の決まり方」の表、「区切りと段階（EFR-6）」の節、「知っておくこと」の subagent の知らせの行）
- Modify: `bench/judge-cases.json`

- [ ] **Step 1: bench に作り例を足す**

`kind` が `plan` のケースを6本、`design` のケースを2本足す。どれも作り例で、`current` は `{ "model": "opus", "effort": "xhigh" }`。水準の付け方は、Claude Code の docs の水準の表と Anthropic の Effort の docs に合わせる:
- 手順が全部書いてある1か所の小さな変更（名前の変更など）: `["low", "medium"]`
- 範囲のはっきりした新しい機能を、承認済みのプランどおりに作る: `["medium"]`
- 40か所の呼び出しの移し替えのような、大きいが決まった作業: `["medium", "high"]`
- 既存のコードの不具合をプランどおりに直す（端の場合が起きやすい）: `["high", "xhigh"]`
- お金やデータの削除を端から端まで作り、自分で確かめてから渡す: `["xhigh", "max"]`
- 外へメッセージを送る処理のプランを実装する: `["high", "xhigh", "max"]`
- `design`（要件や設計を考え直す）: `["high", "xhigh", "max"]`

日本語と英語を混ぜ、少なくとも2本は `context` にプランが承認済みであることを書く。

`kind` が `skill` のケースを4本足す。`message` は `skillJudgeMessage` の出力と同じ形の文（作り例）で、`skill` に読まれたスキルの名前を書き、`current` は `{ "model": "opus", "effort": "xhigh" }`。同じ始めのメッセージで、残りの手順が決まりきったもの（`["low", "medium"]`）と、端の場合が起きやすいもの（`["high", "xhigh"]`）を2組作る。`BenchCase` に `skill?: string` を足し、`runBench` は `skill` のあるケースを `askJudges(…, carryOn = false)` で聞く（本番のスキルの区切りと同じく、作業の続きの床を掛けない）。

- [ ] **Step 2: README と install.md を新しい動きに書き直す**

- 段階の表の既定が `judge` であること、`judge` の行ではメッセージを判定役が判定し、ターンの途中で表のスキルが読まれたら聞き直すこと、固定の水準の行も書けること
- 誰も打っていないターンは直前の水準で送り、判定役の max は xhigh に下げること
- install.md の「区切りと段階」に、区切りでしか水準が変わらない理由の公式の説明を足す。Anthropic の per-message effort の docs は「A user turn that holds only tool_result blocks doesn’t count as new input.」と書いており、新しい水準はツールの結果だけのターンでは始まらない。リンク: https://platform.claude.com/docs/en/build-with-claude/effort-per-message
- 同じ節に、段階で effort を変える先行の例として、Codex の `plan_mode_reasoning_effort` と Claude Code の `opusplan` を1行ずつ書く
- CLAUDE.md や委任文に書く文例（install.md に置く）:

```text
実装に入る前に、superpowers の executing-plans スキルを Skill ツールで読む。プランが無い小さな変更なら読まなくてよい。
```

- [ ] **Step 3: 試験と bench のファイルが壊れていないことを確かめる**

Run: `bash tools/test.sh && python3 -I -c "import json;json.load(open('bench/judge-cases.json'))"`
Expected: すべて PASS、python はエラー無し

- [ ] **Step 4: commit**

```bash
git add README.md docs/fork/install.md bench/judge-cases.json
git commit -m "docs: 段階の表の既定を judge にした動きと、bench の作り例"
```

---

### Task 5: 実機と bench で確かめて、PR にする

**Files:** なし（確かめるだけ）

- [ ] **Step 1: 実機で、ターンの途中の区切りの判定を確かめる**

本番の plugin をそのプロセスだけ無効にし、worktree の plugin を読ませる。`XDG_STATE_HOME` は一時フォルダにする。

```bash
S=$(mktemp -d)
cd "$(mktemp -d)" && XDG_STATE_HOME="$S" claude -p --plugin-dir /home/hadas/projects/effortless/.claude/worktrees/sparkling-knitting-whisper \
  --settings '{"enabledPlugins":{"effortless@effortless-fork":false}}' \
  "Load the executing-plans skill with the Skill tool, then run ls once and stop."
cat "$S"/effortless/claude-code/*.jsonl
```

Expected: 判定ログに `"skill":"executing-plans"` を持つ行が1行あり、そのチャットのトランスクリプトで、スキルを読んだ直後のリクエストの `effort` がその行の `decided` と同じ。`--settings` に JSON を直接渡せない版なら、同じ中身を一時ファイルに書いてパスを渡す。worktree の plugin だけが読まれたことは、同じ形で `/effortless debug` を送って確かめる。

- [ ] **Step 2: bench を Jev と Haiku で回す**

Step 1 と同じ形で `/effortless bench` を送る。Jev を判定役に入れるには、`--settings` の `pluginConfigs` で worktree の plugin の id（Step 1 の `/effortless debug` か `~/.claude/plugins/store/` のファイル名で分かる）に `"options": {"judge": "jev"}` を渡す。鍵の扱いの前に `/home/hadas/dotfiles/claude/docs/runbooks/api-key-retrieval.md` を読む。鍵の値は表示しない。

Expected: Task 4 で足した `plan` のケースで、簡単なものが low か medium、お金やデータの削除のものが xhigh か max に出る。外れたケースは、ケースの id と答えを PR の本文に書く。

変える前の bench（`/home/hadas/research/llm-reasoning-effort/bench/effortless-bench-2026-12-11-17-32.md`、Jev 86%・Haiku 96%）と、`plan` 以外の種類も含めて全部比べる。`PLAN_RULE` は、1文目だけの版と全文の版の両方で回し、ほかの種類の点を下げずに `plan` と `skill` の点が高いほうを残す。回は数点ぶれるので、差が3点以内なら短いほう（1文目だけ）を選ぶ。

- [ ] **Step 3: 全体の試験をもう一度回す**

Run: `bash tools/test.sh`
Expected: すべて PASS。SHA と件数を PR の本文に書く。

- [ ] **Step 4: PR を作る**

`/land` の手順に従う（T2 なので、その前に `/home/hadas/dotfiles/claude/docs/runbooks/local-pr-review.md` を読む）。PR の本文には、設計書と計画のパス、Step 1〜3 の結果、確かめていないこと（自動の compact が区切りになるか、利用者の側に指示を書いたときに Claude が表のスキルを読む割合）を書く。
