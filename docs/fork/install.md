# effortless フォーク版 本番導入手順書（1週間の試用）

GigiTiti-Kai/effortless の main（effort 自動切替 2a と、区切りでの当て直し・段階の表 EFR-6）を、普段使いの Claude Code（`/home/hadas/.claude`）に入れて1週間試すための手順。止め方と元に戻す方法は [rollback.md](rollback.md) にある。

## まず覚えること

1. README の `HeyCubit/effortless` のコマンドは使わない。上流版が入り、このフォークの変更（2a）は入らない
2. 入れる前に `settings.json` などをバックアップする（下の「1. バックアップ」）
3. 試用中に「Update」のカードが出ても押さない。「Later」で閉じる（上流の新版を知らせるカードのため。24時間たつとまた出る）
4. `/effort` で effort を自分で変えると、Auto が切れ、新しいチャットでも切れたままになる。戻すときは `/effortless auto`

初回は「1. バックアップ」から「4. 入ったことを確かめる」までを順に通して読む。5章以降は必要になったときに開く。

## 何が入るか

| 項目 | 内容 |
| --- | --- |
| 入れ元 | フォークの marketplace ファイル `docs/fork/marketplace.json`（main 上）。中身は `https://github.com/GigiTiti-Kai/effortless.git` の `main` を指す |
| 入る commit | インストールした時点の main の先頭。`installed_plugins.json` の `gitCommitSha` に記録される |
| marketplace 名 | `effortless-fork`（上流の `effortless` と名前がぶつからない） |
| plugin ID | `effortless@effortless-fork` |
| スコープ | user（すべてのチャットで動く。work board のエージェントのセッションも含む） |
| 版数 | 1.72.0（上流と同じ番号） |

版数が上流と同じなので、`claude plugin update` ではフォークの main が進んでも更新されない（「already at the latest version」と出て何もしない）。新しい commit に入れ替えるときは、アンインストールしてから入れ直す（rollback.md の「入れ直す」）。

## 0. 入れる前に確かめること

1. Claude Code の版を見る

   ```bash
   claude --version
   ```

   2.1.325 で確かめた。これより新しい版では動きが変わっている場合がある。

2. main に今回の修正が入っているか見る（PR がマージ済みか）

   ```bash
   git ls-remote https://github.com/GigiTiti-Kai/effortless.git refs/heads/main
   ```

   出てきた SHA を控える。4章で、入ったものと同じかを照らし合わせる。

3. 普段の effort を決めておく。相づち（「ok」「はい」「続けて」）は、ふつうは判定役を呼ばずにセッションの effort で送られる（設定の Min と Max の内側に収める。6章）。いまの `settings.json` は `effortLevel` が `high`、`modelSettings` で Opus 5.5 が `medium`、Fable 5.2 が `xhigh` になっている

## 1. バックアップ

インストールで書き換わるのは `settings.json`、`plugins/installed_plugins.json`、`plugins/known_marketplaces.json` の3つ（隔離した環境で、インストール前後のファイル一覧を比べて確かめた）。この3つと、念のため `/home/hadas/.claude.json` を写す。

```bash
B=/home/hadas/.claude/effortless-trial-backup-$(date +%Y%m%d-%H%M%S)
mkdir -p "$B"
cp -p /home/hadas/.claude/settings.json /home/hadas/.claude/plugins/installed_plugins.json /home/hadas/.claude/plugins/known_marketplaces.json /home/hadas/.claude.json "$B"/
ls -la "$B"
echo "$B"
```

最後に出たフォルダのパスを控える。戻すときに使う。

- `/home/hadas/.claude.json` はチャットのたびに書き換わる。戻すときにこれを上書きすると、試用中の他の記録まで巻き戻るので、普段は戻さない（rollback.md 参照）
- `/home/hadas/.claude` は git で管理されているが、`.gitignore` が `*` で始まるため `settings.json` は追跡されていない。git の履歴はバックアップの代わりにならない

## 2. インストール

ターミナルで次の2行を順に打つ。

```bash
claude plugin marketplace add https://raw.githubusercontent.com/GigiTiti-Kai/effortless/main/docs/fork/marketplace.json
```

```bash
claude plugin install effortless@effortless-fork
```

成功すると次のように出る。

