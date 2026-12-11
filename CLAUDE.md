# effortless（GigiTiti-Kai のフォーク）

HeyCubit/effortless のフォーク。Claude Code の plugin で、プロンプトごとに reasoning effort を選ぶ。このフォークで足したのは、判定役（Jev・Haiku）による effort の自動切替、区切りでの当て直し、段階の表、Codex などの窓口クライアント。

## まず覚えること

1. 変更は feature branch から GigiTiti-Kai/effortless の main への PR で入れる。この checkout には上流 HeyCubit の `upstream` remote もあるので、push は `origin` に、PR は `gh pr create --repo GigiTiti-Kai/effortless --base main` で作る
2. `HANDOFF.md`、`tools/release.sh`・`tools/publish.sh`・`tools/site.sh`、`textless/` は上流 HeyCubit のもの。HeyCubit 名義の commit、main への直接の push、stable の公開は上流の手順なので、このフォークでは行わない
3. 試験は `bash tools/test.sh`。`claude plugin test .` を直接回すと、別の plugin の `textless/` の試験も effortless に対して実行される
4. 公開 repo なので、チャットの ID、ほかのプロジェクトの名前、実際の会話の文は commit・docs・bench・PR に書かない。例は作り例にする

## コードの場所

- `hooks/register.tsx`: Claude Code の hook の本体。約 370KB あるので、grep で場所を探してから offset を付けて読む
- `hooks/judge-core.ts`: 判定の共通部分。Claude Code の hook と、`hooks/adapters/`・`tools/` の窓口クライアント（Codex・ACP）が同じものを使う。素の Node でも読み込める形に保つ（窓口クライアントは Node で動く）
  - 判定役への文（`JUDGE_SYSTEM`・`JEV_TASK`・`JEV_NOULS`）を変えると、判定する全部のメッセージの答えが変わりうる。変える前に bench で今の点を取っておく
- 新しい effort がいつ切り替わるか（ターンの最初と区切りの後だけ）は、`docs/fork/install.md` の「区切りと段階（EFR-6）」に書いてある。effort の送り方を変える前に読む
- 設計の理由は `docs/superpowers/specs/`（設計書）、`docs/superpowers/plans/`（実装計画）、`docs/fork/reports/`（調査）にある。コメントの EFR-n はフォークの調査の番号
- 動きを変えたら、`README.md`（英語）と `docs/fork/install.md`（日本語）の両方を直す

## 実機で確かめる

普段使いの plugin をそのプロセスだけ止め、worktree の plugin を読ませる。状態のファイルは一時フォルダに書かせる。

```bash
S=$(mktemp -d); cd "$(mktemp -d)"
XDG_STATE_HOME="$S" CLAUDE_CODE_ENABLE_FUNCTION_HOOKS=1 claude -p --output-format json \
  --plugin-dir <worktree の絶対パス> \
  --settings '{"enabledPlugins":{"effortless@effortless-fork":false}}' "<試すプロンプト>"
```

- 判定ログ: `$S/effortless/claude-code/*.jsonl`
- 実際に送った effort: そのチャットのトランスクリプト（`~/.claude/projects/*/<session_id>.jsonl`）の assistant の行の `effort`
- worktree の plugin の設定を変えるときは、`--settings` の `pluginConfigs` に `effortless@inline` の `options` を書く（例 `{"judge":"jev"}`）

## bench

上と同じ形で `/effortless bench` を送る。Haiku と、plugin が TypeSafe の鍵を見つけたときは Jev も、全部の例に答える。

- 回ごとに数点ぶれる。変える前の commit と変えた後を2回ずつ回して比べる。変える前の commit は `git archive` で一時フォルダに出し、`--plugin-dir` をそのフォルダに向ける。`XDG_STATE_HOME` は回ごとに別の一時フォルダにする
- `bench/judge-cases.json` に足す例は作り例にする
- `bench/judge-cases.json` を書き直すときは今の形（Python なら `json.dumps(d, indent=1, ensure_ascii=False)`）を保つ。形が変わると全行が差分になる

## 普段使いの plugin

普段の Claude Code が読む `effortless@effortless-fork` は、入れた時点の main の commit のまま動く（`~/.claude/plugins/installed_plugins.json` の `gitCommitSha`）。版数が 1.72.0 のままなので、`claude plugin update` では新しい main に替わらない。替えるのはユーザーが頼んだときだけで、手順は `docs/fork/rollback.md` の「入れ直す（別の commit に替える）」にある。

## 困ったとき

| 症状 | 直し方 |
| --- | --- |
| 試験が `on("…") after the test first called $` で落ちる | その `on(...)` を、試験で最初に `$` を呼ぶ前（rig を作る前）に置く |
| 試験が `no implementation for session.start` で落ちる | 試験の頭で `on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)` を登録する |
| merge したのに普段の effortless の動きが変わらない | 上の「普段使いの plugin」を見る |

上の2つの試験の直し方は、`tests/effortless-2.test.ts` の「steps from before /clear never reach the judge」が手本になる。
