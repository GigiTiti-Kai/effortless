// Codex's adapter (HCM-207): what goes on turn/start, and what the core is asked. Run by tools/test.sh with `node --test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { resumedFrom, threadFrom, took, turnEffort } from '../hooks/adapters/codex.ts'
import { appliedEvent, command, inputFor, judgeable, ranAt, remember, restore, restoredBy, sent, setEvent, turnPlan } from '../hooks/adapters/window.ts'
import { decide, jevRequest } from '../hooks/judge-core.ts'

const list = {
  data: [
    { id: 'gpt-6.2-sol', defaultReasoningEffort: 'low', supportedReasoningEfforts: ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'].map(reasoningEffort => ({ reasoningEffort })) },
    { id: 'gpt-6-luna', supportedReasoningEfforts: ['low', 'medium', 'high'].map(reasoningEffort => ({ reasoningEffort })) },
  ],
}
const opened = threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'medium' }, list, 'medium')
const settings = { judge: 'jev', bias: 0, floor: 'low', ceiling: 'max', saving: false, withModel: true }
const jev = (choice, extra = {}) => ({
  askJev: async () => ({ ok: true, status: 200, text: JSON.stringify({ answers: { effort: { choice, confidence: 0.9 }, ...extra } }) }),
  askHaiku: async () => undefined,
  sleep: () => new Promise(() => undefined),
  now: () => 0,
})

test('the same level sends nothing; a new one is sent once and then carried by Codex', () => {
  assert.deepEqual(turnPlan(opened, { by: 'jev', effort: 'medium' }), { carry: {}, by: 'jev' })
  const high = turnPlan(opened, { by: 'jev', effort: 'high' })
  assert.deepEqual(high, { carry: { effort: 'high' }, by: 'jev' })
  const after = sent(opened, high.carry, high.by)
  assert.deepEqual([after.effort, after.by], ['high', 'jev'])
  assert.deepEqual(turnPlan(after, { by: 'jev', effort: 'high' }).carry, {})
  // Back to the base is sent by name: null resets nothing in Codex.
  assert.deepEqual(turnPlan(after, { by: 'jev', effort: 'medium' }).carry, { effort: 'medium' })
})

test('no verdict, or a level the model does not offer, changes nothing and names nobody', () => {
  assert.deepEqual(turnPlan(opened, { by: 'none', effort: undefined }), { carry: {} })
  const luna = { ...opened, model: 'gpt-6-luna' }
  assert.deepEqual(turnPlan(luna, { by: 'jev', effort: 'max' }), { carry: {} })
})

test('only a checked model on one of the five levels is judged: ultra and unknown models keep their level', () => {
  assert.equal(judgeable(opened), true)
  assert.equal(judgeable({ ...opened, effort: 'ultra' }), false)
  assert.equal(judgeable({ ...opened, effort: null }), false)
  assert.equal(judgeable({ ...opened, model: 'gpt-7-unlisted' }), false)
  // The record keeps ultra as reported.
  const ev = appliedEvent({ ...opened, effort: 'ultra', by: 'manual' }, 'ultra', 5000, '3')
  assert.deepEqual(ev, { v: 1, harness: 'codex', session: 'th', turn: '3', at: 5, applied: 'ultra', by: 'manual' })
})

test('no effort in the config: the thread runs at the model default, is judged, and Auto off puts that default back', () => {
  const fresh = threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: null }, list, null)
  assert.deepEqual([fresh.effort, fresh.base, judgeable(fresh)], ['low', 'low', true])
  assert.deepEqual(restore(sent(fresh, { effort: 'high' }, 'jev')), { effort: 'low' })
  // A model with no default listed is not judged: its level is not known.
  assert.equal(judgeable(threadFrom({ thread: { id: 'th' }, model: 'gpt-6-luna', reasoningEffort: null }, list, null)), false)
})

test('a resumed thread brings back its last question, so a yes to it is judged rather than kept as a go-ahead', async () => {
  const turns = [
    { items: [{ type: 'userMessage', content: [{ type: 'text', text: 'fix the build' }] }, { type: 'agentMessage', text: 'Fixed.' }] },
    { items: [{ type: 'userMessage', content: [{ type: 'text', text: 'refactor the parser' }] }, { type: 'reasoning' }, { type: 'agentMessage', text: 'Done. Shall I also update the docs?' }] },
  ]
  const resumed = threadFrom({ thread: { id: 'th', turns }, model: 'gpt-6.2-sol', reasoningEffort: 'high' }, list, 'medium')
  assert.equal(inputFor(resumed, 'yes', settings, true).context, 'user: refactor the parser\nassistant: Done. Shall I also update the docs?')
  const d = await decide(inputFor(resumed, 'yes', settings, true), jev('medium'))
  assert.deepEqual([d.by, d.effort], ['jev', 'medium'])
  // A new thread has no turns: nothing to bring back.
  assert.deepEqual(opened.messages, [])
})