```text
✔ Successfully added marketplace: effortless-fork (declared in user settings)
✔ Successfully installed plugin: effortless@effortless-fork (scope: user)
16 userConfig options not yet set — run /plugin configure effortless@effortless-fork in Claude Code, or pass --config KEY=VALUE.
```

最後の行は気にしなくてよい。設定していない項目には plugin.json の既定値が入る。安いモデルへの振り分け（`modelAuto`）も既定で off（テスト `the cheaper model is off by default…` で固定している）。

- PR をマージした直後は、raw.githubusercontent.com の古い写しが数分返ることがある。marketplace の追加でエラーが出たら、5分ほど待ってからもう一度打つ
- `--config` は付けない。既定値のままで試す前提でこの手順書を書いている

## 3. 記録を有効にする（任意）

判定役（Haiku）がどう判断したかの記録は、環境変数 `EFFORTLESS_LOG` を指定したときだけ書かれる。`/home/hadas/.claude/settings.json` の `env` に1行足す。

```json
"EFFORTLESS_LOG": "/home/hadas/.claude/effortless-proof.log"
```

この記録には制限がある。

- 1つのチャットの最新200行だけが残る。書くたびにファイル全体を上書きする作りのため
- 同時に開いている複数のチャットは、同じファイルを上書きし合う
- `/reload-plugins` で mod が読み直されると、それまでの行は消え、次の1行から書き直される

このため、1週間の集計には使わない。集計は5章のとおりトランスクリプトから出す。この記録は、気になる場面の直後に開いて、判定役の判断を確かめる用途に使う。

## 4. 入ったことを確かめる

1. 新しいチャットを開く（すでに開いているチャットでは `/reload-plugins`）
2. プロンプトの上に `effortless setup 1/4` が出る。`Just Haiku (no key)` を選ぶ（Skip でもよい。判定役の既定は Haiku）
3. 入った commit を確かめる

   ```bash
   grep -A8 '"effortless@effortless-fork"' /home/hadas/.claude/plugins/installed_plugins.json | grep gitCommitSha
   ```

   0章で控えた SHA と同じなら合っている。

4. 今回の修正が入っているか確かめる

   ```bash
   grep -c "breakSince = 'toolsearch'" /home/hadas/.claude/plugins/cache/effortless-fork/effortless/1.72.0/hooks/register.tsx
   ```

   `1` が出れば入っている（区切りでの当て直し、EFR-6）。`0` なら前の main が入っているので、rollback.md の「入れ直す」でやり直す。

5. チャットで `/effortless debug` を打つ。出力に `model: always the chat's` があれば、安いモデルへの振り分けは off

`/effortless` が「mod が読み込まれていない」と答えたときだけ、`settings.json` の `env` に `"CLAUDE_CODE_ENABLE_FUNCTION_HOOKS": "1"` を足して Claude Code を起動し直す。2.1.325 では、この設定なしで読み込まれることを確かめた。

## 5. 1週間で記録すること

### 自動で残るもの

| 記録 | 場所 | 形式 |
| --- | --- | --- |
| 送った effort とトークン数（正本） | `/home/hadas/.claude/projects/<プロジェクト>/<チャットID>.jsonl` | `api-request` 行の `params.output_config.effort`、`assistant` 行の `message.usage` |
| subagent の分 | 同じフォルダの `<チャットID>/subagents/*.jsonl` | 同上 |
| 判定役の判断（任意、3章） | `/home/hadas/.claude/effortless-proof.log` | 1行1件。`judged by haiku in 985 ms: …`、`request 0 (…): effort low -> high sent`、`response 1 at high: …` |
| 帯の描画の記録 | `/home/hadas/.claude/effortless-render-<チャットID先頭8文字>.log` | チャットごとに1ファイル。effort の集計には使わない |
| いま送っている effort（ステータスライン用） | `/home/hadas/.claude/effortless-applied-<チャットID>.json` | チャットごとに1ファイル。形は下の「ステータスライン用の state」 |
| 判定ログ（Auto が水準を決めるたびに1行） | `/home/hadas/.local/state/effortless/claude-code/<日付>-<チャットID>-<読み込んだ時刻>.jsonl` | チャットの読み込みごと・日ごとに1ファイル。形は下の「判定ログ」 |

### ステータスライン用の state

本体のメイン会話のリクエストを送るたびに、実際に送った effort と、それを誰が決めたかを1行の JSON で書く。中身が前と同じなら書かない。書けなかったときは黙って捨て、リクエストは止めない（次のリクエストでまた書く）。`settings.json` は書かない。subagent のリクエストは書かない。

