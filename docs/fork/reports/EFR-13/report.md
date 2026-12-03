# EFR-13 報告: 判定ログの永続化と Max 基準案

effortless に、判定を後から振り返る記録と、max を選ぶ基準を足すための作業の報告。

判定ログは本番の Claude Code 用に実装し、テストと実機の1回の実行で確かめた。PR はボードが開く（自分では merge しない）。max の基準は、一次資料がそろって max を例外として扱っているので、狭い条件で入れる案にした。

1. 判定ログ: branch `work/13-max-deep-research` の commit `4cab939` と、レビュー対応の `b907474`・`d7eec32`・`40fcbeb`・`82139a4`・`d3c501e`・`9a818a5`・`973e816`・`77e60a8`。`bash tools/test.sh` は Node 21件・plugin 268件がすべて通った（作業前は 19件・259件）。`claude -p --plugin-dir` の実機の実行で、相づちと段階の表のスキル（`/brainstorming`）の判定がファイルに1行ずつ入ることを確かめた
2. 調査A（max の使いどころ）: Anthropic は Fable 5.2 の max を「性能の上限を測るときと、時間とトークンを問わない稀な仕事」に、Claude Code では「人の手を離れて解かせたい難問」に当てている。OpenAI・Google も最上位を「最も複雑な仕事」「最も難しい数学・科学・形式検証・長い開発」に限る
3. Max 基準案: 説明文を書き換える案A だけなら、残っている入力 610 件のうち 2〜4 件（0.3〜0.7%）、メイン会話のリクエストで 1.2〜1.6% が max になる。設計文書は同じフォルダの `max-criteria.md`
4. 調査B（判定ログの設計）: 記録にはメッセージの文を入れないままにした。トランスクリプトは7日で消える設定（`cleanupPeriodDays: 7`）なので、判定が正しかったかを確かめられるのはその7日の間だけになる

## 成果物

| もの | 場所 |
| --- | --- |
| 判定ログの実装・テスト・説明 | commit `4cab939`・`b907474`・`d7eec32`・`40fcbeb`・`82139a4`・`d3c501e`・`9a818a5`・`973e816`・`77e60a8`（`hooks/register.tsx`、`tests/effortless.test.ts`、`tests/scorecard.node.test.mjs`、`tools/scorecard.ts`、`docs/fork/install.md` の「判定ログ」、`docs/fork/rollback.md`） |
| Max 基準案（設計文書） | `max-criteria.md`（このフォルダ） |
| 影響の見立てに使ったスクリプト | `maxscan.py`（このフォルダ） |

この報告と Max 基準案は、repo の `docs/fork/reports/EFR-13/` に置いた。ボードの決まりでは報告を repo に入れないが、依頼文が repo の reports 置き場を指定しており、オーナーが「セキュリティの面で問題が無ければ置いてよい」と決めた。repo は公開なので、入れる前に次を確かめた。

- gitleaks（`gitleaks dir`）で秘密の値が無いこと
- メールアドレス、API キーの名前と値、非公開のプロジェクト名が無いこと。見立ての節に出ていた非公開プロジェクトの名前と不具合の中身は、一般的な書き方に直した
- 本人の入力の文そのものを載せていないこと（件数と、仕事の種類の要約だけ）

deep-research スキルは、worktree のプロジェクトの範囲に `npx skills add google-gemini/demolab --skill deep-research -a claude-code -y` で入れた（`.claude/skills/deep-research/SKILL.md` と `skills-lock.json`）。私は commit しなかったが、ボードが前回の締めの commit `11c1009` で branch に入れたので、PR に含まれる。dotfiles のスキルハブには触れていない。入れるときに skills.sh の Snyk の監査が「MEDIUM、1件」と出た。SKILL.md は22行の手順書で、実行するコードは無かった。

## 調査A: max をいつ使うか