test("resume starts from the level the thread holds; Auto off puts back the config's level, not that one", () => {
  const resumed = threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'low' }, list, 'medium')
  assert.deepEqual([resumed.effort, resumed.base, resumed.by], ['low', 'medium', 'app'])
  assert.deepEqual(restore(resumed), { effort: 'medium' })
  assert.deepEqual(restore(sent(resumed, { effort: 'medium' }, 'app')), {})
  // No level in the config: the model's default is the base, not the level a resumed thread came back with.
  assert.equal(threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'high' }, list, null).base, 'low')
  // No default listed either: the thread's own.
  assert.equal(threadFrom({ thread: { id: 'th' }, model: 'gpt-6-luna', reasoningEffort: 'high' }, list, null).base, 'high')
  // A base the model does not list is not sent: luna has no xhigh.
  const luna = threadFrom({ thread: { id: 'th' }, model: 'gpt-6-luna', reasoningEffort: 'low' }, list, 'xhigh')
  assert.deepEqual(restore(luna), {})
})

test('a level the client set that did not run is reverted; a pick of the person or the app is not', () => {
  const low = sent(opened, { effort: 'low' }, 'jev')
  assert.equal(appliedEvent(low, 'low', 0).reverted, undefined)
  assert.deepEqual([appliedEvent(low, 'medium', 0).reverted, appliedEvent(low, 'medium', 0).by], [true, 'app'])
  assert.equal(appliedEvent({ ...low, by: 'manual' }, 'medium', 0).reverted, undefined)
})

test('the core is asked about the thread as it runs: no model question, manual after a pick, commands skip the rules', async () => {
  const input = inputFor(remember(remember(opened, 'user', 'fix the build'), 'assistant', 'Done. Shall I also update the docs?'), 'go', settings, true, '2')
  assert.equal(input.settings.withModel, false)
  assert.deepEqual(input.current, { model: 'opus', effort: 'medium' })
  assert.match(input.context, /^user: fix the build\nassistant: Done\. Shall I also/)
  const body = jevRequest(input.message, { ...input.current, why: '', by: 'manual' }, input.context, input.settings.withModel)
  assert.equal(body.questions.model, undefined)
  assert.equal(body.state.current_effort, 'medium')
  assert.equal(inputFor(opened, '/review', settings, true).rules, false)
  assert.equal(inputFor({ ...opened, by: 'manual' }, 'go', settings, true).manual, true)
})

test('a go-ahead keeps the level after a judged pick, and is judged after the person picked by hand', async () => {
  const ctx = (t) => remember(remember(t, 'user', 'refactor the parser'), 'assistant', 'Refactored. Next I will run the tests.')
  const judged = ctx(sent(opened, { effort: 'high' }, 'jev'))
  const kept = await decide(inputFor(judged, 'go', settings, true), jev('low'))
  assert.deepEqual([kept.by, kept.effort], ['rule', 'high'])
  assert.deepEqual(turnPlan(judged, kept).carry, {})
  const manual = ctx(sent(opened, { effort: 'high' }, 'manual'))
  const asked = await decide(inputFor(manual, 'go', settings, true), jev('low'))
  assert.deepEqual([asked.by, asked.effort], ['jev', 'low'])
  assert.deepEqual(turnPlan(manual, asked), { carry: { effort: 'low' }, by: 'jev' })
})

test('a go-ahead after a judged max keeps xhigh, not max (EFR-13 案C); after a named max it keeps max', async () => {
  const ctx = (t) => remember(remember(t, 'user', 'audit the payment code'), 'assistant', 'Found two issues. Next I will fix them.')
  const judged = ctx(sent(opened, { effort: 'max' }, 'jev'))
  const kept = await decide(inputFor(judged, 'go', settings, true), jev('low'))
  assert.deepEqual([kept.by, kept.effort], ['rule', 'xhigh'])
  assert.deepEqual(turnPlan(judged, kept), { carry: { effort: 'xhigh' }, by: 'rule' })
  assert.equal((await decide(inputFor(judged, 'go', { ...settings, floor: 'max' }, true), jev('low'))).effort, 'max')
  const named = ctx(sent(opened, { effort: 'max' }, 'named'))
  const still = await decide(inputFor(named, 'go', settings, true), jev('low'))
  // The person's named level (EFR-15): the go-ahead changes nothing, so it stays named, outside Min and Max.
  assert.deepEqual([still.by, still.effort], ['rule', undefined])
  assert.deepEqual(turnPlan(named, still), { carry: {} })
})