```json
{"session_id":"7f3c…","effort":"low","auto":true,"by":"jev","said":"low","at":1794814304}
```

| フィールド | 中身 |
| --- | --- |
| `session_id` | チャットの ID。ステータスラインの入力 JSON の `session_id` と同じ値。ファイル名にも使う |
| `effort` | そのリクエストが実際に出た effort（`low`〜`max`）。effort を持たないモデル（Haiku）では `null` |
| `auto` | Auto が決めた値なら `true`（`by` が `jev`・`haiku`・`rule`・`phase`）。それ以外は `false` |
| `by` | `jev`・`haiku`（判定役）、`rule`（相づち・お礼の決まり、判定役の max を xhigh にした、Min へ上げた）、`phase`（段階の表）、`manual`（アプリの effort やボタンで本人が選んだ）、`named`（メッセージで水準を指定した）、`skill`（スキルの設定欄の effort）、`app`（mod は書き換えず、アプリの effort がそのまま出た。Auto off も含む） |
| `said` | `by` が `jev`・`haiku` のときだけ。判定役自身の答え（寄せ・Min・Max を掛ける前）。開き直したチャットが、判定役が max と答えたのか、Min が上げた max なのかを知るため（Fable 5.2 では前者だけ xhigh で送る）。EFR-14 より前のファイルには無い |
| `at` | 書いた時刻（unix 秒）。値が変わったときだけ進む |

ターンの途中で区切りの無いリクエストは、そのターンの水準を引き継ぐので、`by` も引き継ぐ。ステータスライン側は、`session_id` が一致したときだけこの値を使い、ファイルが無い・読めない・JSON が壊れているときは入力 JSON の `effort.level` に戻す。

### 判定ログ

Auto がメッセージの水準を決めるたびに、その判定を1行の JSON で書き足す（EFR-13）。中身は `hooks/judge-core.ts` の `DecisionEvent` そのもので、水準・確率・かかった時間・トークン数だけを持つ。メッセージ・会話の文・キーは書かない。

置き場所は `$XDG_STATE_HOME/effortless/claude-code/` で、`XDG_STATE_HOME` が無ければ `/home/hadas/.local/state/effortless/claude-code/` になる。ファイルはチャットの読み込みごと・日ごと（UTC）に分かれ、名前は `<YYYY-MM-DD>-<チャットID>-<読み込んだ時刻のミリ秒>.jsonl`。設定の保存・更新・`/reload-plugins` で plugin が読み込み直されると、同じチャットでも次のファイルに移る。1つ上のフォルダには、Codex などの窓口クライアント（`tools/codex-window.ts` ほか）が書く `<harness>-events.jsonl` がある。`tools/codex-window.ts --resume` はこのファイルを読み、再開したスレッドの水準を誰が選んだかを知る（判定役の max なら引き継がずに xhigh にし、名指し・手で選んだ水準なら Min の外に保つため）。答えの無いターンのまま使われている水準と、別のクライアントが選んだ水準は `set` の行で書く（集計の `scorecard` は読まない）。何も効かなかったターン（答えが無く、水準も前のまま）の判定は、Codex が断ったターンと同じくターンの id を付けずに書き、再開では読まない。

```json
{"v":1,"harness":"claude-code","session":"7f3c…","at":1796300000,"decided":"high","by":"jev","auto":true,"judge":{"ms":240,"tokens":530,"jev":{"choice":"high","sure":0.82,"continues_work":0.1,"needs_lookup":0.9,"p":{"low":0,"medium":0.12,"high":0.82,"xhigh":0.06,"max":0}},"leaned":"high","bounded":"high","capped":"high"}}
```

