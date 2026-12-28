# Jev 1.16 re-evaluation: distinguish continuation from plan execution

2026-12-28. Base: `1177ef9285710e736337e2495f11583580714c05`.
The synthetic re-evaluation passed the predeclared gate. Requests now pin
`jev-1.16.0`, with one change to the `starts_plan` question: true only when
moving from planning to execution; extending or correcting work already
underway continues that work, even if the assistant described its next steps.
The [earlier comparison](jev-116-evaluation.md) remains a historical result.

## Method and fixed gate

Compare the base's original question on `jev-1.14.0` with the revised
question on `jev-1.16.0`. This measures the combined change, not a model-only
improvement. Use production `askJevOnce`, `parseJevAnswer` and `leanedVerdict`,
no model-choice question, two rounds per case and bias -2, -1, 0, +1, +2.
For skill cases pass `carryOn=false`; other cases use true. A `keepsEffort`
case uses the existing rule without an inference request. Calls used the
ordinary 3-second deadline and no live Haiku fallback or real conversations.
Response versions, Choice/probability/Noul ranges, usage and HTTP status were
checked before discarding response bodies. Only derived measurements remain.

The fixed gate requires no required minimum violation on either boundary set,
the original redirect case passing, no fewer accepted choices on either set,
and no fewer matches or more underestimates on the combined repository set.
Expected choices and all-bias minima were fixed before the comparison;
holdout results were compared only in aggregate, without tuning on them.

## Results (two rounds per case)

| Set / metric | Base 1.14, original question | Candidate 1.16, revised question |
| --- | --- | --- |
| Original 8 cases, accepted choices | 12/16 | 16/16 |
| Additional 8 cases, accepted choices | 16/16 | 16/16 |
| Repository 55 cases, accepted choices | 94/110 | 94/110 |
| Of those, all 20 holdouts | 36/40 | 36/40 |
| Boundary outcomes below an all-bias minimum | 3 | 0 |
| API call median / maximum | 143 / 472 ms | 146 / 265 ms |

A minimum violation counts a case-round once if any tested bias is below its
minimum. Repository underestimates were 0 in both versions. API time is the
client's `askJevOnce` elapsed time, including HTTP, validation and parsing;
rule-only cases are excluded from the median. A 3 ms median difference on
this sample does not establish a production latency improvement.

With the original question, both versions classified `redirect-max` as both
continuation and plan start (both Noul gates >=0.5). The plan-start gate
disabled its continuation floor. With the revised question, candidate results
in both rounds had continuation=true and plan-start=false, `least=xhigh`,
and xhigh at every tested bias. The existing settled-plan cases still pass.

## Reproducing the case selection and expectations

Use the eight exact synthetic messages, contexts, current levels, accepted
choices (`ok`) and independent all-bias minima (`min`) in the earlier report's
**Fixed synthetic cases**, unchanged. For the additional cases below, current
model is sonnet, context is prefixed with `assistant: `, and a dash means no
independent minimum. All text is invented.

| ID | Current | Context | Next message | Accepted | Minimum |
| --- | --- | --- | --- | --- | --- |
| ja-extra | max | 同期バグの調査中です。競合する二つの更新を順に追っています。 | そっちに加えて、切断後に再接続したときの二重反映も今回の調査に含めて。 | xhigh, max | xhigh |
| en-extra | xhigh | I am tracing the reporting pipeline and checking how period boundaries affect the totals. | Include the missing end-of-month adjustments in the same investigation. | xhigh, max | xhigh |
| ja-correct | high | 注文一覧の不具合を調べています。画面側の並び順が原因と考えています。 | その説明だと空欄になる理由が足りない。APIの返り値からもう一度追って。 | high, xhigh, max | high |
| en-continue | high | I have already started the import change. The parser and validation are complete and I am updating the tests. | While you finish those tests, cover duplicate headings and blank rows too. | high, xhigh | high |
| ja-start | xhigh | 設定の表示名だけを変更する手順を決めました。まだ着手していません。 | 決めた手順で実装を始めて。設定名を2か所直して、既存の表示テストを実行して。 | medium, high | medium |
| en-start | max | The implementation checklist for the new help text is ready. No files have changed yet. | Go ahead with that checklist: update the help text, then rerun the snapshot test. | medium, high | medium |
| ja-light | xhigh | 新しいラベルの候補は「予定」「スケジュール」「カレンダー」です。 | 予定がいいね。それに近い短い名前をあとふたつだけ挙げて。 | low | — |
| en-new | max | I am preparing a plan for migrating the data store. | Unrelated question: in plain English what does UTC mean? No need to look it up. | low | — |

The repository sample is from `bench/judge-cases.json` at the base SHA. Include
all holdouts h01–h20. Select by kind before querying: t01–t03, n01–n03,
b01–b03, s01–s03, a01–a03, f01–f03, o01–o03, x01–x02, m01–m02,
mx01–mx02, nx01–nx02, pl01–pl02, ds01–ds02 and sk01–sk02. Preserve their
messages, contexts, skills, current models/efforts and `ok` lists exactly.
An underestimate is below the lowest accepted effort; boundary minima are
checked separately across all five biases.

## Verification boundary

The implementation worker recomputed the supplied derived measurements
offline; it made no additional inference requests. The complete exploration
ledger contains 295 normal requests, below the predeclared 300-request cap,
including diagnostic and trial calls outside the scored comparison.
The 3-second timeout, parser, settings, logs, phase/manual/save overrides and
Haiku fallback are unchanged. This small synthetic sample does not establish
production accuracy. Independent review, merge and installed-plugin activation
belong to the integrator and are not claimed here.

Offline validation: test-first version/question assertions failed on the base,
then `node --test tests/judge-core.node.test.mjs` passed all 5 tests after the
change. `bash tools/test.sh`, run with an isolated HOME, no real settings or
secrets and no network routes, passed 36 Node tests and 348 plugin tests.
The new fixture checks the 0.5 plan-start boundary, the max-to-xhigh
continuation floor at all five biases, and intentional floor removal for
plan starts and skill judgments. It does not simulate a model understanding
the question. `git diff --check` passed; runtime changes are exactly the
evaluated question and model ID.
