# Max 基準案: Jev が max を選ぶ条件（EFR-13）

effortless の自動判定が max を選ぶ条件を決めるための設計案。判定ルールの実装は変えていない（このタスクのゲート）。根拠の一次資料は同じフォルダの `report.md` の「調査A」にある。

## 結論

max は、人の手を離れて解かせる難しい仕事で、エッジケースの見落としが高くつくものと、本人がいちばん深い水準を頼んだときに限るのがよい。入れる前に、このPRの判定ログで今の Jev が max にどれだけ確率を付けているかを2週間測る。

1. 一次資料はどれも max を例外として扱う。Anthropic は Fable 5.2 について「性能の上限を測るときと、時間とトークンを問わない稀な仕事に取っておく」と書き、Claude Code の説明は「人の手を離れて解かせたい難問（脆弱性探しなど）」としたうえで、考えすぎ（overthinking）の傾向があると注意している
2. 自動切替を始めた 2026-11-15 以降、残っているトランスクリプトで max が0回なのは、今の説明文（研究レベルの仕事か、本人の明示）と床のルール（max まで上げる床が無い）からすると自然な結果で、壊れているわけではない
3. 案A だけなら、残っているトランスクリプトの入力 610 件のうち 2〜4 件（0.3〜0.7%）が max になり、そのターンのリクエストはメイン会話の 10,703 件中 1.2〜1.6%。失敗の後に上げる案B も入れると 11〜13 件（2%前後）、リクエストで 2.2〜2.5% になる
4. 変えるのは Jev の max の説明文と例、Haiku の判定文の1行、床が max を引き継がないこと、Fable 5.2 での扱い。前回の失敗の後に max へ上げる床は、根拠が弱いので測ってから決める

## 一次資料が max について言っていること

