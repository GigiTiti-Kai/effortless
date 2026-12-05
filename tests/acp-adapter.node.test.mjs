// The ACP agents' adapter (HCM-207): Grok's, agy's and Hermes' effort options as window threads. Run by tools/test.sh with `node --test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { effortFrom, levelFor, sessionFrom, synced } from '../hooks/adapters/acp.ts'
import { inputFor, judgeable, remember, sent, turnPlan } from '../hooks/adapters/window.ts'
import { decide } from '../hooks/judge-core.ts'

// The option lists as Grok 1.0.77 and agy 1.5.14 sent them on session/new (HCM-207 M2/M3).
const choices = ['xhigh', 'high', 'medium', 'low'].map(value => ({ value }))
const grok = [{ id: 'model', currentValue: 'grok-4.7', options: [{ value: 'grok-4.7' }] }, { id: 'reasoning_effort', currentValue: 'high', options: choices }]
const agy = [{ id: 'model', currentValue: 'gemini-4-neon', options: [] }, { id: 'thought_level', currentValue: 'high', options: choices }, { id: 'mode', currentValue: 'default', options: [] }]
const settings = { judge: 'jev', bias: 0, floor: 'low', ceiling: 'max', saving: false, withModel: false }
const jev = choice => ({ askJev: async () => ({ ok: true, status: 200, text: JSON.stringify({ answers: { effort: { choice, confidence: 0.9 } } }) }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 })

test("each agent's effort option is read by its own id", () => {
  assert.deepEqual(effortFrom('grok', grok), { model: 'grok-4.7', effort: 'high', choices: ['xhigh', 'high', 'medium', 'low'] })
  assert.equal(effortFrom('agy', agy).effort, 'high')
  assert.equal(effortFrom('agy', grok).effort, null)
  const t = sessionFrom('agy', 's', agy)
  assert.deepEqual([t.harness, t.model, t.effort, t.base, t.by, judgeable(t)], ['agy', 'gemini-4-neon', 'high', 'high', 'app', true])
  assert.equal(judgeable(sessionFrom('agy', 's', grok)), false)
})

// Hermes 0.23.3 through `hermes acp` (HCM-207 M4): more levels than the core, and the model id carries its provider.
const hermesChoices = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'].map(value => ({ value }))
const hermes = level => [{ id: 'edit_approval_policy', currentValue: 'ask', options: [] }, { id: 'model', currentValue: 'openai-codex:gpt-6.1-sol', options: [] }, { id: 'reasoning_effort', currentValue: level, options: hermesChoices }]

test('Hermes: a judged max is sent; a level outside the core (ultra, none, default) is not judged and stays', async () => {
  const t = sessionFrom('hermes', 's', hermes('high'))
  assert.deepEqual([t.model, t.effort, judgeable(t)], ['openai-codex:gpt-6.1-sol', 'high', true])
  const d = await decide(inputFor(t, 'prove this conjecture', settings, true), jev('max'))
  assert.deepEqual(turnPlan(t, d), { carry: { effort: 'max' }, by: 'jev' })
  for (const level of ['ultra', 'none', 'default']) assert.equal(judgeable(sessionFrom('hermes', 's', hermes(level))), false)
})

test("Hermes on Fable 5.2: a max Jev answered goes as xhigh, with a Min of max too; a named max, or a lower answer a Min of max raises, goes as max (EFR-13 案D)", async () => {
  const fable = hermes('high').map(o => (o.id === 'model' ? { ...o, currentValue: 'anthropic:claude-fable-5-2' } : o))
  const t = sessionFrom('hermes', 's', fable)
  const plan = async (typed, s = settings, said = 'max') => {
    const d = await decide(inputFor(t, typed, s, true), jev(said))
    return turnPlan(t, { ...d, effort: levelFor(t, d.effort) }, s.floor)
  }
  assert.deepEqual(await plan('audit the payment code on your own'), { carry: { effort: 'xhigh' }, by: 'jev' })
  assert.deepEqual(await plan('max effort: audit the payment code'), { carry: { effort: 'max' }, by: 'named' })
  assert.deepEqual(await plan('audit the payment code on your own', { ...settings, floor: 'max' }), { carry: { effort: 'xhigh' }, by: 'jev' })
  assert.deepEqual(await plan('audit the payment code on your own', { ...settings, floor: 'max' }, 'high'), { carry: { effort: 'max' }, by: 'jev' })
})

test("Hermes: when no judge answers after a judged max, xhigh is set, by rule (EFR-13 案C)", async () => {
  const t = sent(sessionFrom('hermes', 's', hermes('high')), { effort: 'max' }, 'jev')
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  const d = await decide(inputFor(t, 'now migrate the refunds table', settings, true), down)
  assert.deepEqual(turnPlan(t, { ...d, effort: levelFor(t, d.effort) }, settings.floor), { carry: { effort: 'xhigh' }, by: 'rule' })
})

test("Min holds for a go-ahead and when no judge answers (EFR-15): the agent's level goes up to it, or to its highest level when it has no max", async () => {
  const down = { askJev: async () => ({ ok: false, status: 503, text: '' }), askHaiku: async () => undefined, sleep: () => new Promise(() => undefined), now: () => 0 }
  for (const [options, min, to] of [[hermes('medium'), 'high', 'high'], [hermes('medium'), 'max', 'max'], [grok, 'max', 'xhigh']]) {
    const t = remember(remember(sessionFrom(options === grok ? 'grok' : 'hermes', 's', options), 'user', 'refactor the parser'), 'assistant', 'Refactored. Next I will run the tests.')
    for (const typed of ['now migrate the refunds table', 'go']) {
      const d = await decide(inputFor(t, typed, { ...settings, floor: min }, true), down)
      assert.deepEqual(turnPlan(t, { ...d, effort: levelFor(t, d.effort) }, min), { carry: { effort: to }, by: 'rule' })
      // After a named level, neither raises it: it stays the person's.
      const named = sent(t, {}, 'named')
      const n = await decide(inputFor(named, typed, { ...settings, floor: min }, true), down)
      assert.deepEqual(turnPlan(named, { ...n, effort: levelFor(named, n.effort) }, min).carry, {})
    }
  }
})

test("a judged max on an agent with no max goes as its highest level, xhigh (the owner's decision, EFR-12)", async () => {
  for (const [harness, options] of [['grok', grok], ['agy', agy]]) {
    const t = sessionFrom(harness, 's', options)
    const d = await decide(inputFor(t, 'prove this conjecture', settings, true), jev('max'))
    assert.deepEqual([d.by, d.effort], ['jev', 'max'])
    const plan = turnPlan(t, { ...d, effort: levelFor(t, d.effort) })
    assert.deepEqual(plan, { carry: { effort: 'xhigh' }, by: 'jev' })
    // Already at xhigh: nothing to send, and the judge chose the level in use.
    const at = sent(t, plan.carry, plan.by)
    assert.deepEqual(turnPlan(at, { ...d, effort: levelFor(at, d.effort) }), { carry: {}, by: 'jev' })
    assert.equal(levelFor(t, 'high'), 'high')
  }
  // Ascending lists too, and Hermes, which lists max, gets max.
  assert.equal(levelFor({ ...sessionFrom('grok', 's', grok), levels: { 'grok-4.7': ['low', 'medium', 'high'] } }, 'max'), 'high')
  assert.equal(levelFor(sessionFrom('hermes', 's', hermes('high')), 'max'), 'max')
})

test("the agent's own report of a new level or model is the person's pick; the same report changes nothing", () => {
  const t = sessionFrom('grok', 's', grok)
  assert.equal(synced(t, grok).by, 'app')
  const lowered = synced(t, [grok[0], { ...grok[1], currentValue: 'low' }])
  assert.deepEqual([lowered.effort, lowered.by], ['low', 'manual'])
  // A new pick of the person's in the agent is made in this run: not held over from a refused set (EFR-15).
  assert.equal(synced({ ...t, by: 'manual', held: true }, [grok[0], { ...grok[1], currentValue: 'medium' }]).held, undefined)
})
