// judge-core's scorecard over the decision logs (EFR-13): Claude Code's chat files in claude-code/ and the window
// clients' <harness>-events.jsonl, all under $XDG_STATE_HOME/effortless (else ~/.local/state/effortless).
//   node tools/scorecard.ts [--since YYYY-MM-DD] [--harness claude-code] [folder]
// The counts are split by harness; the Jev odds (`jev`) are not, so read them for one harness with --harness.
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { parseArgs } from 'node:util'

import { type AppliedEvent, type DecisionEvent, scorecard } from '../hooks/judge-core.ts'

/** The logs' own file names: Claude Code's <YYYY-MM-DD>-<chat id>-<13-digit load time>.jsonl and the window clients'
 * <harness>-events.jsonl. A copy kept beside them under another name (a backup) is not read: it would count twice. */
const OWN = /^(?:\d{4}-\d{2}-\d{2}-[\w-]+-\d{13}|[\w-]+-events)\.jsonl$/

/** Every record in the folder's log files at or after `since` (unix seconds). A line that is no record is skipped. */
export function readEvents(folder: string, since = 0): (DecisionEvent | AppliedEvent)[] {
  const files = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(f => OWN.test(basename(f)))
  return files.flatMap(f =>
    readFileSync(join(folder, f), 'utf8')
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