| 出典 | 原文 | 対象 |
| --- | --- | --- |
| [Anthropic: Effort](https://platform.claude.com/docs/en/build-with-claude/effort) | "Reserve `max` for measuring the model’s ceiling and for the rare task where time and tokens don’t matter. At `max` the model optimizes for capability without regard to token cost. It runs slower and costs more than at `xhigh`, often for only a small gain." | Fable 5.2 |
| [Anthropic: Prompting Claude Fable 5.2](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-fable-5-2) | "It is most reasonable to use `max` for open-ended problems such as scientific discovery and mathematics." | Fable 5.2 |
| [Anthropic: Prompting Claude Opus 5.5](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/prompting-claude-opus-5-5) | "Reserve `xhigh` and `max` for work where you’ve measured a quality gain." | Opus 5.5 |
| [Anthropic: Effort](https://platform.claude.com/docs/en/build-with-claude/effort) | "Use `xhigh` or `max` only where your evals show a quality gain." | Sonnet 5.5 |
| [Claude Code: Model configuration](https://code.claude.com/docs/en/model-config) | "`max` \| Hard problems you want Claude to work through without you, such as finding security vulnerabilities. `max` may show diminishing returns and is prone to overthinking, so test before adopting it broadly" | Claude Code（全モデル） |
| [Claude blog: Spending your effort](https://claude.dev/blog/spending-your-effort/) | "Max: When I want Claude to operate fully autonomously to solve difficult problems, e.g. end to end building and verification of an app, finding security vulnerabilities in critical software." | Opus 5.5・Fable 5.1 |
| 同上 | "increasing effort tends to reduce failures due to missing edgecases (purple blocks), but does not fix when the model has the wrong approach (blue blocks)." | Terminal-Bench 3.0 |
| [OpenAI: Reasoning](https://developers.openai.com/api/docs/guides/reasoning) | "`max` \| Maximum reasoning for your most complex tasks. If you are currently using `xhigh`, evaluate if `max` results in stronger performance" | OpenAI の推論モデル |
| [Google Cloud: Thinking](https://docs.cloud.google.com/gemini-enterprise-agent-platform/models/thinking) | "XHIGH: Allocates the maximum thinking capacity for the hardest math, science, formal verification, and long-horizon software engineering tasks." | Gemini 4 の3モデル |

数字のある公式資料は Opus 5.5 の SWE-bench Pro の一部の表だけで、medium 92.8%（1タスク $0.21）、high 95.3%（$0.29）、xhigh 96.7%（$0.74、1回だけの実行）。max の行は無い（[Anthropic: Optimizing for cost and intelligence](https://platform.claude.com/docs/en/about-claude/models/optimizing-for-cost-and-intelligence)）。

## Jev の判定基準に移すときの観点

上の資料を、Jev が1通のメッセージから読み取れることに直すと、次の3つになる。

- 仕事の性質。人が途中の結果を見ずに任せる仕事か、1回で最善の答えが要る仕事かを見る。人が結果を見て次を指示するやり取りは max にしない。Claude Code の説明は low を「結果を毎回見るやり取り」に当てる。ブログは、人が途中にいれば Claude は問題の立て方を人に聞いたかもしれないが、人がいない場合は高い effort の方がうまくいったと書く
- 失敗の損。見落としたエッジケースが高くつく仕事（セキュリティ、データを消す・送ってしまう処理、本番、お金）を見る。ブログによると、effort を上げて減るのはエッジケースの見落としで、やり方の誤りは減らない
- 難しさの見分け方。分野（セキュリティ・証明や数式・科学・低レイヤー・機械学習）と、長い自律実行と、xhigh でエッジケースを見落として失敗した直後かどうかを見る。ブログの Terminal-Bench 3.0 では、low から上位の effort で伸びたのはセキュリティ（64%→87%）、ハードウェア（34%→75%）、機械学習（54%→73%）、科学（41%→61%）で、ソフトウェア一般は 43%→56%（Fable 5.1）。やり方や仕様があいまいなまま失敗した仕事は、max ではなく聞き返しで直す

モデルによって扱いが違う。Fable 5.2 では Anthropic が max を「稀な仕事」と書き、Opus 5.5 と Sonnet 5.5 では「測って効果のあるところ」と書く。

## 今の基準

| どこで | 今の中身 |
| --- | --- |
| Jev の max の説明（`hooks/judge-core.ts` の `JEV_EFFORTS.max`） | what: "The hardest research-level work, or the person explicitly asks for the deepest possible effort." not_for: "Very hard engineering work that a long investigation can finish (xhigh)." 例は合意アルゴリズムの証明の1本だけ |
| Haiku の判定文（`JUDGE_SYSTEM`） | "xhigh or max only for very hard ones." |
| 床（`jevFloor`） | 調べものが要る → medium 以上。作業の続き → 今の水準以上。max まで上げる床は無い |
| 名指し（`namedEffort`） | "max effort" や "effort: max" は判定役を通さず max（Auto の判定には数えない） |
| 段階の表 | いちばん上は design=xhigh |

実測では、自動切替を始めた 2026-11-15 以降、残っているトランスクリプトに max のリクエストは1件も無い。2026-12-03 に `tools/effort-trial.py --since 2026-11-15` で数え直すと、メイン会話のリクエストは high 4,591、medium 3,309、xhigh 2,468、low 63、max 0（計 10,431）。依頼文の数（high 4,515 / medium 3,236 / xhigh 2,271 / low 63）より多いのは、集計した時点が後で、この日のチャットが増えたためと見ている。トランスクリプトは `cleanupPeriodDays` が7なので、残っているのは直近7日ほどの分だけ。

## 案と、今との違い

| 項目 | 今 | 案 |
| --- | --- | --- |
| A. Jev の max の what | 研究レベルの仕事か、本人が最深を頼んだとき | 人の手を離れて解かせる難しい仕事で、エッジケースの見落としが高くつくもの（脆弱性探し、データや送信を扱う処理を端から端まで作って確かめる仕事、証明や数式の正しさ）。または本人がいちばん深い水準を頼んだとき |
| A. Jev の max の not_for | 長い調査で終わる難しい技術の仕事（xhigh） | 人が結果を見て次を指示するやり取り、手順の決まった大きな変更、やり方や仕様があいまいで聞き返すべき仕事、急ぎの仕事（どれも xhigh 以下） |
| A. 例 | 英語1本 | 作った例を英日で3本ほど。本人の過去の入力は使わない（EFR-5 の決まり） |
| B. 失敗の後に上げる床（実験） | なし | 新しい Noul（はい/いいえの確率を返す Jev の質問）で「直前の作業が失敗したと伝えている」を聞き、0.5 以上で今の水準が xhigh なら max。一次資料に根拠が無いので、判定ログで測ってから入れる |
| C. 作業の続きの床 | 今の水準を引き継ぐ（max も引き継ぐ） | 引き継ぐのは xhigh まで。max は毎回の判定で出たときだけ |
| D. Fable 5.2 | 区別なし | Jev の max は xhigh で送る。本人の名指しの max だけ max |
| E. Haiku の判定文 | "xhigh or max only for very hard ones." | A と同じ条件を1文で書く |
| 名指し・ultrathink | "max effort" などで max | 変えない。ultrathink は Claude Code 自身がそのターンを xhigh に上げる（v2.1.311 以降）ので触らない |

C を入れる理由は、max が一度出たチャットで、続きの相づちや短い指示まで max で送り続けるのを防ぐため。今の床のままだと、下の見立ての「確実に直して」のチャットのように、その後のターンも max で送られる。

D の理由は Anthropic の書き方の差で、Fable 5.2 だけ max を「稀な仕事」に限っている。

## 影響の見立て

数えたのは、残っているトランスクリプトで本人が打った入力 610 件（`claude -p` のスクリプトを除く）と、メイン会話のリクエスト 10,703 件（2026-12-03 11:18 UTC 時点）。リクエストの内訳は、本人が打ったターンの 7,715 件と、誰も打っていないターン（タスクの通知など）の 2,988 件。表の割合はこの計 10,703 件に対して出した。

前の版は、誰も打っていないターンのリクエストを直前の入力のターンに足していた（ボードのレビューの指摘）。いまはターンを `turn_duration` の行で閉じ、その後のリクエストは別に数える。

私が読んで分けたのは、最初のリクエストが xhigh だった 99 件、high で30リクエスト以上だった 36 件、60リクエスト以上の長いターン（計 135 件。重なりあり）と、語句で抜き出した入力。残りの 475 件（medium・low で始まった 265 件、high で始まり30リクエスト未満の 207 件、effort の無い 3 件）は、語句で当たったものしか読んでいない。案A は長く任せる仕事が対象なので短いターンに候補は少ないとみたが、読んでいない分だけ件数は下限寄りになる。件数が少ないので、割合は目安として読む。

| 読み方 | 入力 | そのターンのリクエスト |
| --- | --- | --- |
| 案A だけ | 2〜4件（0.3〜0.7%） | 128〜169件（1.2〜1.6%） |
| 案A と案B | 11〜13件（1.8〜2.1%） | 231〜272件（2.2〜2.5%） |
| ボードから任せた仕事を全部 max にする | 14件（2.3%） | 597件（5.6%） |
| 上限の目安: 60リクエスト以上の長いターンが全部 max になった場合 | 11件（1.8%） | 1,369件（12.8%） |

案A に当たると読んだのは、送信処理の不具合を原因から直すボードの仕事と、個人情報を伏せる処理を含む CLI を作る仕事の2件。幅の上側の2件は、「確実に直して」と頼んだ不具合の調査と、本番に残ったデータの片付けで、どちらに数えるかは読み方による。

案B で増える9件のうち8件は、ボードのレビュー役が「Fail · 1 critical」などと返した指摘を直す仕事で、どれも xhigh で始まっていた。残る1件は、xhigh で直しきれずに続いた画面の不具合の報告。案B を入れると max の大半がこの「レビューで落ちた後の直し」になる。このタスク自身のレビューの直し（数えた時点で進行中）も同じ形だが、9件には入れていない。

本人が「最大で」「ultrathink」のように最深を頼んだ入力は0件だった。語句だけで抜き出すと 15 件が当たったが、大半は他のエージェントの採点結果の中継などで、深く考える仕事ではなかった。

作業の続きの床が max を引き継ぐ今の決まりのままだと、案A の候補のチャットでは、その後のターンも max で送られる。たとえば「確実に直して」のチャットは、その入力から後の11ターンで 181 リクエストあった（誰も打っていないターンは数えていない）。案C は、これを止めるための条件にあたる。

ボードの行と長いターンの行には、このタスク自身のターン（調べている間も伸びている）が入っている。

表の割合は下限寄りでもある。段階の外では、誰も打っていないターンは直前のターンの水準のまま送られる（`hooks/register.tsx` のターンの始めの処理）。max が出たターンの後に通知などで始まったターンも max になる。案A の4件は、数え方を直す前後でリクエスト数が同じ（128件・169件）で、後ろに誰も打っていないターンは無かった。案B の画面の不具合の1件には 25 リクエスト続いていたので、それも含めると案A と案B の行は 256〜297件（2.4〜2.8%）になる。

費用の見立て。max の公式の数字は無い。Opus 5.5 の表では xhigh が high の約2.6倍（$0.74 / $0.29）で、Fable 5.2 の資料は max を「xhigh よりずっと多くのトークンを使う」と書く。max を high の3倍とみると、案A だけなら全体のトークンは数%、案B も入れると5%前後増えると推定する。上限の目安の行のように長いターンの多くが max になると、2割を超えて増えうる。案A の not_for と案C は、この行に近づけないための条件にあたる。

## 決める前にできる検証

1. このPRを入れて判定ログを2週間ためる。`node tools/scorecard.ts --since <入れた日> --harness claude-code` の `jev.max` を見て、今の説明文でも Jev が max に 0.2 以上の確率を付けた判定が何件あるかを数える。`jev` の分布は窓口ごとに分かれないので、`--harness claude-code` を付けて Codex の確率を混ぜない。Codex の判定ログには水準ごとの確率 `p` が入っていることを確かめた（3件、max は 0）ので、Claude Code の分でも同じ形で数えられる
2. `bench/judge-cases.json` に、max にすべき作り例と、xhigh で止めるべきよく似た作り例を10本ずつ足し、今の説明文と案の説明文で `/effortless bench` を回す。Jev を呼ぶので TypeSafe の課金が少し出る（EFR-5 では 808 回で約 $0.05）。実行はオーナーの OK の後
3. 案を入れた後は、max の判定の直後に「直ってない」「やり直して」が来た割合を xhigh と比べる。判定ログの `session` と `at` で、7日以内のトランスクリプトと突き合わせる

## 決めてほしいこと

1. 案A・C・D・E を、検証1の結果を見てから次のタスクで実装するか（推奨: する。資料と実測がそろっている）
2. 案B（失敗の後に max へ上げる）を入れるか（推奨: 検証3で xhigh の後の失敗がどれだけあるかを見てから）

## データの限界

- トランスクリプトは7日で消える設定なので、610 件は直近1週間ほどの分しか無い
- 候補の分け方は私の目視で、2件という数は1〜2件の違いで割合が大きく動く
- 本人の入力を Jev や Haiku に送って採点していない（本人の履歴を外に送らない決まりと、課金のゲートのため）。案の説明文で Jev が実際に max を出すかはまだ確かめていない
- max の品質と費用の公式の数字は無い。費用の推定は high の3倍という仮定に依る

## 方法

```bash
python3 tools/effort-trial.py --since 2026-11-15 --until 2026-12-03T23:59:59
python3 -I docs/fork/reports/EFR-13/maxscan.py --self-test
python3 -I docs/fork/reports/EFR-13/maxscan.py
python3 -I docs/fork/reports/EFR-13/maxscan.py --follow '<入力の先頭の語句>' '<別の入力の先頭の語句>'
```

コマンドは repo の根で回す。`maxscan.py`（このフォルダ）は、本人が打った入力（`origin.kind` が human で `promptSource` が typed）ごとに、そのターンのリクエスト数・最初のリクエストの effort・語句の当たりを数える作業用のスクリプトで、文は出力しない。ターンは `turn_duration` の行で閉じ、その後の誰も打っていないターンのリクエストは直前の入力に足さずに別に数える。`--self-test` は、この区切りを合成したトランスクリプトで確かめる（入力1件のターンが1リクエスト、通知で始まった別のターンが59リクエスト）。`--show <区分>` を付けたときだけ入力の先頭を表示し、`--follow` は指定した入力から後のターンのリクエストを数える。トランスクリプトは7日で消えるので、同じ数字はもう再現できない。
