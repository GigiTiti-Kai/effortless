// judge-core's scorecard over the decision logs (EFR-13): Claude Code's chat files in claude-code/ and the window
// clients' <harness>-events.jsonl, all under $XDG_STATE_HOME/effortless (else ~/.local/state/effortless).
//   node tools/scorecard.ts [--since YYYY-MM-DD] [--harness claude-code] [folder]
// The counts are split by harness; the Jev odds (`jev`) are not, so read them for one harness with --harness.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseArgs } from 'node:util'

import { type AppliedEvent, type DecisionEvent, scorecard } from '../hooks/judge-core.ts'

/** The logs' own files, where they are written: the window clients' <harness>-events.jsonl in the folder itself and
 * Claude Code's <YYYY-MM-DD>-<chat id>-<13-digit load time>.jsonl in its claude-code/. Nothing else is read: a copy
 * under another name, a .tmp, or one kept in a subfolder (a backup) would count twice. */
const EVENTS = /^[\w-]+-events\.jsonl$/
const DECISIONS = /^\d{4}-\d{2}-\d{2}-[\w-]+-\d{13}\.jsonl$/

/** Every record in the folder's log files at or after `since` (unix seconds). A line that is no record is skipped. */
export function readEvents(folder: string, since = 0): (DecisionEvent | AppliedEvent)[] {
  const own = (dir: string, name: RegExp) => readdirSync(dir).filter(f => name.test(f)).map(f => join(dir, f))
  const chats = join(folder, 'claude-code')
  const files = [...own(folder, EVENTS), ...(existsSync(chats) ? own(chats, DECISIONS) : [])]
  return files.flatMap(f =>
    readFileSync(f, 'utf8')
      .split('\n')
      .flatMap(line => {
        try {
          const e = JSON.parse(line)
          return e?.v === 1 && typeof e.at === 'number' && e.at >= since && ('decided' in e || 'applied' in e) ? [e] : []
        } catch {
          return []
        }
      }),
  )
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({ options: { since: { type: 'string' }, harness: { type: 'string' } }, allowPositionals: true })
  const folder = positionals[0] ?? join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'effortless')
  const since = values.since ? Date.parse(`${values.since}T00:00:00Z`) / 1000 : 0
  if (Number.isNaN(since)) throw new Error(`--since wants a date such as 2026-11-15, not ${values.since}`)
  const events = readEvents(folder, since).filter(e => !values.harness || e.harness === values.harness)
  console.log(JSON.stringify(scorecard(events), null, 2))
}
