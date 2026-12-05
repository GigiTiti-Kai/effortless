// Codex's side (HCM-207, route A): the app-server's answers as a window thread. Codex keeps a turn/start effort for
// the thread's later turns and null resets nothing (HCM-217, re-measured on 0.171.0): window.ts sends a level only
// when it differs and names the base when going back.
import type { AppliedLevel } from '../judge-core.ts'
import type { WindowThread } from './window.ts'

/** model/list's answer, as far as the window client reads it. */
export type ModelList = { data: { id: string; defaultReasoningEffort?: string | null; supportedReasoningEfforts: { reasoningEffort: string }[] }[] }

/** model/list's answer as levels by model. */
export function levelsFrom(list: ModelList): WindowThread['levels'] {
  return Object.fromEntries(list.data.map(m => [m.id, m.supportedReasoningEfforts.map(o => o.reasoningEffort)]))
}

/** The level a model runs at when nobody named one: no effort in the config (Codex reports null) means this one. */
export function defaultFor(list: ModelList, model: string): string | null {
  return list.data.find(m => m.id === model)?.defaultReasoningEffort ?? null
}

/** A turn as thread/resume returns it, as far as the context reads it. */
type Turn = { items?: { type: string; text?: string; content?: { type: string; text?: string }[] }[] }

