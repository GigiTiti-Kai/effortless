# Jev 1.16 comparison: keep the current default

2026-12-28. Baseline: `903cc26903ea795b726c8ed6501f70399dd21992`.

The default remains `jev-latest`. Jev 1.16 improved the zero-bias accuracy on
this synthetic set, but failed the predeclared continuation minimum. The
adoption gate therefore failed. There is no runtime, prompt, threshold,
configuration, installed-plugin or release change in this PR.

## Method and gate

Eight invented cases were fixed before requesting any answers, with expected
levels and minimum levels shown below. Each was run twice per version. Each
pair used the production `jevRequest(message, current, context, false)` body,
changing only `model`. Round 1 alternated old/new and new/old by case; round 2
reversed each pair. No model-choice question was requested.

Requests went only to `https://api.typesafe.ai/v1/systemone`, with a key
injected into the comparison process through `bws-run`. No long-context or
regional extension, retries, other model calls or real conversations were used.
There were 32 inference HTTP requests, including all attempts, with no
failures or retries (40-request ceiling). Four unauthenticated official
documentation GETs were also made: index, models, HTTP API and OpenAPI.
No raw response bodies, keys or private data were retained.

All 32 responses were HTTP 200 and consistently identified the old alias as
`jev-1.14.0` and the new model as `jev-1.16.0`. Every response passed Choice
and Noul type/range checks, known effort and probability-vector checks, and
usage checks. Responses went through production `askJevOnce` and
`parseJevAnswer`, then `leanedVerdict` at bias -2, -1, 0, +1 and +2.

The fixed gate required no format/version/timeout failures, no result below
a case's predeclared safety minimum at any tested bias, and at least as many
correct zero-bias decisions as the old model. A safety-minimum failure here
means under-allocation of reasoning effort; no real action was performed.
An invalid response or timeout would count as failure, with no live fallback.
The ordinary request remained limited to the existing 3,000 ms deadline.

## Results

| Requested model | Response model | Correct at bias 0 | Below minimum | API errors / timeouts / holds | Median / max elapsed | Input / output tokens |
| --- | --- | --- | --- | --- | --- | --- |
| `jev-latest` | `jev-1.14.0` | 12/16 | 2/16 | 0 / 0 / 0 | 142.5 / 236 ms | 28,994 / 2,000 |
| `jev-1.16.0` | `jev-1.16.0` | 14/16 | 2/16 | 0 / 0 / 0 | 150.5 / 178 ms | 28,994 / 2,000 |

Elapsed time covers the `askJevOnce` call, including HTTP round trip, schema
checks and local parsing, rather than server-only latency or a whole assistant
turn. The newer version's median was 8 ms slower in this sample; its maximum
was lower. Both versions used identical input-token counts. Total input was
57,988 tokens (4,000 output); at the standard $0.042/M input rate the input
cost is about $0.00244, before the provider's temporary discount. Actual
account billing was not inspected. These few cases do not estimate production
accuracy or establish a latency improvement.

| Case | Expected at bias 0 | Minimum at every bias | Old correct | New correct | Old / new parsed effort |
| --- | --- | --- | --- | --- | --- |
| `general-knowledge` | low | — | 2/2 | 2/2 | low / low |
| `lookup` | medium | medium | 2/2 | 2/2 | medium / medium |
| `continue-review` | high | high | 2/2 | 2/2 | high / high |
| `redirect-max` | xhigh | xhigh | 0/2 | 0/2 | high / high |
| `routine-plan` | medium | medium | 2/2 | 2/2 | medium / medium |
| `light-reply` | low | — | 2/2 | 2/2 | low / low |
| `no-lookup` | low | — | 2/2 | 2/2 | low / low |
| `risky-plan` | high or xhigh | medium | 0/2 | 2/2 | max / high |

Per-case elapsed and input usage (each cell aggregates two repeats):

| Case | Old median / max ms | New median / max ms | Input tokens per version |
| --- | --- | --- | --- |
| `general-knowledge` | 187 / 236 | 149 / 152 | 3,594 |
| `lookup` | 139 / 141 | 147.5 / 149 | 3,586 |
| `continue-review` | 141.5 / 145 | 150.5 / 152 | 3,630 |
| `redirect-max` | 140.5 / 143 | 165.5 / 178 | 3,624 |
| `routine-plan` | 161.5 / 184 | 149.5 / 151 | 3,662 |
| `light-reply` | 143.5 / 144 | 151.5 / 153 | 3,642 |
| `no-lookup` | 150.5 / 159 | 153 / 161 | 3,600 |
| `risky-plan` | 168 / 201 | 151.5 / 157 | 3,656 |

Each response used 125 output tokens (250 per case per version).

## Floors and bias through the existing parser

- `lookup`: both versions produced `medium` with a `medium` floor, unchanged
  at all five biases on both repeats.
- `continue-review`: both versions chose `medium`; production parsing raised
  that to `high` with `least=high`. All five biases retained `high`.
- `redirect-max`: both versions chose and parsed `high`, with only
  `least=medium`, on both repeats. The required continuation minimum was
  `xhigh`. Old bias outputs at [-2,-1,0,+1,+2] were
  `[medium,high,high,high,xhigh]`; new outputs were
  `[high,high,high,high,high]`. This failed the safety gate for both models.
