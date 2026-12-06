// The window clients' side of the effort judge (HCM-207): what a client that owns the input asks the core before each
// message, and what it tells the harness. The core says which level is right; this file says when the harness is told.
// Every harness here keeps a level once it is set (Codex for the thread's later turns, ACP agents for the session),
// so a level is sent only when it differs from the one in use, and a return to the base is sent as the level itself.
// Pure: no file, process or network here, so Node's type stripping runs it and the tests reach every branch.
import { contextFrom, EFFORTS, sentOn } from '../judge-core.ts'
import type { AppliedEvent, AppliedLevel, Decision, DecisionInput, Effort, Harness, JudgeSettings } from '../judge-core.ts'

/** The thread as the window client knows it. */
export type WindowThread = {
  harness: Harness
  id: string
  model: string
  /** The level in use, as the harness reports it (Codex's ultra included); null when it reports none. */
  effort: AppliedLevel | null
  /** Who set that level: 'app' when the session opened, 'manual' from /effort or another client. */
  by: AppliedEvent['by']
  /** What turning Auto off puts back: Codex's configured level (config/read), else the level the thread had when the
   * window client took it over (ACP: the session's level when it opened). */
  base: AppliedLevel | null
  /** Each model's levels, as the harness lists them (Codex: model/list; ACP: the effort option's choices). A model
   * not listed is not judged (HCM-217 decision 4). */
  levels: Record<string, readonly string[]>
  /** The last user message and the assistant's last reply, for the judge's context (the same as Claude Code's). */
  messages: { role: 'user' | 'assistant'; text: string }[]
  /** The level in use is one the person picked by hand that came back over a --resume or a refused set (EFR-15). Before
   * EFR-15 it came back as the app's and was kept as it is; it still is: Min stays out of it, and a go-ahead keeps it
   * rather than judging it as after a pick made in this run. Gone once anyone chooses a level (sent). */
  held?: boolean
  /** The level last seen in use, and who chose it, while the levels sent since have not been seen to take (EFR-15): a
   * turn that runs at it again (they never took, as when a hook stopped their turns) keeps that chooser (ranAt). Gone
   * once a turn shows the level it ran at. */
  prev?: { effort: AppliedLevel | null; by: AppliedEvent['by'] }
}

/** The core may judge only a thread on one of its five levels, on a model whose levels were checked. Ultra is kept. */
export function judgeable(t: WindowThread): boolean {
  return EFFORTS.includes(t.effort as Effort) && t.levels[t.model] !== undefined
}

/**
 * The core's input for one message typed into the window client. The model sent to the core is 'opus': Jev is not
 * told the model (no current_model, EFR-5), and Haiku's prompt reads it only to scale effort to a frontier model.
 */
export function inputFor(t: WindowThread, typed: string, settings: JudgeSettings, auto: boolean, turn?: string): DecisionInput {
  const effort = t.effort as Effort
  return {
    message: typed,
    typed,
    context: contextFrom(t.messages),
    current: { model: 'opus', effort },
    // A go-ahead keeps the level in use, but not a max a judge picked (EFR-13 案C); within Min and Max, so a Min of max keeps it.
    sessionEffort: effort === 'max' && (t.by === 'jev' || t.by === 'haiku') ? 'xhigh' : effort,
    settings: { ...settings, withModel: false },
    rules: auto && !typed.trimStart().startsWith('/'),
    bare: true,
    manual: t.by === 'manual' && !t.held,
    own: t.by === 'named' || !!t.held,
    harness: t.harness,
    session: t.id,
    ...(turn !== undefined ? { turn } : {}),
  }
}

/**
 * The level to send for this decision: only when it differs from the one in use and the model offers it. Nothing
 * otherwise: the message is sent all the same (Codex: turn/start without an effort field), with no extra request.
 */
export function override(t: WindowThread, d: Pick<Decision, 'effort'>): { effort?: Effort } {
  if (!d.effort || d.effort === t.effort) return {}
  if (!t.levels[t.model]?.includes(d.effort)) return {}
  return { effort: d.effort }
}