test("no judge answers after a judged max: xhigh goes, by rule (EFR-13 案C); after a named max or with a Min of max nothing is sent", async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  const judged = sent(opened, { effort: 'max' }, 'jev')
  const none = await decide(inputFor(judged, 'now migrate the refunds table', settings, true), down)
  assert.deepEqual([none.by, none.effort], ['none', undefined])
  const plan = turnPlan(judged, none, settings.floor)
  assert.deepEqual(plan, { carry: { effort: 'xhigh' }, by: 'rule' })
  // The next message no judge answers keeps xhigh: nothing more to send.
  assert.deepEqual(turnPlan(sent(judged, plan.carry, plan.by), none, settings.floor), { carry: {} })
  assert.deepEqual(turnPlan(judged, none, 'max'), { carry: {} })
  assert.deepEqual(turnPlan(sent(opened, { effort: 'max' }, 'named'), none, settings.floor), { carry: {} })
})

test("--resume: a max a judge chose here before is the judge's again, so no answer or a go sends xhigh (EFR-13 案C)", async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  const resumed = threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'max' }, list, 'medium')
  const line = (o) => JSON.stringify({ v: 1, harness: 'codex', session: 'th', at: 1, ...o })
  // A decision is recorded with its turn's id once Codex started the turn; one Codex refused, or one that took nothing
  // (took), has none and never applied.
  const log = [line({ decided: 'max', by: 'jev', auto: true, turn: 't1' }), line({ applied: 'max', by: 'jev', turn: 't1' }), line({ decided: 'high', by: 'jev', auto: true }), line({ decided: null, by: 'none', auto: false, turn: 't3' }), 'cut sho'].join('\n')
  const t = resumedFrom(resumed, log)
  assert.equal(t.by, 'jev')
  const none = await decide(inputFor(t, 'now migrate the refunds table', settings, true), down)
  assert.deepEqual(turnPlan(t, none, settings.floor), { carry: { effort: 'xhigh' }, by: 'rule' })
  const go = await decide(inputFor(remember(t, 'assistant', 'Fixed. Next I will run the tests.'), 'go', settings, true), down)
  assert.deepEqual([go.by, turnPlan(t, go, settings.floor).carry], ['rule', { effort: 'xhigh' }])
  // The app's own max, a later level of another source, or another thread's record: the app's, kept. A named one is
  // the person's again (EFR-15), and a named max is kept all the same.
  assert.equal(resumedFrom(resumed, '').by, 'app')
  assert.equal(resumedFrom(resumed, line({ decided: 'max', by: 'named', auto: false, turn: 't1' })).by, 'named')
  assert.deepEqual(turnPlan(resumedFrom(resumed, line({ decided: 'max', by: 'named', auto: false, turn: 't1' })), none, settings.floor), { carry: {} })
  // A level picked by hand later comes back as the person's, held (EFR-15): kept as it is, as before.
  assert.deepEqual(['by', 'held'].map(k => resumedFrom(resumed, [line({ decided: 'max', by: 'jev', auto: true, turn: 't1' }), line({ applied: 'max', by: 'manual', turn: 't2' })].join('\n'))[k]), ['manual', true])
  assert.equal(resumedFrom(resumed, line({ decided: 'max', by: 'jev', auto: true, turn: 't1' }).replace('"th"', '"other"')).by, 'app')
  assert.equal(resumedFrom({ ...resumed, effort: 'high' }, line({ decided: 'max', by: 'jev', auto: true, turn: 't1' })).by, 'app')
  // A judge's max for a turn Codex refused never applied: the thread's max is not the judge's.
  assert.equal(resumedFrom(resumed, line({ decided: 'max', by: 'jev', auto: true })).by, 'app')
  // A later level that did not take (reverted: the turn ran at the max in use) leaves the max the judge's.
  const reverted = [line({ decided: 'max', by: 'jev', auto: true, turn: 't1' }), line({ applied: 'max', by: 'jev', turn: 't1' }), line({ decided: 'high', by: 'jev', auto: true, turn: 't2' }), line({ applied: 'max', by: 'app', reverted: true, turn: 't2' })].join('\n')
  assert.equal(resumedFrom(resumed, reverted).by, 'jev')
  // One that ran at another level than the one in use before is the app's.
  assert.equal(resumedFrom(resumed, [line({ applied: 'high', by: 'jev', turn: 't1' }), line({ applied: 'max', by: 'app', reverted: true, turn: 't2' })].join('\n')).by, 'app')
})