| フィールド | 中身 |
| --- | --- |
| `session` | チャットの ID。トランスクリプトのファイル名（`<チャットID>.jsonl`）と同じ値 |
| `at` | 判定した時刻（unix 秒） |
| `decided` | 決めた水準（`low`〜`max`）。判定役が答えず何も変えなかったときは `null` |
| `by` | `jev`・`haiku`（判定役）、`rule`（相づち・お礼、判定役の max を xhigh にした、Min へ上げた）、`phase`（段階の表）、`named`（メッセージで水準を指定した）、`none`（判定役が答えなかった） |
| `auto` | `named` と `none` 以外は `true` |
| `skill` | ターンの途中で表のスキルが読まれ、判定役に聞き直したときだけ。読まれたスキルの名前 |
| `judge` | 判定役に聞いたときだけ。`jev` は Jev の答え（選んだ水準・確からしさ・4つの問いの確率 `continues_work`・`needs_lookup`・`starts_plan`・`light_reply`・水準ごとの確率 `p`）、`haiku` は Haiku が代わりに答えたときの水準、`leaned`・`bounded`・`capped` は寄せ・Min/Max・節約モードを順に掛けた後の水準（Fable 5.2 へ xhigh で送ったときも、ここは判定役の max のまま。送った水準は state の `effort` に出る）、`ms` と `tokens` は判定にかかった時間とトークン、`fallback` は Jev が答えなかった理由 |

書き方の決まりは次のとおり。

- プロンプトは書き込みを待たない。書けなかった行は捨てず、同じファイルへの次の書き込みで一緒に書く。日付が変わる・`/clear` でチャット ID が変わる・plugin が読み込み直される・プロセスが終わると、まだ書けていない行は消える
- Claude Code の `$.fs` には追記が無いので、毎回ファイル全体を書き直す。1つのファイルを書くのは1回の読み込みだけなので、並んで動くチャットや、同じチャットを開いた2つ目のプロセス（`claude --resume`）と行が消し合わない。ディスクにある行を読み戻すことも無い
- 書き直しは、隣の `.jsonl.tmp` に書いてから元の名前へ一度に移す。書いている途中でプロセスが落ちても、前に書き終えた分は残る
- 読み込みのたびに1回、90日より古い日付のファイルを消す。消すのは、このログが付ける `<YYYY-MM-DD>-<ID>-<13桁の時刻>.jsonl` と、その `.tmp` の形の名前だけ。`2026-01-01-backup.jsonl` のように時刻の無い名前や、ほかのファイルには触らない。掃除は、その読み込みで最初の行を書いた後に始め、書き込みはそれを待たない（短い `claude -p` の実行が掃除の途中で終わっても、その実行の行は残る）

メッセージの判定のほかに、判定役を通らずに水準が決まった次の場合も、同じ形（`judge` の無い行）で書く。

- 固定の水準の行のスキルの読み込みで段階が始まったとき（`/brainstorming` のように打ったときも、Skill ツールで読まれたときも）。`by` は `phase`
- 固定の水準の段階の途中で、誰も打っていないターン（subagent の知らせなど）が始まったとき。`by` は `phase`
- 途中で打ったメッセージが自分のターンを始めたとき。名指しなら `named`、相づち・お礼なら `rule`、段階なら `phase`
- 段階の表にあるスキルと一緒に水準を名指しして打ったとき。`by` は `named`
- 判定役が決めなかったターンの始まりで、今の水準（Auto の水準、無ければアプリの水準）が設定の Min より低く、Min に上げたとき。`by` は `rule`

`judge` の行（既定）のスキルがターンの途中で読まれたときは、判定役に聞き直した行（`judge` と `skill` のある行）を書く。

このため、集計の `decisions` は打った入力の数と一致しない。段階の表のスキルが読まれるたびと、固定の段階中に誰も打っていないターンが始まるたびに1行増える。

記録しないものもある。実際に送った effort は記録しない。正本はトランスクリプトの `api-request` 行のまま。Haiku のチャット（effort が無い）と、Auto をモデルにだけ使っているとき（effort を変えない）も書かない。subagent の仕事の判定も書かない。ターンの途中で打った名指しは、打った時点では書かない。そのメッセージが自分のターンを始めたときは、そのターンの行（`named`）として書く。次に打ったメッセージに持ち越されたときは、そのメッセージの判定の行が1行書かれる。

集計は judge-core の `scorecard` で行う。インストールしたコピーの `tools/scorecard.ts` を Node で回すと、ログが書かれる場所のファイルだけをまとめて数える。読むのは、置き場所のフォルダ直下の `<harness>-events.jsonl`（窓口クライアントの分）と、その `claude-code/` 直下の `<YYYY-MM-DD>-<ID>-<13桁の時刻>.jsonl` だけ。`2026-12-02-backup.jsonl` のような別の名前の写し、`.tmp`、`backup/claude-code/` のようなサブフォルダに取った写しは読まないので、二重には数えない。件数（`counts`）は窓口ごとに分かれるが、Jev の確率の分布（`jev`）は分かれない。Claude Code の分だけを見るときは `--harness claude-code` を付ける。