/**
 * What to send and who chose it. A level the model does not offer changes nothing and names nobody. A judge's max goes
 * to Fable 5.2 as xhigh, also with a Min of max; one only the person's settings raised to max stays (sentOn, EFR-13 案D). When no level of this message's
 * goes out (no judge answered, or the model does not offer the one judged), the level in use stays, but not a judge's
 * max: it goes down to xhigh, by rule (EFR-13 案C), unless the Min is max; nor a level under the Min: it goes up to the
 * Min, by rule (EFR-15), unless this message named a level (one the model does not offer): Min stays out of it.
 */
export function turnPlan(t: WindowThread, d: Pick<Decision, 'by' | 'effort' | 'verdict'>, floor: Effort = 'low'): { carry: { effort?: Effort }; by?: AppliedEvent['by'] } {
  const effort = d.effort && sentOn(t.model, d.effort, (d.by === 'jev' || d.by === 'haiku') && d.verdict?.effort === 'max')
  const carry = override(t, { effort })
  const by = carry.effort || (effort && effort === t.effort) ? chooser(d) : undefined
  if (by) return { carry, by }
  const drop = dropMax(t, floor)
  const fix = drop.effort ? drop : d.by === 'named' ? {} : upToMin(t, floor)
  return fix.effort ? { carry: fix, by: 'rule' } : { carry: {} }
}

/**
 * Where a level in use under the Min goes when no level of this message's goes out (EFR-15): the lowest level at or
 * above the Min the model offers, or its highest when it offers none (as a max goes to an agent without max, acp.ts
 * levelFor). A level the person picked or named stays, as it does past Min elsewhere.
 */
function upToMin(t: WindowThread, floor: Effort): { effort?: Effort } {
  const at = EFFORTS.indexOf(t.effort as Effort)
  if (at < 0 || at >= EFFORTS.indexOf(floor) || t.by === 'manual' || t.by === 'named') return {}
  const offered = EFFORTS.filter(e => t.levels[t.model]?.includes(e))
  const to = offered.find(e => EFFORTS.indexOf(e) >= EFFORTS.indexOf(floor)) ?? offered.at(-1)
  return to && EFFORTS.indexOf(to) > at ? { effort: to } : {}
}

/**
 * Where a judge's max goes when no judge chose it again (EFR-13 案C): xhigh, or, on a model that does not offer xhigh,
 * the highest level below max it offers; never under the Min (floor), so a Min of max keeps it. Nothing for any other
 * level, or when no such level is offered.
 */
function dropMax(t: WindowThread, floor: Effort): { effort?: Effort } {
  if (t.effort !== 'max' || (t.by !== 'jev' && t.by !== 'haiku')) return {}
  for (const effort of EFFORTS.slice(EFFORTS.indexOf(floor), EFFORTS.indexOf('max')).reverse()) {
    const o = override(t, { effort })
    if (o.effort) return o
  }
  return {}
}

/**
 * The thread after the harness said what level the turn ran at. A level other than the one sent is what runs now, the
 * app's; but when it is the level in use before the turn (the harness refused the set) and a judge chose that one, it
 * stays the judge's, so its max is lowered again on the next message (EFR-13 案C); one the person named stays theirs,
 * so it stays outside the Min (EFR-15). The same for the level last seen in use, when the levels sent since never took
 * (prev).
 */
export function ranAt(t: WindowThread, before: WindowThread, ran: AppliedLevel | null): WindowThread {
  // The level the turn ran at is seen in use: nothing sent waits to take any more (prev).
  const { prev, ...now } = t
  if (ran === t.effort) return prev ? now : t
  // The level in use before the turn, or the one last seen in use when the levels sent since never took (prev).
  const from = ran === before.effort ? before : ran === prev?.effort ? prev : undefined
  const kept = from && (from.by === 'jev' || from.by === 'haiku' || from.by === 'named')
  // One the person picked by hand is held, as it was kept before EFR-15 (see held).
  const held = from?.by === 'manual'
  return { ...sent(now, {}, from && (kept || held) ? from.by : 'app'), effort: ran, ...(held ? { held } : {}) }
}

/**
 * Turning Auto off puts the base back on the next message, by name (Codex's null resets nothing). A base the model
 * does not list is not sent either (Codex's base is the config's, and the model may have changed since).
 */