test("a judged level the model does not offer, after a judged max: xhigh goes, by rule (EFR-13 案C); a manual max stays", async () => {
  const noMedium = (t) => ({ ...t, levels: { ...t.levels, 'gpt-6.2-sol': ['low', 'high', 'xhigh', 'max'] } })
  const judged = noMedium(sent(opened, { effort: 'max' }, 'jev'))
  const d = await decide(inputFor(judged, 'rename the helper in utils', settings, true), jev('medium'))
  assert.deepEqual([d.by, d.effort], ['jev', 'medium'])
  assert.deepEqual(turnPlan(judged, d, settings.floor), { carry: { effort: 'xhigh' }, by: 'rule' })
  assert.deepEqual(turnPlan(noMedium(sent(opened, { effort: 'max' }, 'manual')), d, settings.floor), { carry: {} })
  assert.deepEqual(turnPlan(judged, d, 'max'), { carry: {} })
})

test("a judged max on a model without xhigh: no answer or a go sends the highest level below max it offers, never under Min (EFR-13 案C)", async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  const noXhigh = (t) => ({ ...t, levels: { ...t.levels, 'gpt-6.2-sol': ['low', 'medium', 'high', 'max'] } })
  const judged = noXhigh(sent(opened, { effort: 'max' }, 'jev'))
  const none = await decide(inputFor(judged, 'now migrate the refunds table', settings, true), down)
  assert.deepEqual(turnPlan(judged, none, settings.floor), { carry: { effort: 'high' }, by: 'rule' })
  const go = await decide(inputFor(remember(judged, 'assistant', 'Fixed. Next I will run the tests.'), 'go', settings, true), down)
  assert.deepEqual(turnPlan(judged, go, settings.floor), { carry: { effort: 'high' }, by: 'rule' })
  // A Min above what is offered below max: the max stays (Min first, as with a Min of max).
  assert.deepEqual(turnPlan(judged, none, 'xhigh'), { carry: {} })
  assert.deepEqual(turnPlan(judged, none, 'max'), { carry: {} })
})

test("Auto off when the base cannot be sent: the level keeps its chooser, so a judge's max is lowered once Auto is on (EFR-13 案C)", async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  const judged = sent(opened, { effort: 'max' }, 'jev')
  // The base sent: the app's. A base of max (in use already): the app's too, and kept after Auto is on.
  assert.deepEqual([restore(judged), restoredBy(judged, restore(judged))], [{ effort: 'medium' }, 'app'])
  const baseMax = { ...judged, base: 'max' }
  assert.equal(restoredBy(baseMax, restore(baseMax)), 'app')
  // No base, or one the model does not list: nothing is sent and the level stays the judge's.
  for (const t of [{ ...judged, base: null }, { ...judged, base: 'minimal' }]) {
    const carry = restore(t)
    const off = sent(t, carry, restoredBy(t, carry))
    assert.deepEqual([carry, off.effort, off.by], [{}, 'max', 'jev'])
    const none = await decide(inputFor(off, 'now migrate the refunds table', settings, true), down)
    assert.deepEqual(turnPlan(off, none, settings.floor), { carry: { effort: 'xhigh' }, by: 'rule' })
  }
  const afterBaseMax = sent(baseMax, restore(baseMax), restoredBy(baseMax, restore(baseMax)))
  const none = await decide(inputFor(afterBaseMax, 'now migrate the refunds table', settings, true), down)
  assert.deepEqual(turnPlan(afterBaseMax, none, settings.floor), { carry: {} })
})