```bash
node /home/hadas/.claude/plugins/cache/effortless-fork/effortless/1.72.0/tools/scorecard.ts --since 2026-12-01 --harness claude-code
```

出力は JSON で、水準ごと・決めた主体ごとの件数（`counts`）、Auto が決めた割合（`auto`）、Jev が答えず Haiku に回った割合（`fellBack`）、Jev が各水準に付けた確率の分布（`jev`、0.1 刻み）が出る。`--since` を省くと、残っている分を全部数える。

判定が正しかったかを確かめるには、`session` と `at` でトランスクリプトの同じ時刻のメッセージを探す。トランスクリプトは `settings.json` の `cleanupPeriodDays`（いまは7日）を過ぎると Claude Code が消すので、突き合わせられるのはその日数のうちだけになる。判定ログ自体は90日残る。

トランスクリプトは effortless を入れる前の分も残っているので、入れる前の1週間と比べられる。

### 集計のしかた

フォークに集計用のスクリプト `tools/effort-trial.py` がある。インストールしたコピーにも入っている。

```bash
python3 /home/hadas/.claude/plugins/cache/effortless-fork/effortless/1.72.0/tools/effort-trial.py --since 2026-11-16 --until 2026-11-22
```

日付は UTC で、試用した週に合わせて変える。比べるために、入れる前の週でも同じように回す。

日の途中で版を入れ替えたときは、`--since` と `--until` に時刻まで書くと、その時刻で分けられる（UTC、`--until` はその時刻を含む）。末尾の `Z` は付けても付けなくてもよい（バックアップの `cutover-utc.txt` の形のまま渡せる）。

```bash
python3 /home/hadas/.claude/plugins/cache/effortless-fork/effortless/1.72.0/tools/effort-trial.py --since 2026-11-15T02:43 --until 2026-11-15T06:59:59
```

同じ版番号（1.72.0）のまま入れ替えると、開いていたチャットも約2秒で新しい版を読み直す（2026-11-15 の入れ替えで、その後に動いたチャット10個すべての `/home/hadas/.claude/effortless-render-<チャットの先頭8文字>.log` が、入れ替えの2秒後の `session.start` から書き直された。前の時刻から続く log は1つもなかった。隔離した環境でも、開いたままのチャットが1秒後に読み直し、そのあとも判定役 jev が答えた）。時刻で分けた数字に前の版の分はほぼ混ざらない。log が入れ替えより前の時刻から続いているチャットは読み直していないので、`/reload-plugins` で読み直す。

```bash
python3 /home/hadas/.claude/plugins/cache/effortless-fork/effortless/1.72.0/tools/effort-trial.py --since 2026-11-09 --until 2026-11-15
```

出力の例（隔離した環境での試験の分）:

```text
prompts a person typed: 14 between turns, 3 while a turn ran
turns of 2+ requests: 11, of them sent at more than one effort: 7

who       model                effort  requests      output  cache read  cache write    weighted
main      claude-fable-5-2     high          17        4248      875889        44681      164728
main      claude-fable-5-2     low           27        4458     1535993        54810      244474
...
weighted cost in all: 553722, per typed prompt: 27686
```

`weighted` は、入力1トークンを1として、キャッシュ書き込み1.25、キャッシュ読み込み0.1、出力5で重みを付けた値（effortless 自身の計算と同じ重み）。金額ではない。

### 見る指標

| 指標 | どこを見るか | 見方 |
| --- | --- | --- |
| 打った入力あたりの重み付きコスト | `per typed prompt` | 入れる前の週より下がっているか |
| 送った effort の分布 | `main` 行の effort ごとの `requests` | low・medium が増え、xhigh・max が減っているか |
| 途中で effort が変わったターン | `sent at more than one effort` | 段階のスキルで切り替えたターンも数える。下の「区切りの後」と合わせて見る |
| 区切りの後の水準 | `the request after a break` の行。`no break (should stay 0)` は区切りのない所で水準が変わった回数で、0 のはず。0 でなければ、まだ知らない区切りがある | 区切り（Skill・ToolSearch・作業中の入力）の直後の問い合わせが、直前と同じ水準（`kept`）か、変わったか（`changed: モデル 前->後 回数`）。EFR-6 の前は ToolSearch の後に `high->medium` のようにアプリの水準へ戻っていた。後は、段階のスキル（例 `low->xhigh`）と、設定欄に effort を書いたスキルの分だけ変わるはず |
| ターン中の入力 | `while a turn ran` | 途中入力の多さ。上の指標の原因を見分けるのに使う |
| subagent の effort | `subagent` 行 | effortless は既定で subagent を書き換えない。入れる前と同じ分布のはず |