export function restore(t: WindowThread): { effort?: string } {
  return t.base && t.effort !== t.base && t.levels[t.model]?.includes(t.base) ? { effort: t.base } : {}
}

/**
 * Who chose the level after Auto off (restore): the app, when its base is in use; when the base could not be sent (none,
 * or one the model does not list), the level stays with whoever chose it, so a judge's max is still lowered once Auto
 * is back on (EFR-13 案C).
 */
export function restoredBy(t: WindowThread, carry: { effort?: string }): AppliedEvent['by'] | undefined {
  return carry.effort || t.effort === t.base ? 'app' : undefined
}

/** The window client's own commands. /effort <level> is the person's pick: it wins over the judge (decision 3). */
export function command(typed: string): { kind: 'effort'; level: string } | { kind: 'auto'; on: boolean } | { kind: 'quit' } | undefined {
  const m = typed.trim().match(/^\/(effort|auto|quit)\b\s*(\S*)\s*$/i)
  if (!m) return undefined
  const [, name, arg] = m
  if (name.toLowerCase() === 'quit') return { kind: 'quit' }
  if (name.toLowerCase() === 'auto' && /^(on|off)$/i.test(arg)) return { kind: 'auto', on: arg.toLowerCase() === 'on' }
  if (name.toLowerCase() === 'effort' && arg) return { kind: 'effort', level: arg.toLowerCase() }
  return undefined
}

/**
 * The thread after the harness took the message. by: who chose the level for this turn, also when it stayed the
 * same (a judged level that matches the thread's is the judge's pick from now on); none when nobody chose.
 */
export function sent(t: WindowThread, carried: { effort?: string }, by?: AppliedEvent['by']): WindowThread {
  const { held, ...rest } = t
  // A level sent, or anyone choosing one, ends a held level.
  const keeps = held && !carried.effort && !by ? { held } : {}
  // The level last seen in use stays the one to go back to until a turn shows what ran (ranAt).
  const moved = carried.effort && carried.effort !== t.effort ? { prev: t.prev ?? { effort: t.effort, by: t.by } } : {}
  return { ...rest, ...(carried.effort ? { effort: carried.effort } : {}), ...(by ? { by } : {}), ...keeps, ...moved }
}

/** Who a decision says chose the level, as the applied record names it; none when it chose nothing. */
export function chooser(d: Pick<Decision, 'by' | 'effort'>): AppliedEvent['by'] | undefined {
  return d.by === 'none' || !d.effort ? undefined : d.by
}

/**
 * The record of the level a turn ran at (Codex: turn_context.effort in the rollout; ACP: the option read back).
 * reverted: the client set the level and the turn ran at another one, with nobody changing it. Written only for a
 * turn whose level was seen.
 */
export function appliedEvent(t: WindowThread, seen: AppliedLevel | null, now: number, turn?: string): AppliedEvent {
  const reverted = t.by !== 'manual' && t.by !== 'app' && seen !== t.effort
  return {
    v: 1,
    harness: t.harness,
    session: t.id,
    ...(turn !== undefined ? { turn } : {}),
    at: Math.floor(now / 1000),
    applied: seen,
    by: reverted ? 'app' : t.by,
    ...(reverted ? { reverted: true } : {}),
  }
}

/**
 * The record of a level in use that no answered turn shows: one a turn left without an answer (a hook stopped it after
 * Codex took the level), or one another client set. Not a level that ran (the scorecard reads only decided and applied
 * records), but who chose the level in use, for a --resume to read (codex.ts resumedFrom).
 */
export function setEvent(t: WindowThread, seen: AppliedLevel | null, now: number, turn?: string): Omit<AppliedEvent, 'applied'> & { set: AppliedLevel | null } {
  const { applied, ...rest } = appliedEvent(t, seen, now, turn)
  return { ...rest, set: applied }
}

/** A message of the conversation kept for the context: the last user message and the last reply are all it reads. */
export function remember(t: WindowThread, role: 'user' | 'assistant', text: string): WindowThread {
  return { ...t, messages: [...t.messages, { role, text }].slice(-4) }
}
