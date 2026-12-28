// The judge core loads in plain Node 24 (types stripped, nothing else), as another harness's adapter would load it.
// Run by tools/test.sh with `node --test`; `claude plugin test` reads only *.test.ts(x), so it skips this file.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

import { decide, EFFORTS, JEV_EFFORTS, jevRequest, keepsEffort, leanedVerdict, MODEL_KEYS, namedEffort, parseJevAnswer, scorecard } from '../hooks/judge-core.ts'

test('Jev requests pin the evaluated version with or without a model question', () => {
  for (const withModel of [false, true]) {
    assert.equal(jevRequest('explain a queue', null, '', withModel).model, 'jev-1.16.0')
  }
})

test('continuing a review keeps its floor; beginning a settled plan and a skill load may lower it', () => {
  const current = { model: 'sonnet', effort: 'max', why: '' }
  const request = jevRequest('Check rollback paths too.', current, 'assistant: The review is underway.', false)
  assert.equal(request.questions.starts_plan.instructions,
    'Does next_message give the go-ahead to begin executing a previously settled plan or specification? True only when moving from planning to execution. Extending or correcting work already under way is a continuation, even if the assistant described its next steps.')
  for (const [start, carryOn, expected] of [[0.49, true, 'xhigh'], [0.5, true, 'medium'], [0.49, false, 'medium']]) {
    const text = JSON.stringify({ answers: {
      effort: { choice: 'medium', confidence: 0.9 },
      continues_work: { noul: 0.5 }, needs_lookup: { noul: 0.9 },
      starts_plan: { noul: start }, light_reply: { noul: 0.1 },
    } })
    const verdict = parseJevAnswer(text, current, carryOn)
    assert.equal(verdict.effort, expected)
    assert.equal(verdict.least, expected)
    for (const bias of [-2, -1, 0, 1, 2]) assert.equal(leanedVerdict(verdict, bias), expected)
  }
})

test('judge-core.ts runs in Node: a decision through fake ports, and its record in the scorecard', async () => {
  const reply = { model: 'jev', answers: { effort: { choice: 'high', confidence: 0.9 }, continues_work: { noul: 0.1 }, needs_lookup: { noul: 0.9 } } }
  const d = await decide(
    {
      message: 'migrate the auth module',
      typed: 'migrate the auth module',
      context: '',
      current: { model: 'opus', effort: 'medium' },
      settings: { judge: 'jev', bias: 0, floor: 'low', ceiling: 'max', saving: false, withModel: false },
      rules: true,
      bare: true,
      harness: 'codex',
      session: 'node',
    },
    {
      askJev: async () => ({ ok: true, status: 200, text: JSON.stringify(reply) }),
      askHaiku: async () => undefined,
      sleep: () => new Promise(() => undefined),
      now: () => 0,
    },
  )
  assert.deepEqual([d.by, d.effort], ['jev', 'high'])
  assert.equal(scorecard([d.event]).counts[0].n, 1)
  assert.deepEqual(EFFORTS, ['low', 'medium', 'high', 'xhigh', 'max'])
})

test('bench/judge-cases.json: unique ids and known levels; the max cases reach the judge and are not its examples', () => {
  const { cases } = JSON.parse(readFileSync(new URL('../bench/judge-cases.json', import.meta.url), 'utf8'))
  assert.equal(new Set(cases.map(c => c.id)).size, cases.length)
  for (const c of cases) assert.ok(c.ok.length && [...c.ok, c.current.effort].every(e => EFFORTS.includes(e)) && MODEL_KEYS.includes(c.current.model), c.id)
  // EFR-14: a named level or a go-ahead never asks the judge, and the bench runs no Fable rule.
  const maxCases = cases.filter(c => c.kind === 'max' || c.kind === 'near-max')
  assert.equal(maxCases.length, 20)
  for (const c of maxCases) {
    assert.equal(namedEffort(c.message), undefined, c.id)
    assert.equal(keepsEffort(c.message, c.context ?? ''), false, c.id)
    assert.notEqual(c.current.model, 'fable', c.id)
    assert.equal(c.ok.includes('max'), c.kind === 'max', c.id)
  }
  for (const example of JEV_EFFORTS.max.examples) assert.ok(!cases.some(c => c.message === example), example)
})

test('judge-core.ts imports nothing at run time and reaches no file, network or environment', () => {
  const source = readFileSync(new URL('../hooks/judge-core.ts', import.meta.url), 'utf8')
  const imports = source.match(/^import .*$/gm) ?? []
  assert.ok(imports.every(line => line.startsWith('import type ')), imports.join('\n'))
  assert.doesNotMatch(source, /from 'claude-code|\bprocess\.|\bfetch\(|\brequire\(|\bimport\(|\bDeno\.|\bBun\.|^\s*(export\s+)?(declare\s+)?(const\s+)?(enum|namespace)\s/m)
})