### 手で残すもの

数字に出ないのは、低い effort で答えの質が落ちたかどうか。「low で返ってきた答えが浅くてやり直した」と感じたら、日付・チャット・打った文を1行ずつメモする。置き場所の例: `/home/hadas/.claude/effortless-trial-notes.md`。

## 6. 試用中に起きること

### effort の決まり方

Jev への問い合わせは `jev-1.16.0` に固定している。`jev-latest` の参照先が変わっても、判定役が自動で切り替わらないようにするため。計画の実行開始を聞く質問で、着手済みの作業への追加・修正と区別するようにし、[合成例の再評価](reports/jev-116-reevaluation.md)で事前登録した継続の最低水準を満たした。[以前の比較](reports/jev-116-evaluation.md)と過去の実測値はそのまま残す。

| 入力 | 送られる effort |
| --- | --- |
| 「Use high effort」「max effort」「effort: high」のように水準を名指し | その水準（判定役は呼ばない）。「EffortMax」のように effort と水準の間に空白も `:`・`=` も無い書き方は、状態を言う言葉として名指しに数えない |
| 固定の水準の段階の中（その行のスキルが読まれた後） | その段階の水準（判定役は呼ばない）。相づちも同じ。既定の表は全部 `judge` の行なので、この行は表を書き換えたときだけ |
| 「ok」「はい」「続けて」などの相づち | セッションの effort（判定役は呼ばない）。設定の Min より低ければ Min、Max より高ければ Max。ただし Claude の直前の返答が質問で終わっていたときは、相づちでも判定役が決める |
| 「ありがとう」だけ | low（設定の Min が上ならその Min） |
| それ以外 | 判定役が決めた水準。設定 `judge` が `jev`、または `auto` で TypeSafe の鍵があるときは Jev が答える（0.2秒ほど）。Jev が落ちた・3秒で答えない・読めない答えを返したときだけ Haiku が代わる。`haiku`（既定）なら Haiku が答える（約1秒待つ） |

設定の Min（`effortFloor`）は、判定役が決めた水準のほか、Auto がアプリ自身の水準をそのまま通していた所にも効く（EFR-15）。相づち、判定役が答えなかったメッセージ（チャットの最初のメッセージも）、subagent の知らせなど誰も打っていないターン、会話の途中で Min を上げた後のターン、安いモデルへ振り分けたリクエストの区切り（ToolSearch など）の後、Codex などの窓口クライアントの相づちと答えの無いメッセージ。名指しの水準・本人が選んだ水準・スキル自身の水準は今までどおり Min の外。名指しの水準は、その後の知らせのターン・判定役が答えないメッセージ・開き直したチャット（Codex の `--resume` も）でも Min の外のまま。窓口クライアントの相づちは、名指しの水準をそのまま保つ（何も変えない。判定ログは `decided` が `null` の `rule`）。窓口クライアントで手で選んだ水準（`/effort`・別のクライアント）も、Codex の `--resume` やハーネスが次の水準を断った後に、Min の外のまま戻る（相づちも判定せずに保つ。変更前と同じ値）。Claude Code の相づちは前からアプリ自身の水準に戻るので、その水準に Min が掛かる。Auto が off のとき、Haiku、Auto が休むモデルでは何もしない。節約モード（`/effortless save`）の間は、判定役の水準と同じく、Min へ上げるのは medium まで。Fable 5.2 では、判定役自身が答えた max は Min が max でも xhigh で送る（下の案D）。

判定役が max を選ぶのは、人の手を離れて解かせる難しい仕事で、エッジケースの見落としが高くつくもの（脆弱性探し、データを消す・送る・お金を動かす処理を端から端まで作って確かめる仕事、証明や数式の正しさ）と、いちばん深い水準を頼まれたときだけ（EFR-13 の案A・E）。max については次の2つも決まっている。

