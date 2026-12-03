// tools/scorecard.ts reads the decision logs as they lie on disk: Claude Code's chat files in claude-code/ and the window
// clients' <harness>-events.jsonl beside them.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

import { scorecard } from '../hooks/judge-core.ts'
import { readEvents } from '../tools/scorecard.ts'

test('the scorecard reads every harness\'s log files, from a date on, and skips lines that are no record, copies under other names and copies in subfolders', () => {
  const dir = mkdtempSync(join(tmpdir(), 'effortless-scorecard-'))
  try {
    const at = 1_795_000_000
    const decision = (harness, decided, by, when = at) => JSON.stringify({ v: 1, harness, session: 's', at: when, decided, by, auto: by !== 'named' })
    mkdirSync(join(dir, 'claude-code'))
    // A line cut short by a crash mid-write, and a line from some other tool, are skipped.
    const day = [decision('claude-code', 'high', 'jev'), decision('claude-code', 'low', 'rule'), '{"v":1,"harn', '{"other":1}'].join('\n') + '\n'
    writeFileSync(join(dir, 'claude-code', '2026-11-18-s-1795000000000.jsonl'), day)
    // A backup kept beside the logs, and the .tmp of a write cut short: neither is a log file, so neither counts.
    writeFileSync(join(dir, 'claude-code', '2026-11-18-backup.jsonl'), day)
    writeFileSync(join(dir, 'claude-code', '2026-11-18-s-1795000000001.jsonl.tmp'), day)
    writeFileSync(join(dir, 'claude-code', '2026-11-01-s-1792000000000.jsonl'), decision('claude-code', 'xhigh', 'jev', at - 30 * 86_400) + '\n')
    // Backups kept in a subfolder under the logs' own names: not where the logs are written, so not read either.
    mkdirSync(join(dir, 'backup', 'claude-code'), { recursive: true })
    writeFileSync(join(dir, 'backup', 'claude-code', '2026-11-18-s-1795000000000.jsonl'), day)
    writeFileSync(join(dir, 'backup', 'codex-events.jsonl'), decision('codex', 'max', 'named') + '\n')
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

test('--harness keeps one harness: Codex\'s Jev odds do not land in Claude Code\'s', () => {
  const dir = mkdtempSync(join(tmpdir(), 'effortless-scorecard-'))
  try {
    const line = (harness, pMax) => JSON.stringify({ v: 1, harness, session: 's', at: 1_796_000_000, decided: 'high', by: 'jev', auto: true, judge: { ms: 1, tokens: 1, jev: { choice: 'high', p: { max: pMax } } } })
    mkdirSync(join(dir, 'claude-code'))
    writeFileSync(join(dir, 'claude-code', '2026-12-01-s-1796000000000.jsonl'), line('claude-code', 0.1) + '\n')
    writeFileSync(join(dir, 'codex-events.jsonl'), line('codex', 0.3) + '\n')
    const script = fileURLToPath(new URL('../tools/scorecard.ts', import.meta.url))
    const run = (...args) => JSON.parse(execFileSync(process.execPath, [script, ...args, dir], { encoding: 'utf8' }))
    assert.deepEqual(run().jev.max, [0, 1, 0, 1, 0, 0, 0, 0, 0, 0])
    assert.deepEqual(run('--harness', 'claude-code').jev.max, [0, 1, 0, 0, 0, 0, 0, 0, 0, 0])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
