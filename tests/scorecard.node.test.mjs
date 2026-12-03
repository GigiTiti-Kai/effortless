// tools/scorecard.ts reads the decision logs as they lie on disk: Claude Code's chat files in claude-code/ and the window
// clients' <harness>-events.jsonl beside them.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { scorecard } from '../hooks/judge-core.ts'
import { readEvents } from '../tools/scorecard.ts'

test('the scorecard reads every harness\'s records, from a date on, and skips lines that are no record', () => {
  const dir = mkdtempSync(join(tmpdir(), 'effortless-scorecard-'))
  try {
    const at = 1_795_000_000
    const decision = (harness, decided, by, when = at) => JSON.stringify({ v: 1, harness, session: 's', at: when, decided, by, auto: by !== 'named' })
    mkdirSync(join(dir, 'claude-code'))
    // A line cut short by a crash mid-write, and a line from some other tool, are skipped.
    writeFileSync(join(dir, 'claude-code', '2026-11-18-s.jsonl'), [decision('claude-code', 'high', 'jev'), decision('claude-code', 'low', 'rule'), '{"v":1,"harn', '{"other":1}'].join('\n') + '\n')
    writeFileSync(join(dir, 'claude-code', '2026-11-01-s.jsonl'), decision('claude-code', 'xhigh', 'jev', at - 30 * 86_400) + '\n')
    writeFileSync(join(dir, 'codex-events.jsonl'), [decision('codex', 'max', 'named'), JSON.stringify({ v: 1, harness: 'codex', session: 's', at, applied: 'max', by: 'named' })].join('\n') + '\n')
    writeFileSync(join(dir, 'notes.txt'), decision('claude-code', 'low', 'jev'))

    const all = scorecard(readEvents(dir))
    assert.equal(all.decisions, 4)
    assert.equal(all.applied.length, 1)

    const recent = scorecard(readEvents(dir, at - 86_400))
    assert.equal(recent.decisions, 3)
    assert.deepEqual(recent.counts.map(c => `${c.harness} ${c.by} ${c.effort}`).sort(), ['claude-code jev high', 'claude-code rule low', 'codex named max'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