- 判定役の max は引き継がない。作業の続きで今の水準を引き継ぐ床は xhigh まで。判定役が決めなかったターン（subagent の完了の知らせ、開き直したチャットの最初のターン、`/compact` などアプリのコマンド、判定役が答えなかったメッセージ）でも、前に判定役が選んだ max は xhigh にする（Auto が off のときは何もしない）。max になるのは、そのメッセージで判定役が選んだときだけ（案C）
- Fable 5.2 へ送るリクエストでは、判定役自身が max と答えた水準を xhigh で送る。設定の Min が max でも同じ。モデルを Fable 5.2 に変えた後、ターンの途中で Fable 5.2 に切り替わったリクエスト、subagent も同じ。安いモデルへ振り分けたリクエストは振り分け先のモデルで決まる。名指しの max（「max effort」）と、判定役の low〜xhigh を設定の Min や寄せ（effortBias）が max に上げたものは max のまま。開き直したチャットの最初のターンは、判定役自身の答えが記録に無いので、Min が max なら max のまま（案D）

### 区切りと段階（EFR-6）

effortless は、選んだ effort をすべてのリクエストに付けて送る。アプリが新しい水準を受け取るのは、ターンの最初と、区切りの直後の最初のリクエストだけ（EFR-4 の実測）。区切りは次の3つ。

- ターンの途中で文を打った（その文が水準を名指ししていれば、次のリクエストからその水準）
- ターンの途中でスキルが読み込まれた。`context: fork` のスキルは本文がチャットに入らないので区切りにならない
- ToolSearch を呼んだ（Sonnet・Opus。Fable 5.2 では区切りにならない）

区切りでは、何もしなければアプリがセッションの effort に戻る。effortless が選んだ水準を当て直すので、戻らない。

区切りでしか水準が変わらないのは、API の決まりでもある。Anthropic の per-message effort の docs（https://platform.claude.com/docs/en/build-with-claude/effort-per-message ）は「A user turn that holds only tool_result blocks doesn’t count as new input.」と書いている。ツールの結果だけを返すリクエストは新しい入力に数えないので、新しい水準はそこでは始まらず、次に新しい入力（打った文やスキルの本文）が入ったところで始まる。

段階で effort を変えるやり方には先行の例がある。

- Codex は `plan_mode_reasoning_effort` で、Plan mode だけ effort を上書きできる
- Claude Code の `opusplan` は、plan mode では Opus、実行では Sonnet に切り替える（effort ではなくモデルを変える）

段階の表（設定 `phases`）は次のとおり。スキルの名前は、プラグイン名（`superpowers:`）を付けても付けなくても当たる。

| 段階 | 水準 | スキル |
| --- | --- | --- |
| design（設計） | judge | brainstorming、grill-with-docs、grilling、writing-plans、plan-review-loop |
| build（実装） | judge | executing-plans、subagent-driven-development、test-driven-development、split-exec |
| check（確認） | judge | requesting-code-review、code-review、verification-before-completion |

水準が `judge` の行（既定）は、決まった水準を持たない。

- メッセージは段階の中でもいつもどおり判定役が判定する。`/brainstorming` のように打ったときも、その文を1回判定する
- ターンの途中で表のスキルが読まれると、判定役に聞き直す。判定役が読むのは、読まれたスキル、Claude の手順の一覧（TodoWrite・タスク）、そのターンを始めたメッセージで、「ここから先の作業」の水準を答える。その答えが、スキルの区切りの直後のリクエストから効く。聞き直しでは「作業の続きなら今の水準以上」の床を掛けない（掛けると今の水準から下がらないため）。調べものが要る仕事の床（medium 以上）は残す
- 判定役は、すでにあるプランの実行を、設計の難しさではなく、手順の難しさと間違えたときの損で判定する。公式の基準に合わせ、決まりきった手順は medium、1か所の小さな変更は low、確かめが大事な仕事や端の場合が起きやすい仕事（既存のコードの不具合、移行、データを消す・送る・お金を動かす処理）は high 以上にする。メッセージがすでにあるプランの実行を頼むものなら（Jev の `starts_plan` の確率が 0.5 以上）、作業の続きの床を掛けない
- ブレストのように、出した案から選ぶ・案をもう少し出してもらうといった軽い返事も（Jev の `light_reply` の確率が 0.5 以上で、Jev 自身が low と答えたとき）、作業の続きの床を掛けない。「B で進めて」のように選んで作業を始める返事は、Jev が low より上と答えるので床が残る。一度上がった水準のまま軽い返事を送らないため。調べものの床（medium 以上）は残す
- 判定役が答えなかったときは、水準を変えない
- 聞き直しは、Auto が off のとき、Haiku のチャット、Auto が休むモデルではしない。subagent が読んだスキルと `context: fork` のスキルでもしない