test("Min holds where the level in use passed (EFR-15): a go-ahead and a message no judge answers send the Min, by rule; a level picked by hand or named stays", async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  const min = { ...settings, floor: 'max' }
  const ctx = (t) => remember(remember(t, 'user', 'refactor the parser'), 'assistant', 'Refactored. Next I will run the tests.')
  // The thread opened at the app's medium.
  const go = await decide(inputFor(ctx(opened), 'go', min, true), down)
  assert.deepEqual([go.by, go.effort], ['rule', 'max'])
  assert.deepEqual(turnPlan(opened, go, min.floor), { carry: { effort: 'max' }, by: 'rule' })
  const none = await decide(inputFor(opened, 'now migrate the refunds table', min, true), down)
  assert.deepEqual([none.by, none.effort], ['none', undefined])
  const plan = turnPlan(opened, none, min.floor)
  assert.deepEqual(plan, { carry: { effort: 'max' }, by: 'rule' })
  // At the Min already: nothing more to send.
  assert.deepEqual(turnPlan(sent(opened, plan.carry, plan.by), none, min.floor), { carry: {} })
  // A level the person picked (/effort, another client) or named is outside the Min.
  assert.deepEqual(turnPlan(sent(opened, { effort: 'low' }, 'manual'), none, min.floor), { carry: {} })
  assert.deepEqual(turnPlan(sent(opened, { effort: 'low' }, 'named'), none, min.floor), { carry: {} })
  // A Min the model does not offer: its highest level, as a max goes to an agent without max (acp.ts levelFor).
  const luna = { ...opened, model: 'gpt-6-luna', effort: 'low' }
  assert.deepEqual(turnPlan(luna, none, 'max'), { carry: { effort: 'high' }, by: 'rule' })
  assert.deepEqual(turnPlan(luna, none, 'medium'), { carry: { effort: 'medium' }, by: 'rule' })
  // --resume brings a named level back as the person's: still outside the Min when no judge answers (EFR-15).
  const line = (o) => JSON.stringify({ v: 1, harness: 'codex', session: 'th', at: 1, ...o })
  const log = [line({ decided: 'low', by: 'named', auto: false, turn: 't1' }), line({ applied: 'low', by: 'named', turn: 't1' })].join('\n')
  const back = resumedFrom(threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'low' }, list, 'medium'), log)
  assert.equal(back.by, 'named')
  assert.deepEqual(turnPlan(back, none, min.floor), { carry: {} })
  // A record from before this change wrote a go-ahead that kept a named level as rule: it stays named. So does a named
  // level a later judged turn reverted to when no turn before had an applied level (the named turn got no answer).
  const atLow = threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'low' }, list, 'medium')
  const oldGo = [...log.split('\n'), line({ decided: 'low', by: 'rule', auto: true, turn: 't2' }), line({ applied: 'low', by: 'rule', turn: 't2' })].join('\n')
  assert.equal(resumedFrom(atLow, oldGo).by, 'named')
  const unanswered = [line({ decided: 'low', by: 'named', auto: false, turn: 't1' }), line({ decided: 'high', by: 'jev', auto: true, turn: 't2' }), line({ applied: 'low', by: 'app', reverted: true, turn: 't2' })].join('\n')
  assert.equal(resumedFrom(atLow, unanswered).by, 'named')
  // A level picked by hand (/effort, another client) comes back held over --resume: Min stays out of it and a go-ahead
  // keeps it without asking a judge, as before EFR-15 when it came back as the app's.
  const handLog = [line({ applied: 'low', by: 'manual', turn: 't1' })].join('\n')
  const held = resumedFrom(atLow, handLog)
  assert.deepEqual([held.by, held.held], ['manual', true])
  assert.deepEqual(turnPlan(held, none, min.floor), { carry: {} })
  const heldGo = await decide(inputFor(ctx(held), 'go', min, true), jev('high'))
  assert.deepEqual([heldGo.by, heldGo.effort, turnPlan(held, heldGo, min.floor)], ['rule', undefined, { carry: {} }])
  // Held until anyone chooses a level; a pick made in this run is judged on a go-ahead, as before.
  assert.equal(sent(held, {}, undefined).held, true)
  assert.equal(sent(held, { effort: 'max' }, 'jev').held, undefined)
  assert.equal((await decide(inputFor(ctx(sent(opened, { effort: 'low' }, 'manual')), 'go', min, true), jev('high'))).by, 'jev')
  // Records the code before EFR-15 wrote over a resume: later lines at the same level by the app or a rule leave the
  // person's level theirs (named, or held when picked by hand).
  const oldResumed = [line({ decided: 'low', by: 'named', auto: false, turn: 't1' }), line({ applied: 'low', by: 'named', turn: 't1' }), line({ decided: 'low', by: 'rule', auto: true, turn: 't2' }), line({ applied: 'low', by: 'rule', turn: 't2' }), line({ decided: null, by: 'none', auto: false, turn: 't3' }), line({ applied: 'low', by: 'app', turn: 't3' }), line({ decided: 'low', by: 'rule', auto: true, turn: 't4' }), line({ applied: 'low', by: 'rule', turn: 't4' })].join('\n')
  assert.equal(resumedFrom(atLow, oldResumed).by, 'named')
  const oldHand = [line({ applied: 'low', by: 'manual', turn: 't1' }), line({ decided: null, by: 'none', auto: false, turn: 't2' }), line({ applied: 'low', by: 'app', turn: 't2' }), line({ decided: 'low', by: 'rule', auto: true, turn: 't3' }), line({ applied: 'low', by: 'rule', turn: 't3' })].join('\n')
  assert.deepEqual(['by', 'held'].map(k => resumedFrom(atLow, oldHand)[k]), ['manual', true])
  // But a turn with no decision ran with Auto off: the base /auto off put back is the app's, as on the thread (restoredBy),
  // so after --resume the Min holds for it, as it does after /auto on without one.
  const atMedium = threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'medium' }, list, 'medium')
  const autoOff = [line({ decided: 'medium', by: 'named', auto: false, turn: 't1' }), line({ applied: 'medium', by: 'named', turn: 't1' }), line({ applied: 'medium', by: 'app', turn: 't2' })].join('\n')
  assert.equal(resumedFrom(atMedium, autoOff).by, 'app')
  assert.deepEqual(turnPlan(resumedFrom(atMedium, autoOff), none, min.floor), { carry: { effort: 'max' }, by: 'rule' })
  assert.equal(resumedFrom(atLow, [line({ applied: 'low', by: 'manual', turn: 't1' }), line({ applied: 'low', by: 'app', turn: 't2' })].join('\n')).by, 'app')
  // A later turn that started but never ran (a hook stopped it: no applied level) did not take: the thread came back at
  // the level applied before it, and whoever chose that one still did.
  const blocked = [line({ decided: 'low', by: 'named', auto: false, turn: 't1' }), line({ applied: 'low', by: 'named', turn: 't1' }), line({ decided: 'high', by: 'named', auto: false, turn: 't2' })].join('\n')
  assert.equal(resumedFrom(atLow, blocked).by, 'named')
  assert.deepEqual(turnPlan(resumedFrom(atLow, blocked), none, min.floor), { carry: {} })
  assert.equal(resumedFrom(atLow, [line({ applied: 'low', by: 'jev', turn: 't1' }), line({ decided: 'high', by: 'named', auto: false, turn: 't2' })].join('\n')).by, 'jev')
  // With nothing applied, the last entry that set the thread's level; a level no entry set is the app's.
  assert.equal(resumedFrom(atLow, [line({ decided: 'low', by: 'named', auto: false, turn: 't1' }), line({ decided: 'high', by: 'named', auto: false, turn: 't2' })].join('\n')).by, 'named')
  assert.equal(resumedFrom(atLow, [line({ applied: 'high', by: 'named', turn: 't1' })].join('\n')).by, 'app')
  // A turn that took nothing (took) is recorded without its id, as one Codex refused: a judge's low after a named low
  // leaves it named; a named medium after the app's medium leaves it the app's, so the Min holds, as in the window
  // client after such a turn.
  const sameLow = [...log.split('\n'), line({ decided: 'low', by: 'jev', auto: true })].join('\n')
  assert.deepEqual(turnPlan(resumedFrom(atLow, sameLow), none, min.floor), { carry: {} })
  const namedOverApp = [line({ applied: 'medium', by: 'app', turn: 't1' }), line({ decided: 'medium', by: 'named', auto: false })].join('\n')
  assert.deepEqual(turnPlan(resumedFrom(atMedium, namedOverApp), none, min.floor), { carry: { effort: 'max' }, by: 'rule' })
  // A judge's choice of the same level is the judge's, as on the thread (sent).
  assert.equal(resumedFrom(atLow, [...log.split('\n'), line({ decided: 'low', by: 'jev', auto: true, turn: 't2' })].join('\n')).by, 'jev')
  // A level in use that no answered turn shows is recorded as set (setEvent), never as applied (the scorecard counts
  // none), and a --resume reads it as an applied one: a pick by hand that took on a turn a hook stopped, a level another
  // client set (also around a turn under way, which records its own level), a set that did not take.
  const picked = setEvent(sent(opened, { effort: 'low' }, 'manual'), 'low', 1000, 't1')
  assert.deepEqual(picked, { v: 1, harness: 'codex', session: 'th', turn: 't1', at: 1, set: 'low', by: 'manual' })
  assert.deepEqual(['by', 'held'].map(k => resumedFrom(atLow, JSON.stringify(picked))[k]), ['manual', true])
  const setElsewhere = line({ set: 'low', by: 'manual' })
  assert.equal(resumedFrom(atLow, [line({ applied: 'medium', by: 'app', turn: 't1' }), setElsewhere].join('\n')).by, 'manual')
  assert.equal(resumedFrom(atLow, [setElsewhere, line({ applied: 'medium', by: 'app', turn: 't1' }), setElsewhere].join('\n')).by, 'manual')
  assert.equal(resumedFrom(atLow, [...log.split('\n'), line({ decided: 'high', by: 'jev', auto: true, turn: 't2' }), line({ set: 'low', by: 'app', reverted: true, turn: 't2' })].join('\n')).by, 'named')
  // A set line does not show that Codex held its level: a thread that came back at the level last applied keeps that
  // one's chooser (a named high a hook stopped, whose turn_context Codex wrote but whose level it did not keep).
  const stoppedHigh = [...log.split('\n'), line({ decided: 'high', by: 'named', auto: false, turn: 't2' }), line({ set: 'high', by: 'named', turn: 't2' })].join('\n')
  assert.deepEqual(turnPlan(resumedFrom(atLow, stoppedHigh), none, min.floor), { carry: {} })
  assert.equal(resumedFrom(threadFrom({ thread: { id: 'th' }, model: 'gpt-6.2-sol', reasoningEffort: 'high' }, list, 'medium'), stoppedHigh).by, 'named')
  // A go-ahead keeps a named level as it is, past Min and Max, and it stays named (also after --resume).
  for (const t of [sent(opened, { effort: 'low' }, 'named'), back]) {
    const kept = await decide(inputFor(ctx(t), 'go', { ...min, ceiling: 'high' }, true), down)
    assert.deepEqual([kept.by, kept.effort, turnPlan(t, kept, min.floor)], ['rule', undefined, { carry: {} }])
  }
  const namedMax = await decide(inputFor(ctx(sent(opened, { effort: 'max' }, 'named')), 'go', { ...settings, ceiling: 'high' }, true), down)
  assert.deepEqual([namedMax.by, namedMax.effort, turnPlan(sent(opened, { effort: 'max' }, 'named'), namedMax, 'low')], ['rule', undefined, { carry: {} }])
  // A named level the harness ran again after refusing the next set (ranAt) stays named: still outside the Min.
  const namedLow = sent(opened, { effort: 'low' }, 'named')
  const refused = ranAt(sent(namedLow, { effort: 'high' }, 'jev'), namedLow, 'low')
  assert.deepEqual([refused.effort, refused.by, turnPlan(refused, none, min.floor)], ['low', 'named', { carry: {} }])
  // A named high whose turn a hook stopped never took: the next turn ran at the named low again, which stays named.
  const lowFirst = ranAt(sent(opened, { effort: 'low' }, 'named'), opened, 'low')
  const stopped = sent(lowFirst, { effort: 'high' }, 'named')
  const ranLow = ranAt(stopped, stopped, 'low')
  assert.deepEqual([ranLow.effort, ranLow.by, turnPlan(ranLow, none, min.floor)], ['low', 'named', { carry: {} }])
  assert.equal(ranAt(stopped, stopped, 'medium').by, 'app')
  // Also after two levels sent that never took; but once a turn shows a level took, an earlier one is not gone back to.
  assert.equal(ranAt(sent(stopped, { effort: 'medium' }, 'jev'), stopped, 'low').by, 'named')
  const tookHigh = ranAt(stopped, stopped, 'high')
  assert.deepEqual([tookHigh.by, tookHigh.prev, ranAt(tookHigh, tookHigh, 'low').by], ['named', undefined, 'app'])
  // A level this message names that the model does not offer: nothing is sent, and the Min does not act on it.
  const noLow = { ...opened, levels: { ...opened.levels, 'gpt-6.2-sol': ['medium', 'high', 'xhigh', 'max'] } }
  const lowNamed = await decide(inputFor(noLow, 'low effort: rename the helper', { ...settings, floor: 'high' }, true), down)
  assert.deepEqual([lowNamed.by, turnPlan(noLow, lowNamed, 'high')], ['named', { carry: {} }])
  // A go-ahead goes out within Max too.
  const capped = await decide(inputFor(ctx(sent(opened, { effort: 'high' }, 'jev')), 'go', { ...settings, ceiling: 'medium' }, true), down)
  assert.deepEqual([capped.by, capped.effort], ['rule', 'medium'])
})