一次資料は、どれも max を「測って効果があったとき」か「稀な仕事」に限っている。根拠の原文と、それを Jev の基準に移した観点は `max-criteria.md` の表にまとめた。ここには、その表に入れなかった事実を書く。

effort の水準はモデルごとに違う。Opus 5.5・Sonnet 5.5・Haiku 5.5・Fable 5.2 は low から max までの5段階をすべて持ち、Opus 4.6 と Sonnet 4.6 には xhigh が無い（[Anthropic: Effort](https://platform.claude.com/docs/en/build-with-claude/effort)）。既定の水準は、API では Opus 5.5 と Haiku 5.5 が medium、Sonnet 5.5 と Fable 5.2 が high。Claude Code では4つとも medium（[Claude Code: Model configuration](https://code.claude.com/docs/en/model-config)）。

Claude Code での max の扱いは、ほかの水準と違う。

- `/effort max` や `--effort max` はそのセッションだけで効く。原文: "Unless you set it through the `CLAUDE_CODE_EFFORT_LEVEL` environment variable, Claude Code applies `max` to the current session only."
- settings の `effortLevel` と `modelSettings` には max を書けない。原文: "`max` isn't accepted as a level in either key"
- `ultrathink` と打つと、そのターンだけ深く考える指示が入り、ターミナル・VS Code・デスクトップの Code タブでは xhigh に上がる（v2.1.311 以降、VS Code とデスクトップは v2.1.316 以降）。max には上がらない。"think hard" などは普通の文として扱われる

費用と、考えすぎの注意。Anthropic は max を "Absolute maximum capability with no constraints on token spending" と書き、Fable 5.2 では "Turns are slow and use many more tokens than at `xhigh`"、Claude Code では "prone to overthinking" と書く。Opus 5.5 は同じ水準で Opus 5 より多く考え、"especially at `xhigh` and `max`" とある。Sonnet 5.5 と Fable 5.2 は、xhigh と max で自分の仕事を見直す回を自分から始めることがあり、そのぶん時間とトークンが増える。

研究の側では、考える量を増やすと悪くなる仕事がある。Anthropic の [Inverse Scaling in Test-Time Compute](https://arxiv.org/abs/2507.14417)（2025）は、"extending the reasoning length of Large Reasoning Models (LRMs) deteriorates performance" となる課題を作り、関係の無い情報に気を取られる（Claude）、もっともらしいが無関係な相関に引きずられる、などの失敗を報告した。対象は Sonnet 4 など前の世代のモデルで、今のモデルにそのまま当てはまるかは書かれていない。[Do NOT Think That Much for 2+3=?](https://arxiv.org/abs/2412.21187)（2024）は、簡単な問題に計算を使いすぎる問題を "excessive computational resources are allocated for simple problems with minimal benefit" と書く。問い1件ごとに計算の量を前もって決める研究（[arXiv 2604.14853](https://arxiv.org/abs/2604.14853)）は、安く取れる入力の特徴から決める小さな分類器で、全部に同じ量を使う場合より精度を上げた（MATH で最大12.8%）。

OpenAI と Google の書き方。OpenAI は xhigh を "Only use when your evals show a clear benefit that justifies the extra latency and cost." とし、max は "If you are currently using `xhigh`, evaluate if `max` results in stronger performance" と、xhigh を使っている人が試すものとして書く（[OpenAI: Reasoning](https://developers.openai.com/api/docs/guides/reasoning)）。Google は Gemini の XHIGH を3つのモデルだけに用意し、用途を数学・科学・形式検証・長い開発に絞る。

### 未解決

- max の品質と費用の公式の数字が無い。Anthropic の effort ごとの表は xhigh までで、max の行が無い
- 「前の試みが失敗したら上げる」を勧める一次資料は見つからなかった。ブログの Terminal-Bench 3.0 の分析は、effort で減るのはエッジケースの見落としだけと書く。案B を実験扱いにしたのはこのため
- Codex の設定の説明に "ultra" という水準が出てくるが、検索結果の抜粋でしか見ておらず、中身は分からない
- 既定の水準は、API と Claude Code で書いてある値が違う（上の段落）。画面ごとに既定が違うと読めば矛盾ではないが、Anthropic の説明でそう明記されてはいない

## 調査B: 判定ログの設計論点

前提は `hooks/judge-core.ts` の `DecisionEvent` と `scorecard()`。記録はメッセージの文を持たない今の形のまま、チャットの読み込みごと・日ごとの JSONL で90日残す。正しさの確認は、トランスクリプトが残る7日のうちに週1回、標本を取って行うのがよいと考える。

### 記録する項目

`DecisionEvent` は、決めた水準・決めた主体・Jev の答え（選んだ水準、確からしさ、2つの床の確率、水準ごとの確率 `p`）・Haiku の答え・寄せと Min/Max と節約モードを掛けた後の水準・時間・トークン・Jev が答えなかった理由を持つ。scorecard はこれだけで、水準ごとの件数、Auto が決めた割合、Haiku に回った割合、Jev の確率の分布を出せる。Codex の窓口クライアントが書いた実物にも `p` が入っていたので、max の確率の分布もこのまま数えられる。

後で正しさを確かめるには、次の3つが足りない。

- 使っていたモデル。Opus 5.5 と Fable 5.2 では同じ水準でも考える量が違う。今はトランスクリプトと突き合わせないと分からない
- 判定の前に使われていた水準。「作業の続きは今の水準以上」の床で水準が上がったかを確かめるのに要る
- 実際に送った水準。Claude Code の分は `AppliedEvent` を書いておらず、トランスクリプトの `api-request` 行が正本のまま

`DecisionEvent` に `model` と `current` を足すのは judge-core の変更になるので、このタスクではしていない。別タスクの候補として挙げる。Claude Code の分には `turn` も無い（プロンプトを受け取った時点ではターンの ID がまだ無い）。トランスクリプトとは `session` と `at` で突き合わせる。

### 量と保存期間

本人が打った入力は直近7日ほどで 610 件、1日に 90 件弱。1行は 100〜450 バイトほどなので、1日 30KB 前後、90日で 3MB 前後と見積もる。ファイルはチャットの読み込みごと・日ごとなので、90日で数千個の小さなファイルになりうる。保存期間の90日は、2週間ずつの比較を6回できる長さとして決めた（`hooks/register.tsx` の `DECISIONS_KEPT_DAYS`）。

ファイルを読み込みごとに分けたのは、Claude Code の `$.fs` に追記が無いため。毎回ファイル全体を書き直すので、1つのファイルを複数のチャットや、同じチャットを開いた2つのプロセスが書くと、後から書いた側が先の行を消す。1日の全チャットを1ファイルにまとめる案も、4MiB の上限と同時書き込みのために取らなかった。

### 会話の断片を記録に入れるか

入れないことを推奨する。理由は3つある。

- トランスクリプトにすでに全文があり、`session` と `at` で引ける
- 入力には、作業と関係の無い文の貼り付けも含まれる
- OpenTelemetry の生成 AI の規約も、既定では入力と出力を記録しない。原文: "OpenTelemetry instrumentations SHOULD NOT capture them by default, but SHOULD provide an option for users to opt in."（[semantic-conventions-genai](https://github.com/open-telemetry/semantic-conventions-genai/blob/main/docs/gen-ai/gen-ai-spans.md)、検索結果の抜粋で確認）

問題は、トランスクリプトが7日で消えることで、それより古い判定は数えられても中身を確かめられない。取れる手は次の3つ。

| 手 | 良い点 | 悪い点 |
| --- | --- | --- |
| 今のまま、7日以内に週1回標本を取る（推奨） | 新しく文を残さない | 確かめられるのは直近の判定だけ |
| `cleanupPeriodDays` を30日などに延ばす | 1か月分を後から確かめられる | 全チャットの全文が長く残る。ディスクも使う |
| 判定ログに、入力の特徴だけを足す（長さ・言語・添付の有無など。文は入れない） | 文を残さずに傾向を分けられる | 正しかったかの判断には使えない |

### scorecard の回し方

週に1回、次の順で回すことを提案する。

1. `node /home/hadas/.claude/plugins/cache/effortless-fork/effortless/1.72.0/tools/scorecard.ts --since <7日前の日付> --harness claude-code` で件数と分布を見る。`jev` の確率の分布は窓口ごとに分かれないので、`--harness` を付けて Codex などの分を混ぜない
2. 判定ログから20件ほどを選ぶ。xhigh と max は全部、ほかは水準ごとに数件ずつ
3. 選んだ判定のチャットのトランスクリプトを開き、その時刻のメッセージを読んで「ちょうどよい・低すぎ・高すぎ」を付ける
4. 「低すぎ」の割合と、Jev の確率がその水準で当たっていたかを記録する。たとえば Jev が 0.8 の確率で high を選んだ判定が、ほぼ8割で「ちょうどよい」なら、確率の目盛りは合っている

3 で人が付ける代わりにモデルに付けさせる場合は、本人の文を外に送る決まりに当たるので、送り先をオーナーが決める必要がある。

## 実装A: 判定ログ

`decide()` が決めるたびと、判定役を通らずに Auto が水準を決めたとき（段階の表のスキルが始めた段階、段階中に誰も打っていないターン、途中で打ったメッセージが始めたターンの名指し・相づち）に、その `DecisionEvent` を `<XDG_STATE_HOME、無ければ ~/.local/state>/effortless/claude-code/<YYYY-MM-DD>-<チャットID>-<読み込んだ時刻>.jsonl` に1行足す。形式・置き場所・消し方・集計のしかた・記録しないものは、`docs/fork/install.md` の「判定ログ」に書いた。

- プロンプトは書き込みを待たない（`void` で投げ、書き込みは順番に1つずつ）。書けなかった行はメモリに残し、同じファイルへの次の書き込みで一緒に書く
- 1つのファイルを書くのは1回の読み込みだけで、ディスクの行は読み戻さない。書き直しは `.tmp` に書いてから元の名前へ移すので、書いている途中で落ちても前の分が残る
- 読み込みごとに1回、90日より古い `<日付>-<ID>-<13桁の時刻>.jsonl` とその `.tmp` だけを消す。`2026-01-01-backup.jsonl` のように、このログが付けない名前は日付があっても残す。掃除はその読み込みで最初の行を書いた後に始め、書き込みは掃除を待たない
- Haiku のチャットと、Auto をモデルにだけ使っているときは書かない（effort を決めていないため）
- チャット ID は判定ごとに `$.session.id()` に聞く。`/reload-plugins` は session.start 無しでモジュールを読み直すため
- 途中で打ったメッセージが始めたターンで判定役に聞く経路も、`decide()`（決まりのルールは前で済んでいるので切る）を通すようにし、同じ記録が残るようにした。判定役の呼び方と、寄せ・Min/Max・節約モードの掛け方は前と同じ。`git diff main -- hooks/judge-core.ts` は空で、判定ルールは変えていない
- 記録の `session` を、チャット ID の先頭8文字からチャット ID 全体に変えた。トランスクリプトのファイル名と突き合わせるため

確かめたこと。

| 確認 | 結果 |
| --- | --- |
| `bash tools/test.sh`（commit `77e60a8`） | Node 21件・plugin 269件、すべて通過。前に、負荷が高い時（load average 5〜7）に5秒の上限の試験2本が別々の回に1本ずつ落ちたので、`9a818a5` で上限を20秒にした（隣の同じ形の試験と同じ） |
| 新しい試験10本と Node の試験1本: 1行ずつ書く・文を持たない・`.tmp` を残さない／書けなくても送信は止まらず次に持ち越す／再読み込みの後も書く／Haiku のチャットは書かない／Auto がモデルだけなら書かない／途中で打ったメッセージが始めたターンの判定と記録／90日を過ぎた自分の名前のファイルだけ消す（`backup.jsonl` は残す）／消す処理が終わらなくても行は残る／打った `/brainstorming` と次のメッセージの段階を記録／途中で打ったメッセージのターンの名指しと相づちを1回ずつ記録／`--harness` で Codex の確率を混ぜない／集計は `backup.jsonl` などの写し、`.tmp`、`backup/claude-code/` のようなサブフォルダの写しを数えない | 通過 |
| 試験がコードの誤りを見つけるか（コードの一部を外した写しで試験を回した） | 途中で打ったメッセージの経路で判定ログを呼ばない・チャット ID を後から埋めない・Haiku の除外を外す・モデルだけの Auto の除外を外す・消すファイルの名前の確認をゆるめる・段階を記録しない・段階を二重に記録する・途中のターンの名指しや相づちを記録しない・掃除の名前から時刻を外す・掃除を書き込みの前に戻す・集計の名前の確認を外す → それぞれ1〜2本が落ちた。プロンプトの経路で判定ログを呼ばない写しと、`.tmp` から移す処理を外した写しは、全体では試験ファイルが結果を返さずに失敗した（どちらも落ちる試験が多い写しだった。なぜ結果が返らないかは調べていない）。記録の試験6本だけを抜き出した写しでは、どちらも5本が落ちた |
| 実機（`claude -p --plugin-dir <worktree>`、本番の plugin はそのプロセスだけ無効、`XDG_STATE_HOME` は一時フォルダ） | 「thanks」で `2026-12-03-195c7a35-…-1796295348909.jsonl` に `{"v":1,"harness":"claude-code","session":"195c7a35-…","decided":"low","by":"rule","auto":true}` が1行入り、`.tmp` は残らなかった。`tools/scorecard.ts` が1件と数えた（直す前の版でも同じ手順で1行入った）。<br>レビューの指摘の後、プロジェクトの `brainstorming` スキルを置いた一時フォルダで `/brainstorming a tiny idea` を送った。`{"decided":"xhigh","by":"phase","auto":true}` が1行入り、送ったリクエストも xhigh だった。同じフォルダに置いた `2026-01-01-backup.jsonl` と `notes.txt` は残り、`2026-01-01-old-1767225600000.jsonl` は消えた。<br>実機で通したのは相づちと段階の経路と、`XDG_STATE_HOME` を指定した場合だけ。判定役が答えた行と、既定の `~/.local/state` に書く場合は、試験の中でしか確かめていない |
| `claude plugin validate .` | 通過（警告あり）。`effortless.updateCheck` が `types/index.d.ts` に無く、main でも失敗していた。`9a818a5` で足した。警告は、型の検査の既存のエラーと、作者・アイコンが無いこと |
| tsc（engine の型と strict 設定） | エラーは変更前の92件から83件に減った（`updateCheck` を足した分）。新しい種類のエラーは無い |
| レビュー1回目（Opus、high） | P1 が1件: `/reload-plugins` は session.start 無しで読み直すので、チャット ID が空のまま記録が止まっていた。P2 が2件（書いている途中で落ちると前の行が消えうる、同じチャットを開いた2つのプロセスが行を消し合う）と P3 が4件。`b907474` で全部に手を入れた |
| レビュー2回目（Opus、medium、直した範囲だけ） | 止める指摘は無し。1回目の7件は解消。新しい P3 が3件（モデルだけの Auto の試験が無い、`/clear` が説明に無い、ID が `'?'` のとき掃除されないファイルができる）で、`d7eec32` で直した |
| ボードのレビュー1回目 | critical 2件・major 3件。①90日の掃除が `2026-01-01-backup.jsonl` のような他人のファイルも消す → このログが付ける13桁の時刻のある名前だけ消すようにした。②段階の表のスキルで決めた水準が記録されない → 判定役を通らない決め方も記録するようにした。③`maxscan.py` が誰も打っていないターンのリクエストを直前の入力に足していた → ターンを `turn_duration` で閉じ、数え直した。④集計で Codex の確率が混ざる → `--harness` を足した。⑤調査レポートが repo に無い → オーナーの判断で `docs/fork/reports/EFR-13/` に置いた |
| ボードのレビュー2回目 | critical 1件・major 1件。①期限切れのファイルが多いと、掃除を待つ間に短い `claude -p` の実行が終わり、その実行の行が残らない → 行を書いてから掃除するようにした（`973e816`）。実機で、期限切れ120件を置いたフォルダに「thanks」を送ると行が残り、120件も消えた。②集計が `2026-12-02-backup.jsonl` のような写しを二重に数える → このログの名前の形のファイルだけ読むようにした。実機で、行を写した `backup.jsonl` を置いても1件と数えた |
| ボードのレビュー3回目 | major 1件。集計が `backup/claude-code/` に元の名前のまま取った写しを二重に数える → フォルダを下まで読むのをやめ、直下の `<harness>-events.jsonl` と `claude-code/` 直下のログだけ読むようにした（`77e60a8`）。同じ写しを置いても1件と数えることを、試験と `tools/scorecard.ts` の実行で確かめた |

実機の実行で一時的にできたファイル（`~/.claude/plugins/store/effortless_inline-245137e14b9c.json`、そのチャットの `~/.claude/effortless-applied-*.json` と `effortless-render-*.log`、worktree の `data/effortless-release-check/`）は、どの回も中身がその実行の分だけであることを見てから消した。

## 次にすること

1. ボードが開く PR を見て merge するか決める。本番への install はしていない（このタスクのゲート）
2. merge して入れ直したら、2週間後に `tools/scorecard.ts --harness claude-code` の `jev.max` を見て、Max 基準案の検証1に進む

## 方法

deep-research スキルは Skill ツールからは呼んでいない。入れたのが作業の途中で、そのセッションのスキル一覧にまだ無かったため、SKILL.md を読んで手順を自分で回した（後の読み直しで一覧に `deep-research` が出ることは確かめた）。手順どおり、調べる問いを2本に分け、Sonnet（effort medium）の subagent 2体に並行で調べさせた。1本は Anthropic の一次資料、もう1本は OpenAI・Google と研究論文。それぞれ検索と取得は12回まで、原文の引用と出典の URL を付けて返させた。2体はそれぞれ約1分と2分で終わり、道具を13回と15回使った。どちらも、見つけたことに「ページで確かめた・検索の抜粋だけ・言い換え」の印と、調べきれなかった点を付けて返した。テーマB は repo の中で決まることが多いので、subagent を使わずに自分で調べた。

subagent の報告は一次資料として扱わず、`max-criteria.md` と本文で使った引用は、`ax` で元のページを取り直して原文と照合した。照合したページは、Anthropic の Effort、Prompting Claude Fable 5.2、Prompting Claude Opus 5.5、Optimizing for cost and intelligence、Claude Code の Model configuration、Claude blog の Spending your effort、OpenAI の Reasoning、Google Cloud の Thinking、arXiv の3本の要旨。OpenTelemetry の1文だけは、Brave 検索の結果の抜粋で見た（2系統目の検索は使っていない）。

数字は、`tools/effort-trial.py --since 2026-11-15` と `maxscan.py` で、`/home/hadas/.claude/projects` のトランスクリプトから数えた。

## 作業中に気づいたこと（このタスクではしていない）

- `tools/*.ts`（`window-judge.ts`・`codex-window.ts`・今回の `scorecard.ts`）は、repo に Node の型が無いため型の検査ができない
- subagent の仕事の判定は判定ログに残らない（`docs/fork/install.md` に書いた）