水準を書いた行（`build=medium: …` のような固定の行）も書ける。

- 表のスキルが読まれると、その場で段階の水準に切り替わる（ターンの途中でも）。段階は、表の別の段階のスキルが読まれるまで、そのチャットの中で続く。表にないスキル（memory-recall など、Claude が自分で読むものが多い）では変わらない。段階を抜けて判定役に戻すには、新しいチャットを開く
- `/brainstorming` のように打ったときも同じ。判定役は呼ばない

どちらの行でも次は同じ。

- 段階の中でも、メッセージで水準を名指しすれば（「Use low effort」）そちらが勝つ。名指ししたターンの途中で表のスキルが読まれたときは、そのターンは名指しの水準のまま、次のメッセージから段階の水準（`judge` の行なら判定役）になる
- Min・Max・save mode は段階の水準と判定役の答えにもかかる
- スキルの設定欄に `effort:` があれば、表より設定欄が勝つ。その水準がそのターンの終わりまで続き、区切りでもその水準を当て直す（後から設定欄のないスキルが読まれたら、選んだ水準に戻す）。段階は変わらない。このとき Auto は切れない
- 新しいチャット（`/clear` を含む）は段階なしで始まる
- 表を変えるときは `/home/hadas/.claude/settings.json` の `pluginConfigs` → `effortless@effortless-fork` → `options` に `"phases": "design=max: brainstorming, writing-plans; build=medium: executing-plans"` のように書く（`名前=水準: スキル, スキル` を `;` で区切る。水準には `judge` も書ける）。`"phases": "off"` で段階を止める。新しいチャットから効く

ターンの途中で表のスキルを読ませるには、CLAUDE.md や委任文に次のように書いておく。

```text
実装に入る前に、superpowers の executing-plans スキルを Skill ツールで読む。プランが無い小さな変更なら読まなくてよい。
```

### 知っておくこと

| 場面 | 起きること |
| --- | --- |
| Update のカードが出た | 上流 HeyCubit の新しい版の知らせ。押しても `claude plugin update` が「already at the latest version」で終わるので中身は変わらない（CLI で確かめた）。カードには「Installed. Open a new chat…」と出る見込み（コードから読んだ動きで、カードは試していない）。「Later」で閉じる。24時間後にまた出るので、そのたびに閉じる |
| `/effort` で自分で変えた | Auto が切れ、以後のチャットでも切れたまま。`/effortless auto` で戻す |
| subagent の effort | 既定（Helpers off）では書き換えない。アプリの値のまま |
| subagent の完了の知らせで始まるターン | 固定の水準の段階の中なら段階の水準、そうでなければ直前に選んだ effort で送られる（`judge` の段階でも。入力が無いので判定役は呼ばない）。ただし判定役が選んだ max は xhigh にする |
| work board のエージェント | user スコープに入れると、エージェントのチャットでも effortless が動き、最初のリクエストの effort を書き換える |

## 7. 既知の問題（導入の妨げになるか）

| 問題 | 妨げになるか | 根拠 |
| --- | --- | --- |
| `claude plugin validate .` が `effortless.updateCheck is not declared` で失敗する | ならない。インストールも読み込みも通る | 上流 `88296b5` からある。隔離した環境で、インストール・チャットの起動・記録の書き込みまで通った |
| `claude plugin test .` で61件が落ちる（290件中） | ならない。落ちるのは描画のテストや textless など、effort の判断と関係しないもの | 変更前（e5c590d）から同じ名前のテストが落ちている。chess の「2秒以内」は時間で通ったり落ちたりする |
| `tsc` で型エラーが出る（hooks 84件、tests 114件） | ならない。動作には関係しない | hooks の84件は変更前と同じ。2.1.325 の型定義との差 |

## 問い合わせ先

| 困りごと | 見るところ |
| --- | --- |
| 止めたい、戻したい | [rollback.md](rollback.md) |
| effort の判断がおかしい | `/effortless debug` の出力と、3章の記録 |
| この手順書の確認結果 | タスク EFR-2 の報告 |

最終更新日: 2026-11-15