test('took: a turn the model never answered that left the level as it was took nothing, not even who chose it (EFR-15)', () => {
  assert.equal(took(undefined, undefined, 'low', true), false) // Codex refused the turn
  assert.equal(took({ ran: true }, undefined, 'low', true), true) // the model answered
  assert.equal(took({ ran: false }, undefined, 'low', true), false) // no turn_context in a rollout that was read
  assert.equal(took({ ran: false }, undefined, 'low', false), true) // no rollout to tell
  assert.equal(took({ ran: false }, 'low', 'low', true), false) // its turn_context at the level in use (a hook stopped it)
  assert.equal(took({ ran: false }, 'high', 'low', true), true) // at another level: that level took (real Codex, EFR-12)
})

test("ranAt: a level the harness ran other than the one sent is the app's, unless it is a judge's level from before (a refused set)", () => {
  const judgedMax = sent(opened, { effort: 'max' }, 'jev')
  const toXhigh = sent(judgedMax, { effort: 'xhigh' }, 'rule')
  assert.deepEqual([ranAt(toXhigh, judgedMax, 'max').effort, ranAt(toXhigh, judgedMax, 'max').by], ['max', 'jev'])
  const tookXhigh = ranAt(toXhigh, judgedMax, 'xhigh')
  assert.deepEqual([tookXhigh.effort, tookXhigh.by, tookXhigh.prev], ['xhigh', 'rule', undefined])
  assert.equal(ranAt(toXhigh, judgedMax, 'high').by, 'app')
  // One picked by hand that the harness ran again is held (EFR-15): kept as it is, as before, when it was the app's.
  const manualMax = sent(opened, { effort: 'max' }, 'manual')
  const backToManual = ranAt(sent(manualMax, { effort: 'low' }, 'jev'), manualMax, 'max')
  assert.deepEqual([backToManual.effort, backToManual.by, backToManual.held], ['max', 'manual', true])
})