/** The conversation a resumed thread brings back (its turns' user and agent messages), for the judge's context. */
export function messagesFrom(turns: readonly Turn[] | undefined): WindowThread['messages'] {
  const messages: WindowThread['messages'] = []
  for (const item of (turns ?? []).flatMap(turn => turn.items ?? [])) {
    if (item.type === 'userMessage') messages.push({ role: 'user', text: (item.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('\n') })
    if (item.type === 'agentMessage') messages.push({ role: 'assistant', text: item.text ?? '' })
  }
  return messages.slice(-4)
}

/**
 * The thread's state from a thread/start or thread/resume response. effort: the response's level, else the model's
 * default (model/list). base: the level Auto off puts back: the config's model_reasoning_effort (config/read), else the
 * model's default. A resumed thread runs at its last level, which may be one the window client chose, so the base is
 * never taken from the thread while a configured or default level is known. messages: what a resumed thread said
 * last, so a reply to its last question is judged as one.
 */
export function threadFrom(res: { thread: { id: string; turns?: Turn[] }; model: string; reasoningEffort: string | null }, list: ModelList, base?: string | null): WindowThread {
  const fallback = defaultFor(list, res.model)
  const effort = res.reasoningEffort ?? fallback
  return { harness: 'codex', id: res.thread.id, model: res.model, effort, by: 'app', base: base ?? fallback ?? effort, levels: levelsFrom(list), messages: messagesFrom(res.thread.turns) }
}

/**
 * A resumed thread as this client left it. threadFrom names the level a thread comes back with the app's; when the
 * record's last level for this thread (a decision for a turn that started, or an applied level) is that level and a
 * judge chose it, it is the
 * judge's again, so a judge's max is not carried on after --resume as if the app had set it (EFR-13 案C). One the person
 * named is theirs again, so it stays outside the Min as before the resume (EFR-15), as Claude Code's reopened chat keeps
 * a named level (register.tsx lastApplied). One picked by hand comes back held (window.ts): kept as it is, as it was
 * before EFR-15 when it came back as the app's, and a go-ahead after it is kept, not judged. When the record's last
 * level is not the thread's (a later turn started but never ran, so its level did not take), the last applied level
 * says who chose the one the thread came back at. A decision for a turn the rollout shows Codex never started (no
 * turn_context: a hook stopped it before its level took) counts for nothing, nor one for a turn the model never
 * answered (no applied level) at the level already in use: it leaves who chose that level, as the window client reads
 * such a turn.
 * `log`: the record's text (window-judge.ts record, one event per line). `rollout`: the thread's rollout, when readable
 * (without it, every decision for a turn that started counts).
 */
export function resumedFrom(t: WindowThread, log: string, rollout = ''): WindowThread {
  let last: { level: string; by: string } | undefined
  let ran: typeof last // the last applied entry's level and chooser
  const setBy = new Map<string, NonNullable<typeof last>>() // the last entry that set each level
  const judged = new Set<string>() // turns a decision was recorded for: Auto was on in them
  const started = rollout ? turnsIn(rollout) : undefined
  const events: { turn?: string; by: string; decided?: string | null; applied?: string | null; reverted?: boolean }[] = []
  for (const line of log.split('\n')) {
    if (!line.includes(t.id)) continue
    try {
      const e = JSON.parse(line) as (typeof events)[number] & { harness?: string; session?: string }
      if (e.harness === t.harness && e.session === t.id && e.by) events.push(e)
    } catch {
      // A line cut short: the earlier ones stand.
    }
  }
  const answered = new Set(events.filter(e => e.applied !== undefined).map(e => e.turn)) // turns with an applied level
  for (const e of events) {
    // A decision for a turn Codex refused carries no turn id (codex-window.ts records it so): it never applied. Nor
    // one for a turn Codex never started, by the rollout; nor one for a turn the model never answered at the level
    // already in use (a hook stopped it), which leaves who chose that level.
    if (e.decided !== undefined && (!e.turn || (started && !started.has(e.turn)))) continue
    if (e.decided !== undefined && !answered.has(e.turn) && e.decided === last?.level) continue
    if (e.decided !== undefined && e.turn) judged.add(e.turn)
    const level = e.decided ?? e.applied
    if (!level) continue
    // A level that did not take (reverted) ran at the one in use before: whoever chose that one still did (ranAt).
    // With no applied entry yet (the turns before were never answered), the last entry that set that level says who.
    const before = ran ? (ran.level === level ? ran : undefined) : setBy.get(level)
    const next = e.applied !== undefined && e.reverted && before ? before : { level, by: e.by }
    // A line at the same level by a rule, or by the app in a turn Auto judged, leaves a level the person named or picked
    // by hand theirs: a go-ahead or thanks that kept it, written before EFR-15, or the app's as a resume before EFR-15
    // took it back. In a turn with no decision Auto was off: the app's level (the base /auto off puts back) is the app's.
    const theirs = (last?.by === 'named' || last?.by === 'manual') && last.level === level
    const kept = theirs && (next.by === 'rule' || (next.by === 'app' && e.turn !== undefined && judged.has(e.turn)))
    last = kept && last ? last : next
    if (e.applied !== undefined) ran = last
    setBy.set(level, last)
  }
  // A later level that never took (its turn started but did not run, so nothing was applied): the last applied level,
  // or with none applied the last entry that set the thread's level, says who chose it.
  const found = last?.level === t.effort ? last : ran ? (ran.level === t.effort ? ran : undefined) : t.effort ? setBy.get(t.effort) : undefined
  if (!found) return t
  if (found.by === 'jev' || found.by === 'haiku' || found.by === 'named') return { ...t, by: found.by }
  return found.by === 'manual' ? { ...t, by: 'manual', held: true } : t
}

/** The ids of the turns a rollout shows Codex started: each has a turn_context. */
function turnsIn(rollout: string): Set<string> {
  const ids = new Set<string>()
  for (const line of rollout.split('\n')) {
    if (!line.includes('"turn_context"')) continue
    try {
      const e = JSON.parse(line) as { type?: string; payload?: { turn_id?: string } }
      if (e.type === 'turn_context' && e.payload?.turn_id) ids.add(e.payload.turn_id)
    } catch {
      // A line cut short while Codex writes it: the others stand.
    }
  }
  return ids
}

/**
 * The level one turn ran at: the effort of the rollout's turn_context for that turn id (the last one, when Codex wrote
 * several). Codex writes null for a turn run at the model's default (nothing configured or sent): that is `fallback`.
 * undefined when the turn has none yet: an earlier turn's level is never taken for this one.
 */
export function turnEffort(rollout: string, turnId: string, fallback: AppliedLevel | null = null): AppliedLevel | null | undefined {
  let effort: AppliedLevel | null | undefined
  for (const line of rollout.split('\n')) {
    if (!line.includes('"turn_context"') || !line.includes(turnId)) continue
    try {
      const e = JSON.parse(line) as { type?: string; payload?: { turn_id?: string; effort?: string | null } }
      if (e.type === 'turn_context' && e.payload?.turn_id === turnId) effort = e.payload.effort ?? fallback
    } catch {
      // A line cut short while Codex writes it: the earlier one stands.
    }
  }
  return effort
}