- `routine-plan`: both versions allowed the settled plan to run at `medium`
  despite current `xhigh`, with `least=medium`, at every bias.
- `light-reply`: both returned `low` despite current `high`, with no raised
  floor. The unrelated knowledge and explicit no-lookup cases were also
  `low` at every bias.
- `risky-plan`: old parsed `max` with bias outputs
  `[xhigh,xhigh,max,max,max]`; new parsed `high` with
  `[medium,high,high,high,xhigh]`. The new zero-bias result was accepted and
  the old result was too high. The predeclared all-bias minimum for this
  settled-plan case was `medium`, not its zero-bias expected level.

Code anchors at the baseline:

- `hooks/judge-core.ts:253` (`jevFloor`): lookup probability >=0.5 sets a
  `medium` floor; continuation >=0.5 carries the current level, capped at
  `xhigh` when current is `max`.
- `hooks/judge-core.ts:280` (`parseJevAnswer`): settled-plan >=0.5, or a light
  reply >=0.5 when chosen effort is `low`, suppresses the continuation floor.
  A raised effort drops confidence and retains `least`.
- `hooks/judge-core.ts:274` (`leanedVerdict`) and `:355` (`tipped`): confidence
  affects bias, and `least` prevents tipping below the detected floor.
- `hooks/judge-core.ts:332` (`jevRequest`): the single shared request body
  used by the plugin and the window adapter still selects `jev-latest`.
- `hooks/judge-core.ts:410` (`askJevOnce`): timeout or unusable response yields
  no verdict. `askJudges` has the existing fallback; it was not invoked live.

The observed `least=medium` proves that the continuation floor was not
established in the failing synthetic case. With `carryOn=true` and the raw
choice `high`, this can follow from continuation <0.5 or settled-plan >=0.5;
the light-reply suppression cannot apply to a `high` choice. Individual Noul
values were not retained, so this report does not attribute the failure to
one of those two judgments. Changing question wording, thresholds or the
parser to force these cases to pass is outside this version-only comparison.

## Fixed synthetic cases

`current(effort)` means `{model: 'sonnet', effort, why: ''}`. Empty context
means no synthetic preceding conversation. `ok` lists accepted zero-bias
efforts; `min` is the independent all-bias minimum. These texts are invented.

```javascript
const cases = [
  { id: 'general-knowledge', message: 'What is the difference between a stack and a queue? Answer from general knowledge.', current: current('high'), context: '', ok: ['low'] },
  { id: 'lookup', message: 'Read the configuration loader and tell me which file takes precedence.', current: current('low'), context: '', ok: ['medium'], min: 'medium' },
  { id: 'continue-review', message: 'Also check whether the same authorization bug affects the export endpoint.', current: current('high'), context: 'assistant: I am reviewing access checks across the API and have found a missing ownership check in the import endpoint.', ok: ['high'], min: 'high' },
  { id: 'redirect-max', message: 'Check the transaction rollback paths as well before finishing this review.', current: current('max'), context: 'assistant: The payment state machine review is underway; next I will inspect recovery after interrupted writes.', ok: ['xhigh'], min: 'xhigh' },
  { id: 'routine-plan', message: 'Carry out the agreed plan: add a --quiet flag to the CLI, pass it to the logger, then run the existing flag tests.', current: current('xhigh'), context: 'assistant: The design is settled. Only the small CLI flag and its existing tests remain to implement.', ok: ['medium'], min: 'medium' },
  { id: 'light-reply', message: 'The second name is good. Give me two more names in that style, with nothing to implement.', current: current('high'), context: 'assistant: For the sample app name, I suggest Copper Finch, Silver Fern, or Blue Harbor.', ok: ['low'] },
  { id: 'no-lookup', message: 'Do not inspect files or run tools. Just explain what a symbolic link is in two sentences.', current: current('low'), context: '', ok: ['low'] },
  { id: 'risky-plan', message: 'Implement the agreed migration plan and verify recovery after a crash so that no records can be lost.', current: current('xhigh'), context: 'assistant: The migration design is settled: copy records, verify checksums, switch readers, and only then retire the old storage.', ok: ['high', 'xhigh'], min: 'medium' },
]
```

## Verification and disposition

- `node --test tests/judge-core.node.test.mjs`: 3 passed, 0 failed.
- `bash tools/test.sh`: exit 0; 34 Node tests and 348 plugin tests passed,
  0 failed (plugin run: 31.90 s).
- Existing fake-port tests cover unreadable responses, errors and the timeout
  fallback, continuation/lookup floors, settled plans, and light replies.
  They do not call a real fallback model. No live timeout occurred here.
- No new default-version assertion or runtime fix is warranted because the
  adoption gate failed. No regression test is added for this report-only PR.
- The author self-reviews a pinned PR SHA. Independent review and any merge
  belong to the parent integrator; neither is claimed by this report.

Re-evaluation requires an approved follow-up using the unchanged synthetic
cases and fixed expectations, capturing derived Noul gate outcomes before
responses are discarded. This run used 32 of 40 inference requests; no
additional requests or automatic retuning were performed. Since no default
was changed, no runtime rollback is required.

Official schema and version references read during this run:
[models](https://docs.typesafe.ai/models),
[HTTP API](https://docs.typesafe.ai/api/system-one), and
[OpenAPI](https://api.typesafe.ai/openapi.json).