test('Jev down: Haiku stands in; both down: the level is kept and the input still goes', async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), sleep: () => new Promise(() => undefined), now: () => 0 }
  const haiku = await decide(inputFor(opened, 'migrate the auth module to the new store', settings, true), { ...down, askHaiku: async () => ({ text: '{"model":"opus","effort":"xhigh","sure":0.8,"why":"migration"}', tokens: 9 }) })
  assert.deepEqual([haiku.by, haiku.effort, haiku.event.judge.fallback], ['haiku', 'xhigh', 'Jev failed (503)'])
  const none = await decide(inputFor(opened, 'migrate the auth module to the new store', settings, true), { ...down, askHaiku: async () => undefined })
  assert.deepEqual([none.by, none.effort], ['none', undefined])
  assert.deepEqual(turnPlan(opened, none), { carry: {} })
})

test('commands: /effort, /auto, /quit; anything else is a message', () => {
  assert.deepEqual(command('/effort High'), { kind: 'effort', level: 'high' })
  assert.deepEqual(command(' /auto off '), { kind: 'auto', on: false })
  assert.deepEqual(command('/quit'), { kind: 'quit' })
  assert.equal(command('/effort'), undefined)
  assert.equal(command('/review this'), undefined)
  assert.equal(command('please /effort high'), undefined)
})

test("the turn's own turn_context names the level it ran at; another turn's never does", () => {
  const rollout = [
    JSON.stringify({ type: 'session_meta', payload: {} }),
    JSON.stringify({ type: 'turn_context', payload: { turn_id: 't1', effort: 'medium', model: 'gpt-6.2-sol' } }),
    JSON.stringify({ type: 'turn_context', payload: { turn_id: 't2', effort: 'low', model: 'gpt-6.2-sol' } }),
    JSON.stringify({ type: 'turn_context', payload: { turn_id: 't2', effort: 'ultra', model: 'gpt-6.2-sol' } }),
    '{"type":"turn_context","payload":{"turn_id":"t3","eff',
  ].join('\n')
  assert.equal(turnEffort(rollout, 't1'), 'medium')
  assert.equal(turnEffort(rollout, 't2'), 'ultra')
  // t3's line is cut short and t4 has none yet: nothing seen, not t2's level.
  assert.equal(turnEffort(rollout, 't3'), undefined)
  assert.equal(turnEffort(rollout, 't4'), undefined)
  assert.equal(turnEffort('', 't1'), undefined)
  // Real Codex 0.171.0 writes effort null for a turn at the model default (nothing configured or sent).
  const atDefault = JSON.stringify({ type: 'turn_context', payload: { turn_id: 't5', effort: null } })
  assert.equal(turnEffort(atDefault, 't5', 'low'), 'low')
  assert.equal(turnEffort(atDefault, 't5'), null)
})

test('the context is the last user message and the end of the last reply, as Claude Code sends it', () => {
  let t = opened
  for (let i = 0; i < 6; i++) t = remember(remember(t, 'user', `u${i}`), 'assistant', `a${i}`)
  assert.equal(t.messages.length, 4)
  assert.equal(inputFor(t, 'next', settings, true).context, 'user: u5\nassistant: a5')
})
