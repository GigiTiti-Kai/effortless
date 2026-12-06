import { describe, expect, mock, test as baseTest } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { helperFloor, namedEffort, parsePhases, phaseOf, bareSkill, DEFAULT_PHASES, hotVisible, looksLikeRedo, REDO_STAY_PROMPTS, routeWorth, syncPlan, tipped, bounded, handoffEvidence, parseHandoffAnswer, withJevKey, parseVerdict, capped, resetLabel, HANDOFF_PROMPT, handoffMessage, withAttachments, endsOnQuestion, keepsEffort, benchGrade, benchReport, judgeFailure, contextFrom, readConfig, asSpent, cacheColor, cacheLabel, cacheClock, cacheSafe, cacheTtlOf, mostlyCached, isFollowUp, isThanks, lastNamed, parseJevAnswer, parseJevKey, jevFloor, jevRequest, leanedVerdict, savedText, forkOutcome, setupNext, setupBack, setupCounter, dashboardLines, flashColor, handoffGlowStep, weighted, handoffLook, isNewer, latestRelease, updateSnoozed, updateFailure, claudeCandidates, noClaudeHint, compactTranscript, judgeGlowSvg, judgeGlowAt, judgeBrightnessAt, JUDGE_RISE_MS, JUDGE_FADE_MS, JUDGE_STEP_MS, JUDGE_PIECE_MS } from '../hooks/register'
import { ART_COLUMNS, artFrame, artPixel, MOVING } from '../hooks/art'
import { isLight, lightHex, lightProps, setLight, setTheme, themedEls, themedSvg, tint, tintHex } from '../hooks/theme'
import { importsOf, moduleLinks, moduleOf, relPath, withTouch } from '../hooks/agents'
import { afterPrompt, currentStep, phaseAtTurnEnd, progressShare, progressShows, progressTitle, soundArgv, stepNumber, stepsFromTodos, withTaskCreated, withTaskUpdated } from '../hooks/progress'


// Most tests below were written for the footer's buttons: they run in the minimal look unless they name another.
// The dashboard's own tests pass { layout: 'default' }.
type Opts = Parameters<typeof baseTest>[1]
const minimal = (o?: Record<string, unknown>) => ({ ...(o ?? {}), options: { layout: 'minimal', ...((o?.options as object) ?? {}) } })
const test = ((name: string, a: unknown, b?: unknown) =>
  b === undefined
    ? baseTest(name, minimal() as Opts, a as never)
    : baseTest(name, minimal(a as Record<string, unknown>) as Opts, b as never)) as typeof baseTest

const BAND = {
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const USAGE = { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }

/** A TypeSafe System One reply: Jev's choice for effort and model, sure as given. */
const jevReply = (effort: string, sure = 0.9, model = 'opus') =>
  JSON.stringify({
    answers: { effort: { choice: effort, confidence: sure }, model: { choice: model, confidence: 0.8 } },
    usage: { input_tokens: 480, output_tokens: 54 },
  })

/** Haiku as the judge answers this reply, and counts how often it was asked. */
function judgeSays(on: On, text: string) {
  const asked: string[] = []
  on('model.complete', (_$, e) => {
    asked.push(e.prompt)
    return { value: { isAnswered: true as const, text, usage: USAGE } }
  })
  return asked
}

/** What sits beneath the plugins in a session: the prompt goes through, the status line takes text. */
function engine(on: On, env: Record<string, string> = {}, sessionModel = 'claude-opus-5-5', said: { role: string; text: string }[] = [], store = true) {
  if (store) mock.store(on)
  mock.env(on, { EFFORTLESS_MODEL_UI: '1', ...env })
  on('prompt.submit', (_$, e) => ({ text: e.text }))
  on('ui.status', () => ({ value: undefined }))
  on('session.messages', () => ({ value: said }) as never)
  on('session.model', () => ({ value: sessionModel }))
  on('command.list', () => ({ value: [{ name: 'model' }, { name: 'effort' }, { name: 'session-handoff', source: 'user' }, { name: 'brainstorming', source: 'plugin', plugin: 'superpowers' }] as never }))
}

/** Records the slash commands the mod runs, as the person's own /model and /effort. */
function recordCommands(on: On) {
  const ran: string[] = []
  on('command.run', (_$, e) => {
    ran.push(`/${e.command} ${e.args}`)
    return { text: 'ok' }
  })
  return ran
}

/** Records the model and effort each main-conversation request was sent with. */
function recordSteps(on: On) {
  const sent: { model: string; effort: unknown }[] = []
  on('turn.step', async function* (_$, e) {
    sent.push({ model: e.model, effort: e.effort })
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
  })
  return sent
}

/** One main-loop request, the engine sending `effort` as its own setting (high unless /effort set another). */
async function step($: Engine, effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max' = 'high') {
  const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort, messageCount: 1 })
  for await (const _ of stream) {
    // drain
  }
}

/** The desktop footer: one Auto button, and the effort in use beside it. */
const FOOTER = { plugin: 'effortless', surface: 'desktop', component: 'SessionMode', props: { modes: [] } } as never

/** The band above the prompt on desktop: it draws nothing (only the terminal has rows there). */
const DESK_BAND = { plugin: 'effortless', surface: 'desktop', ...BAND } as never

/** The app owns the drawing when the plugin leaves this slot empty. */
async function appOwnsDrawing($: Engine, at: never) {
  const ui = await $.ui.mount(at)
  try {
    const tree = await ui.drawn() as { type?: string } | null
    expect(tree?.type).toBe('engine')
  } finally {
    await ui.unmount()
  }
}

function fixturePath(path: string): string {
  return path.replaceAll('\\', '/').replace(/^[A-Za-z]:(?=\/)/, '')
}

async function drawn(ui: { drawn: () => Promise<unknown> }): Promise<string> {
  return JSON.stringify(await ui.drawn())
}

/**
 * The band's buttons take clicks: the app draws anything in the flow under an absolutely placed art layer, so the
 * layer holding them must itself be absolute and come after the art.
 */
async function clickable(ui: { drawn: () => Promise<unknown> }, layer: string) {
  const find = (node: unknown): Record<string, unknown> | undefined => {
    if (!node || typeof node !== 'object') return undefined
    const n = node as Record<string, unknown>
    const props = (n.props ?? {}) as Record<string, unknown>
    if (n.key === layer || props.key === layer) return n
    for (const value of Object.values(n)) {
      const hit = Array.isArray(value) ? value.map(find).find(Boolean) : find(value)
      if (hit) return hit
    }
    return undefined
  }
  const node = find(await ui.drawn())
  expect(node).toBeDefined()
  const props = ((node as Record<string, unknown>).props ?? node) as Record<string, unknown>
  expect(props.position).toBe('absolute')
}

describe('auto', () => {
  test('with the cheaper model off, effort follows the judge and the model stays the one in use', { options: { modelAuto: 'off' } } as never, async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple question"}')
    const sent = recordSteps(on)

    await $.prompt.submit({ text: 'vad heter mappen?', wait: false, origin: { kind: 'composer' } })
    await step($)

    expect(sent[0]).toEqual({ model: 'claude-opus-5-5', effort: 'low' })
  })

  test('Auto switched off: the app effort goes out, not the pick the judge made while Auto was on', async ($, on) => {
    engine(on)
    on('model.complete', () => ({ value: { isAnswered: true as const, text: '{"model":"opus","effort":"low","why":"tiny"}', usage: USAGE } }))
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($, 'xhigh')
    expect(sent[0].effort).toBe('low')
    // Auto off, the app still on Extra (no change the mod could see): Extra goes out, not the judge's old low.
    await $.command.run({ command: 'effortless', args: 'auto' })
    await step($, 'xhigh')
    expect(sent[1].effort).toBe('xhigh')
    await $.prompt.submit({ text: 'now plan the whole architecture', wait: false, origin: { kind: 'composer' } })
    await step($, 'xhigh')
    expect(sent[2].effort).toBe('xhigh')
  })

  test('the effort that went out and who set it are written for the status line, only when they change', async ($, on) => {
    engine(on, { HOME: '/h' })
    on('session.id', () => ({ value: 'sess-1' }) as never)
    const written: { path: string; text: string }[] = []
    let failWrite = false
    on('fs.write', (_$, e) => {
      if (failWrite) throw new Error('read-only')
      written.push({ path: e.path, text: e.text })
      return { value: undefined } as never
    })
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    const sent = recordSteps(on)
    const applied = () => written.filter(w => w.path === '/h/.claude/effortless-applied-sess-1.json').map(w => JSON.parse(w.text))
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(applied()).toEqual([{ session_id: 'sess-1', effort: 'low', auto: true, by: 'haiku', said: 'low', at: expect.any(Number) }])
    // The same level and setter again: nothing new is written.
    await step($)
    expect(applied().length).toBe(1)
    // The person sets the effort in the app: theirs, not Auto's.
    await step($, 'medium')
    expect(applied()[1]).toMatchObject({ effort: 'medium', auto: false, by: 'manual' })
    // A file that cannot be written never stops the request.
    failWrite = true
    await step($, 'xhigh')
    expect(sent.at(-1)?.effort).toBe('xhigh')
    expect(applied().length).toBe(2)
  })

  // EFR-13: every decision is kept, one JSON line in a file of this load's own per day, for judge-core's scorecard.
  const DECISIONS = '/h/.local/state/effortless/claude-code'
  /** A home with these files in it, the chat on `model`; `broken.write` makes the log's writes throw, `broken.removeHangs`
   * makes removing a file never end; `stored`: what the store already holds. */
  const decisionLog = (on: On, files: Record<string, string>, broken: { write: boolean; removeHangs?: boolean } = { write: false }, model = 'claude-opus-5-5', stored?: Record<string, unknown>) => {
    engine(on, { HOME: '/h' }, model, [], !stored)
    if (stored) {
      const store = new Map(Object.entries(stored))
      on('store.get', (_$, e) => ({ value: store.get(e.key) ?? null }) as never)
      on('store.set', (_$, e) => {
        store.set(e.key, e.value)
        return { value: undefined } as never
      })
    }
    on('session.id', () => ({ value: 'sess-1' }) as never)
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('fs.write', (_$, e) => {
      if (broken.write && e.path.startsWith(DECISIONS)) throw new Error('read-only')
      files[e.path] = e.text
      return { value: undefined } as never
    })
    on('fs.rename', (_$, e) => {
      files[e.to] = files[e.from] ?? ''
      delete files[e.from]
      return { value: undefined } as never
    })
    on('fs.list', (_$, e) => ({
      value: Object.keys(files).filter(p => p.startsWith(`${e.path}/`)).map(p => ({ name: p.slice(e.path.length + 1), kind: 'file', size: 1, mtimeMs: 0, isLink: false })),
    }) as never)
    on('fs.remove', (_$, e) => {
      if (broken.removeHangs) return new Promise(() => undefined) as never
      delete files[e.path]
      return { value: undefined } as never
    })
    return recordSteps(on)
  }
  /** The lines in today's log files of chat sess-1, once `n` have landed (the prompt does not wait for the write). */
  const logged = async (files: Record<string, string>, n: number) => {
    const today = `${DECISIONS}/${new Date().toISOString().slice(0, 10)}-sess-1-`
    const lines = () =>
      Object.keys(files)
        .filter(p => p.startsWith(today) && p.endsWith('.jsonl'))
        .flatMap(p => (files[p] ?? '').split('\n').filter(Boolean))
        .map(l => JSON.parse(l))
    for (let i = 0; i < 20 && lines().length < n; i++) await new Promise(r => setTimeout(r, 10))
    return lines()
  }
  const START = { cwd: '.', surface: 'terminal', isInteractive: true } as never

  test('each decision is written to this load\'s file for the day: levels, odds and time, never the message', async ($, on) => {
    const files: Record<string, string> = {}
    decisionLog(on, files)
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny","sure":0.8}')
    await $.session.start(START)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    await $.prompt.submit({ text: 'thanks', wait: false, origin: { kind: 'composer' } })
    await step($)
    const lines = await logged(files, 2)
    expect(lines).toEqual([
      expect.objectContaining({ v: 1, harness: 'claude-code', session: 'sess-1', decided: 'low', by: 'haiku', auto: true, at: expect.any(Number) }),
      expect.objectContaining({ decided: 'low', by: 'rule', auto: true }),
    ])
    expect(lines[0].judge).toMatchObject({ haiku: { effort: 'low', sure: 0.8 }, leaned: 'low', bounded: 'low', capped: 'low' })
    const written = Object.keys(files).filter(p => p.startsWith(DECISIONS))
    // One file, written whole beside it and moved over it: no copy is left behind.
    expect(written).toEqual([expect.stringMatching(/\/\d{4}-\d{2}-\d{2}-sess-1-\d+\.jsonl$/)])
    expect(files[written[0] ?? '']).not.toContain('rename')
  })

  test('a log write that fails stops nothing, and its line goes out with the next write', async ($, on) => {
    const files: Record<string, string> = {}
    const broken = { write: true }
    const sent = decisionLog(on, files, broken)
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    await $.session.start(START)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(sent.at(-1)?.effort).toBe('low')
    expect(Object.keys(files).filter(p => p.startsWith(DECISIONS))).toEqual([])
    broken.write = false
    await $.prompt.submit({ text: 'thanks', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect((await logged(files, 2)).map(l => l.by)).toEqual(['haiku', 'rule'])
  })

  // /reload-plugins loads the module again with no session start (see afterLoad).
  test('after a reload with no session start, decisions are still written under the whole chat id', async ($, on) => {
    const files: Record<string, string> = {}
    decisionLog(on, files)
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(await logged(files, 1)).toEqual([expect.objectContaining({ session: 'sess-1', decided: 'low', by: 'haiku' })])
  })

  test('a Haiku chat writes no decision: it runs at no effort', async ($, on) => {
    const files: Record<string, string> = {}
    decisionLog(on, files, { write: false }, 'claude-haiku-5-5')
    judgeSays(on, '{"model":"haiku","effort":"low","why":"tiny"}')
    await $.session.start(START)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await $.prompt.submit({ text: 'thanks', wait: false, origin: { kind: 'composer' } })
    await new Promise(r => setTimeout(r, 100))
    expect(Object.keys(files).filter(p => p.startsWith(DECISIONS))).toEqual([])
  })

  test('Auto on for the model alone writes no decision: no effort was chosen', async ($, on) => {
    const files: Record<string, string> = {}
    decisionLog(on, files, { write: false }, 'claude-opus-5-5', { isAuto: false, isAutoModel: true })
    const asked = judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    await $.session.start(START)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    await new Promise(r => setTimeout(r, 100))
    // The judge was asked (for the model), and nothing was logged.
    expect(asked.length).toBe(1)
    expect(Object.keys(files).filter(p => p.startsWith(DECISIONS))).toEqual([])
  })

  test('a message typed mid-turn that starts its own turn and needs the judge: the judged level goes out and is logged', async ($, on) => {
    const files: Record<string, string> = {}
    const sent = decisionLog(on, files)
    const asked = judgeSays(on, '{"model":"opus","effort":"high","why":"x"}')
    on('turn.complete', () => ({ text: '' }) as never)
    const stepIn = async (turnId: string) => {
      for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1 })) {
        // drain
      }
    }
    await $.session.start(START)
    await $.prompt.submit({ text: 'thanks', wait: false, origin: { kind: 'composer' } })
    await stepIn('t1')
    await $.prompt.submit({ text: 'also split the parser into two files', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    // The typed message runs as t2: no prompt.submit starts it, so it is decided at t2's first request.
    await stepIn('t2')
    expect(asked.length).toBe(1)
    expect(sent.map(s => s.effort)).toEqual(['low', 'high'])
    expect((await logged(files, 2)).map(l => [l.by, l.decided])).toEqual([['rule', 'low'], ['haiku', 'high']])
  })

  test('files of the log older than 90 days are removed, and nothing else in the folder', async ($, on) => {
    const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10)
    const files: Record<string, string> = {
      [`${DECISIONS}/${day(120)}-sess-0-1796000000000.jsonl`]: '{}\n',
      [`${DECISIONS}/${day(120)}-sess-0-1796000000001.jsonl.tmp`]: '{}\n',
      [`${DECISIONS}/${day(30)}-sess-0-1796000000000.jsonl`]: '{}\n',
      // Not names the log gives (no load time): someone else's, kept whatever their date.
      [`${DECISIONS}/${day(120)}-backup.jsonl`]: '{}\n',
      [`${DECISIONS}/${day(120)}-notes.txt`]: 'mine',
      [`${DECISIONS}/old-${day(120)}-sess-0-1796000000000.jsonl`]: '{}\n',
    }
    decisionLog(on, files)
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    await $.session.start(START)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(await logged(files, 1)).toHaveLength(1)
    const kept = [
      `${DECISIONS}/${day(120)}-backup.jsonl`,
      `${DECISIONS}/${day(120)}-notes.txt`,
      `${DECISIONS}/${day(30)}-sess-0-1796000000000.jsonl`,
      `${DECISIONS}/old-${day(120)}-sess-0-1796000000000.jsonl`,
    ].sort()
    const left = () => Object.keys(files).filter(p => p.startsWith(DECISIONS) && !p.includes('-sess-1-')).sort()
    // The sweep runs after the write, so it may still be going.
    for (let i = 0; i < 20 && left().length > kept.length; i++) await new Promise(r => setTimeout(r, 10))
    expect(left()).toEqual(kept)
  })

  test('a sweep still removing old files does not hold back the line: a short run ends with its decision on disk', async ($, on) => {
    const old = new Date(Date.now() - 120 * 86_400_000).toISOString().slice(0, 10)
    const files: Record<string, string> = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [`${DECISIONS}/${old}-sess-0-${1796000000000 + i}.jsonl`, '{}\n']),
    )
    decisionLog(on, files, { write: false, removeHangs: true })
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    await $.session.start(START)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect((await logged(files, 1)).map(l => [l.by, l.decided])).toEqual([['haiku', 'low']])
  })

  // EFR-11, measured on 2.1.330: a chat reopened in a new process (`claude --resume` after its process died mid-turn)
  // starts with the app's "Continue from where you left off.", which nobody typed. The new load had no pick, so the
  // whole turn went out at the app's effort (medium) instead of the level the chat was on.
  // `stored`: what the store holds from an earlier process (the new one has not read it yet). `hold`: the first read of
  // the saved settings (session.start's) waits for release(), as a slow store does. `failAt`: which reads of the saved
  // settings (counted from 1) fail, as a store that is briefly busy does.
  const reopened = (on: On, last: object | null, stored: Record<string, unknown> = {}, model?: string, o: { hold?: boolean; failAt?: number[] } = {}) => {
    engine(on, { HOME: '/h' }, model, undefined, false)
    const store = new Map(Object.entries(stored))
    let release = () => {}
    const held = o.hold ? new Promise<void>(r => (release = r)) : null
    let reads = 0
    on('store.get', async (_$, e) => {
      if (e.key === 'savedSettings') {
        reads++
        if (held && reads === 1) await held
        if (o.failAt?.includes(reads)) throw new Error('store busy')
      }
      return { value: store.get(e.key) ?? null } as never
    })
    on('store.set', (_$, e) => {
      store.set(e.key, e.value)
      return { value: undefined } as never
    })
    on('session.id', () => ({ value: 'sess-r' }) as never)
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('fs.read', (_$, e) => {
      if (e.path === '/h/.claude/effortless-applied-sess-r.json' && last) return { value: JSON.stringify(last) + '\n' } as never
      throw new Error('ENOENT')
    })
    const written: string[] = []
    on('fs.write', (_$, e) => {
      if (e.path === '/h/.claude/effortless-applied-sess-r.json') written.push(e.text)
      return { value: undefined } as never
    })
    return { sent: recordSteps(on), applied: () => written.map(w => JSON.parse(w)), release: () => release() }
  }
  const LAST_MAX = { session_id: 'sess-r', effort: 'max', auto: true, by: 'jev', at: 1 }

  test('a chat reopened in a new process: its first turn, nobody typing, goes out at the level the chat was on', async ($, on) => {
    const { sent, applied } = reopened(on, { ...LAST_MAX, effort: 'high' })
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await step($, 'medium')
    await step($, 'medium')
    expect(sent.map(s => s.effort)).toEqual(['high', 'high'])
    expect(applied().at(-1)).toMatchObject({ effort: 'high', auto: true, by: 'jev' })
  })

  test("a chat reopened in a new process: a judge's max comes back as xhigh on Fable 5.2 (EFR-13 案C and 案D)", async ($, on) => {
    const { sent, applied } = reopened(on, LAST_MAX, {}, 'claude-fable-5-2')
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for (const index of [0, 1]) {
      for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
        // drain
      }
    }
    expect(sent.map(s => s.effort)).toEqual(['xhigh', 'xhigh'])
    expect(applied().at(-1)).toMatchObject({ effort: 'xhigh', auto: true, by: 'rule' })
  })

  test("a chat reopened in a new process: a judge's max comes back as xhigh on Opus too", async ($, on) => {
    const { sent } = reopened(on, LAST_MAX)
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await step($, 'medium')
    expect(sent[0].effort).toBe('xhigh')
  })

  test("a chat reopened in a new process: a judge's max comes back as xhigh when the continue is a prompt nobody typed", async ($, on) => {
    const { sent } = reopened(on, LAST_MAX)
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await $.prompt.submit({ text: 'Continue from where you left off.', wait: false, origin: { kind: 'auto_continuation' } as never })
    await step($, 'medium')
    expect(sent[0].effort).toBe('xhigh')
  })

  test('a chat reopened in a new process: the same when the continue comes through as a prompt nobody typed', async ($, on) => {
    // A named level comes back outside a Min of max (EFR-15).
    const { sent } = reopened(on, { ...LAST_MAX, effort: 'high', by: 'named', auto: false }, { savedSettings: { effortFloor: 'max' } })
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await $.prompt.submit({ text: 'Continue from where you left off.', wait: false, origin: { kind: 'auto_continuation' } as never })
    await step($, 'medium')
    expect(sent[0].effort).toBe('high')
  })

  test('a chat reopened in a new process: a typed first prompt is judged as before', async ($, on) => {
    const { sent } = reopened(on, LAST_MAX)
    judgeSays(on, '{"model":"opus","effort":"low","why":"tiny"}')
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await $.prompt.submit({ text: 'rename this one variable for me', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    expect(sent[0].effort).toBe('low')
  })

  test('a chat reopened in a new process: Auto stored off is honoured even when the first request comes before session.start', async ($, on) => {
    const { sent } = reopened(on, LAST_MAX, { isAuto: false })
    await step($, 'medium')
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    expect(sent[0].effort).toBe('medium')
  })

  test('a chat reopened in a new process: an Auto level comes back within Max', { options: { effortCeiling: 'medium' } } as never, async ($, on) => {
    const { sent } = reopened(on, LAST_MAX)
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await step($, 'low')
    expect(sent[0].effort).toBe('medium')
  })

  test('a chat reopened in a new process: a Max saved in the settings panel holds before session.start has read it', async ($, on) => {
    const { sent } = reopened(on, LAST_MAX, { savedSettings: { effortCeiling: 'high' } })
    await step($, 'low')
    expect(sent[0].effort).toBe('high')
  })

  test("a chat reopened in a new process: a Min of max saved in the settings panel keeps a judge's max before session.start", async ($, on) => {
    const { sent } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } })
    await step($, 'medium')
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Opus: a Min of max saved in the settings panel holds while session.start is still reading it", async ($, on) => {
    const { sent, release } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-opus-5-5', { hold: true })
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Fable 5.2: a Min of max saved in the settings panel holds while session.start is still reading it", async ($, on) => {
    const { sent, release } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2', { hold: true })
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Opus: a Min of max holds when the first request's read of it fails and a later one gets it", async ($, on) => {
    // Reads: 1 session.start's (held), 2 the first request's (fails), 3 lastApplied's (gets it).
    const { sent, release } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-opus-5-5', { hold: true, failAt: [2] })
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Fable 5.2: a Min of max holds when the first request's read of it fails and a later one gets it", async ($, on) => {
    // Reads: 1 session.start's (held), 2 the first request's (fails), 3 lastApplied's (gets it).
    const { sent, release } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2', { hold: true, failAt: [2] })
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Opus: when no read of the saved settings succeeds before the first request, the judge's max is not lowered (Min unknown)", async ($, on) => {
    // Reads: 1 session.start's (held), 2 the first request's and 3 lastApplied's (both fail).
    const { sent, release } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-opus-5-5', { hold: true, failAt: [2, 3] })
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Fable 5.2: when no read of the saved settings succeeds before the first request, the judge's max is not lowered (Min unknown)", async ($, on) => {
    // Reads: 1 session.start's (held), 2 the first request's and 3 lastApplied's (both fail).
    const { sent, release } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2', { hold: true, failAt: [2, 3] })
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a request other than the chat's first reads the saved settings while no read has succeeded: a fork on Fable 5.2 after a judge's max runs at xhigh", { options: { helpers: 'on' } } as never, async ($, on) => {
    // Reads: 1 session.start's, 2 the judge's, 3 the first request's (all fail), 4 the fork's (gets them: no Min saved).
    const { sent } = reopened(on, null, {}, 'claude-opus-5-5', { failAt: [1, 2, 3] })
    mock.clock(on)
    judgeSays(on, '{"model":"opus","effort":"max","why":"audit"}')
    on('agent.spawn', () => ({ agentId: 'fk', model: 'claude-fable-5-2' }) as never)
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await $.prompt.submit({ text: 'audit the payment code on your own', wait: false, origin: { kind: 'composer' } } as never)
    await step($, 'medium')
    await $.agent.spawn({ prompt: 'check the refunds too', description: 'refunds', subagentType: 'fork', fork: true } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1, agentId: 'fk' } as never)) {
      // drain
    }
    expect(sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max', 'claude-fable-5-2 xhigh'])
  })

  test("a message typed while session.start is still reading the saved settings is judged within them: a Min of max", async ($, on) => {
    const { sent, release } = reopened(on, null, { savedSettings: { effortFloor: 'max' } }, 'claude-opus-5-5', { hold: true })
    mock.clock(on)
    judgeSays(on, '{"model":"opus","effort":"medium","why":"x"}')
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await $.prompt.submit({ text: 'rename the helper in utils', wait: false, origin: { kind: 'composer' } } as never)
    await step($, 'medium')
    release()
    await starting
    expect(sent[0].effort).toBe('max')
  })

  test("a message typed while session.start is still reading the saved settings is judged within them: a Max of high", async ($, on) => {
    const { sent, release } = reopened(on, null, { savedSettings: { effortCeiling: 'high' } }, 'claude-opus-5-5', { hold: true })
    mock.clock(on)
    judgeSays(on, '{"model":"opus","effort":"max","why":"x"}')
    const starting = $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await $.prompt.submit({ text: 'rename the helper in utils', wait: false, origin: { kind: 'composer' } } as never)
    await step($, 'medium')
    release()
    await starting
    expect(sent[0].effort).toBe('high')
  })

  test("a chat reopened in a new process: when session.start's read of the saved settings fails, the first request reads them, and a Min of max holds", async ($, on) => {
    const { sent } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, undefined, { failAt: [1] })
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await step($, 'medium')
    expect(sent[0].effort).toBe('max')
  })


  test("on Fable 5.2 with a Min of max, the applied file keeps what the judge itself answered beside the xhigh that went out", async ($, on) => {
    const { applied } = reopened(on, null, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2')
    mock.clock(on)
    judgeSays(on, '{"model":"opus","effort":"max","why":"audit"}')
    await $.prompt.submit({ text: 'audit the payment code on your own', wait: false, origin: { kind: 'composer' } } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    expect(applied().at(-1)).toEqual({ session_id: 'sess-r', effort: 'xhigh', auto: true, by: 'haiku', said: 'max', at: expect.any(Number) })
  })

  test("a chat reopened in a new process on Fable 5.2 with a Min of max: a max the judge answered (sent as xhigh) comes back as xhigh, not max", async ($, on) => {
    const { sent } = reopened(on, { session_id: 'sess-r', effort: 'xhigh', auto: true, by: 'jev', said: 'max', at: 1 }, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2')
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    expect(sent[0].effort).toBe('xhigh')
  })

  test("a chat reopened on Fable 5.2 with a Min of max after a judge's max went out on Opus: it comes back as xhigh", async ($, on) => {
    const { sent } = reopened(on, { ...LAST_MAX, said: 'max' }, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2')
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    expect(sent[0].effort).toBe('xhigh')
  })

  test("a chat reopened on Fable 5.2 with a Min of max: a max the Min made from the judge's high comes back as max", async ($, on) => {
    const { sent } = reopened(on, { ...LAST_MAX, said: 'high' }, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2')
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    expect(sent[0].effort).toBe('max')
  })

  test("a chat reopened in a new process on Fable 5.2: a Min of max saved in the settings panel keeps the judge's max before session.start", async ($, on) => {
    const { sent } = reopened(on, LAST_MAX, { savedSettings: { effortFloor: 'max' } }, 'claude-fable-5-2')
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
      // drain
    }
    expect(sent[0].effort).toBe('max')
  })

  test('a chat reopened in a new process: a named level runs past Max', { options: { effortCeiling: 'medium' } } as never, async ($, on) => {
    const { sent } = reopened(on, { ...LAST_MAX, by: 'named', auto: false })
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await step($, 'low')
    expect(sent[0].effort).toBe('max')
  })

  test('a chat reopened in a new process: a level the app or a skill set is not carried', async ($, on) => {
    const { sent } = reopened(on, { ...LAST_MAX, effort: 'high', by: 'app', auto: false })
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
    await step($, 'medium')
    expect(sent[0].effort).toBe('medium')
  })

  test('routeWorth: a switch to a cold model pays only when it still comes out cheaper', () => {
    const big = 100_000
    // Opus chat, cache warm: a cold Sonnet writes the whole chat and costs more; a warm Sonnet is far cheaper.
    expect(routeWorth('sonnet', 'opus', big, { to: false, inUse: true })).toBe(false)
    expect(routeWorth('sonnet', 'opus', big, { to: true, inUse: true })).toBe(true)
    // A cold Haiku writes the whole chat (a third of the price, 1.25 times) against a warm Opus read (twice the price, a tenth): still more.
    expect(routeWorth('haiku', 'opus', big, { to: false, inUse: true })).toBe(false)
    expect(routeWorth('haiku', 'opus', big, { to: true, inUse: true })).toBe(true)
    // The chat's own cache gone cold: staying would write it all again on Opus, so Sonnet wins even cold.
    expect(routeWorth('sonnet', 'opus', big, { to: false, inUse: false })).toBe(true)
    // No context size known: route as before.
    expect(routeWorth('sonnet', 'opus', 0, { to: false, inUse: true })).toBe(true)
  })

  test('a prompt the judge calls simple runs on Haiku 5.5; the next hard one is back on the chat model', { options: { modelAuto: 'on' } } as never, async ($, on) => {
    engine(on, { HOME: '/h' })
    let verdict = '{"model":"haiku","effort":"low","why":"simple question"}'
    on('model.complete', () => ({ value: { isAnswered: true as const, text: verdict, usage: USAGE } }))
    const sent = recordSteps(on)
    on('session.id', () => ({ value: 's3' }) as never)
    const applied: string[] = []
    on('fs.write', (_$, e) => {
      if (e.path.endsWith('effortless-applied-s3.json')) applied.push(e.text)
      return { value: undefined } as never
    })
    await $.prompt.submit({ text: 'vad heter mappen?', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(sent[0]).toEqual({ model: 'claude-haiku-5-5', effort: 'low' })
    // Haiku takes no effort: the status line state says none.
    expect(JSON.parse(applied.at(-1)!)).toMatchObject({ effort: null, auto: true, by: 'haiku' })
    verdict ='{"model":"opus","effort":"high","why":"big refactor"}'
    await $.prompt.submit({ text: 'refactor the whole auth layer', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(sent[1]).toEqual({ model: 'claude-opus-5-5', effort: 'high' })
  })

  test('a typed skill is judged like a prompt (told what it is); the app\'s own commands are not', { options: { modelAuto: 'on' } } as never, async ($, on) => {
    engine(on)
    const asked: string[] = []
    on('model.complete', (_$, e) => {
      asked.push(String((e as { prompt?: string }).prompt ?? ''))
      return { value: { isAnswered: true as const, text: '{"model":"haiku","effort":"low","why":"small job"}', usage: USAGE } }
    })
    const sent = recordSteps(on)
    // /session-handoff is a user skill (see engine's command list): judged, even though it is short enough to look like a follow-up.
    await $.prompt.submit({ text: '/session-handoff', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(asked.length).toBe(1)
    expect(asked[0]).toContain('slash command that runs a skill')
    expect(sent[0].model).toBe('claude-haiku-5-5')
    // /model is the app's own: never judged.
    await $.prompt.submit({ text: '/model', wait: false, origin: { kind: 'composer' } })
    expect(asked.length).toBe(1)
  })

  test('the judge never moves a prompt to a dearer model than the chat model, nor to Fable', async ($, on) => {
    engine(on, {}, 'claude-sonnet-5-5')
    judgeSays(on, '{"model":"opus","effort":"high","why":"hard"}')
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'debug this race condition', wait: false, origin: { kind: 'composer' } })
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-sonnet-5-5', effort: 'high', messageCount: 1 })) {
      // drain
    }
    expect(sent[0].model).toBe('claude-sonnet-5-5')
  })

  test('a reply that is not a verdict leaves the session as it is', async ($, on) => {
    engine(on)
    judgeSays(on, 'I think sonnet')
    const sent = recordSteps(on)

    await $.prompt.submit({ text: 'fixa buggen', wait: false, origin: { kind: 'composer' } })
    await step($)

    expect(sent[0]).toEqual({ model: 'claude-opus-5-5', effort: 'high' })
  })

  test('Jev on TypeSafe decides when TYPESAFE_API_KEY is set, with typed questions, and Haiku is not asked', { options: { judge: 'auto' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"haiku","effort":"low","why":"x"}')
    const calls: { url: string; auth?: string; body: Record<string, any> }[] = []
    on('http.fetch', (_$, e) => {
      calls.push({
        url: e.url,
        auth: (e.init?.headers as Record<string, string> | undefined)?.authorization,
        body: JSON.parse(String(e.init?.body)),
      })
      return { value: { status: 200, ok: true, headers: {}, text: jevReply('max') } }
    })
    const sent = recordSteps(on)

    await $.prompt.submit({ text: 'designa om hela relayn', wait: false, origin: { kind: 'composer' } })
    await step($)

    expect(calls.length).toBe(1)
    expect(calls[0].url).toBe('https://api.typesafe.ai/v1/systemone')
    expect(calls[0].auth).toBe('Bearer k')
    expect(calls[0].body.model).toBe('jev-latest')
    expect(calls[0].body.state.next_message).toBe('designa om hela relayn')
    expect(calls[0].body.questions.effort.type).toBe('choice')
    expect(Object.keys(calls[0].body.questions.effort.criteria)).toEqual(['low', 'medium', 'high', 'xhigh', 'max'])
    expect(asked.length).toBe(0)
    expect(sent[0]).toEqual({ model: 'claude-opus-5-5', effort: 'max' })
  })

  test('with the jev judge picked, the TypeSafe key is read from ~/.config/jev/.env when the environment has none', { options: { judge: 'jev' } } as never, async ($, on) => {
    const home = '/fixture-home'
    engine(on, { HOME: home })
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"haiku","effort":"low","why":"x"}')
    const read: string[] = []
    on('fs.read', (_$, e) => {
      read.push(e.path)
      return { value: 'OTHER=1\nTYPESAFE_API_KEY="from-file"\n' } as never
    })
    const auth: (string | undefined)[] = []
    on('http.fetch', (_$, e) => {
      auth.push((e.init?.headers as Record<string, string> | undefined)?.authorization)
      return { value: { status: 200, ok: true, headers: {}, text: jevReply('high') } }
    })
    await $.prompt.submit({ text: 'hard task', wait: false, origin: { kind: 'composer' } })
    expect(read.map(fixturePath)).toEqual([`${home}/.config/jev/.env`])
    expect(auth).toEqual(['Bearer from-file'])
    expect(asked.length).toBe(0)
  })

  test('slash commands are not judged', async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"opus","effort":"max","why":"x"}')

    await $.prompt.submit({ text: '/clear', wait: false, origin: { kind: 'composer' } })

    expect(asked.length).toBe(0)
  })
})

describe('manual effort', () => {
  test("the app's own Effort control wins over Auto and turns it off", async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"opus","effort":"high","why":"hard"}')
    const sent = recordSteps(on)
    const drain = async (index: number, effort: 'low' | 'medium' | 'high') => {
      for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-opus-5-5', effort, messageCount: 1 })) {
        // drain
      }
    }

    await $.prompt.submit({ text: 'hard task', wait: false, origin: { kind: 'composer' } })
    await drain(0, 'medium')
    expect(sent[0].effort).toBe('high')

    // The person picks Low in the app between two requests.
    await drain(1, 'low')
    expect(sent[1].effort).toBe('low')
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    expect((await ui.find({ key: 'auto' }))?.text).toContain('Auto off')
    await ui.unmount()

    await drain(2, 'low')
    expect(sent[2].effort).toBe('low')
  })
})

describe('model in use', () => {
  test('a switch in the app moves the band, and effort applies to the new model at once', { options: { modelAuto: 'off' } } as never, async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"kort"}')
    const sent = recordSteps(on)
    mock.clock(on)
    on('classic.PostModelSwitch', () => ({}) as never)
    const switchTo = (from: string, to: string) =>
      $.classic.PostModelSwitch({ from_model: from, to_model: to, requested_model: null, source: 'picker', context_tokens: 0 } as never)

    await switchTo('claude-opus-5-5', 'claude-haiku-5-5')
    await $.prompt.submit({ text: 'rename x to count in utils', wait: false, origin: { kind: 'composer' } })
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await ui.redraw()
    expect((await ui.find({ key: 'm-haiku' }))?.text).toContain('Haiku')

    // The person picks Opus in the app.
    await switchTo('claude-haiku-5-5', 'claude-opus-5-5')
    await ui.redraw()
    expect((await ui.find({ key: 'm-opus' }))?.text).toContain('Opus')

    await step($, 'medium')
    expect(sent[0]).toEqual({ model: 'claude-opus-5-5', effort: 'low' })
    await ui.unmount()
  })
})

describe('two autos', () => {
  test('Auto for model starts off: effort follows the judge and no model is suggested', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"simple"}')
    const ran = recordCommands(on)
    const sent = recordSteps(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    expect((await ui.find({ key: 'auto' }))?.text).toContain('Auto on')
    expect((await ui.find({ key: 'auto-model' }))?.text).toContain('Auto off')

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await ui.redraw()
    expect(await ui.find({ key: 'accept' })).toBeUndefined()

    await step($, 'medium')
    expect(sent[0].effort).toBe('low')
    expect(ran).toEqual([])
    await ui.unmount()
  })

  test('Auto for effort off: the judge may still suggest a model, effort is left alone', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple"}')
    const ran = recordCommands(on)
    const mocked = mock.clock(on)
    on('turn.complete', () => ({ text: '' }))
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await ui.press({ key: 'auto' })
    await ui.press({ key: 'auto-model' })

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await ui.redraw()
    expect(await ui.find({ key: 'accept' })).toBeDefined()

    await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    await mocked.advance(10)
    expect(ran).toEqual([])
    await ui.unmount()
  })
})

describe('typed commands', () => {
  const box = (on: On, draft: string) => {
    const filled: string[] = []
    on('prompt.read', () => ({ value: { text: draft, cursor: draft.length } }) as never)
    on('prompt.fill', (_$, e) => {
      filled.push(e.text)
      return { isFilled: true } as never
    })
    return filled
  }

  test('a model click types /model into an empty box for you to send', async ($, on) => {
    engine(on)
    const filled = box(on, '')
    const ran = recordCommands(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })

    await ui.press({ key: 'm-haiku' })

    expect(filled).toEqual(['/model haiku'])
    expect(ran).toEqual([])
    await ui.unmount()
  })

  test('with a draft in the box nothing is overwritten and the mod runs the model switch itself', async ($, on) => {
    engine(on)
    const filled = box(on, 'ett halvskrivet meddelande')
    const ran = recordCommands(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })

    await ui.press({ key: 'm-haiku' })

    expect(filled).toEqual([])
    expect(ran).toEqual(['/model haiku'])
    await ui.unmount()
  })

  test('an effort click sets the effort at once and also types /effort for the app', async ($, on) => {
    engine(on)
    const filled = box(on, '')
    const sent = recordSteps(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })

    await ui.press({ key: 'e-high' })
    await step($, 'medium')

    expect(filled).toEqual(['/effort high'])
    expect(sent[0].effort).toBe('high')
    await ui.unmount()
  })
})

describe('footer text', () => {
  const PURPLE = '#a79cf7'
  const auto = async ($: Engine) => String((await $.command.run({ command: 'effortless', args: 'auto' })).text)
  const saving = (on: On, outputTokens: number) =>
    on('turn.step', async function* (_$, e) {
      return {
        turnId: e.turnId,
        index: e.index,
        answer: '',
        toolUses: [],
        stopReason: 'end_turn',
        usage: { ...USAGE, output_tokens: outputTokens, model: 'claude-opus-5-5' },
      } as never
    })
  const asked = async ($: Engine) => String((await $.command.run({ command: 'effortless', args: 'stats' })).text)

  test('the footer is purple text and one small button; no box, nothing lit', async ($, on) => {
    engine(on)
    const footer = await $.ui.mount(FOOTER)
    const text = await drawn(footer)
    expect(text).toContain(`"color":"${PURPLE}"`)
    expect(text).toContain('"children":[" Auto "]')
    // The only button is the small switch for Auto: no label other than the power glyph, not the lit look.
    // The Auto switch, the setup (or settings gear) and the handoff symbol.
    expect(text.match(/"type":"Button"/g)?.length).toBe(3)
    expect(text).toContain('"label":" ⏻ "')
    // No frame of its own (it drew wide and cut off): plain, with the same grey box as the level on hover.
    expect(text).toContain('"plain":true')
    expect(text).toContain('"hover":{"scope":"power","backgroundColor":"#2b2b2f"}')
    expect(text).not.toContain('"variant":"primary"')
    expect(text).not.toContain('borderStyle')
    // Hovering the level puts a grey box behind it.
    expect(text).toContain('"hover":{"scope":"effort","backgroundColor":"#2b2b2f"}')
    // No background at rest: the only ones are in the hover styles and the hidden hover cards (display none).
    expect(text.replaceAll('"backgroundColor":"#2b2b2f"}', '').replaceAll('"backgroundColor":"#221c3a"', '')).not.toContain('backgroundColor')
    await footer.unmount()
  })

  test('with Auto on it is the effort in use, in purple', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"sonnet","effort":"high","why":"hard"}')
    const footer = await $.ui.mount(FOOTER)
    await $.prompt.submit({ text: 'hard task', wait: false, origin: { kind: 'composer' } })
    const text = await drawn(footer)
    expect(text).toContain('"children":[" High "]')
    expect(text).toContain(`"color":"${PURPLE}"`)
    await footer.unmount()
  })

  test('the small button switches Auto off ("Off", dim, not purple) and on again', async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"high","why":"hard"}')
    const footer = await $.ui.mount(FOOTER)
    await $.prompt.submit({ text: 'hard task', wait: false, origin: { kind: 'composer' } })
    expect(await drawn(footer)).toContain('"children":[" High "]')

    await footer.press({ key: 'auto' })
    const off = await drawn(footer)
    expect(off).toContain('"children":[" Off "]')
    expect(off).not.toContain(`"color":"${PURPLE}"`)
    await $.prompt.submit({ text: 'en till', wait: false, origin: { kind: 'composer' } })
    expect(asked.length).toBe(1)

    await footer.press({ key: 'auto' })
    expect(await drawn(footer)).toContain(`"color":"${PURPLE}"`)

    // The command does the same.
    expect(await auto($)).toContain('Auto off')
    expect(await drawn(footer)).toContain('"children":[" Off "]')
    await footer.unmount()
  })

  test("the app's own Effort control turns Auto off and the footer says Off", async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"sonnet","effort":"high","why":"hard"}')
    recordSteps(on)
    const footer = await $.ui.mount(FOOTER)
    await $.prompt.submit({ text: 'hard task', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    expect(await drawn(footer)).toContain(`"color":"${PURPLE}"`)

    // The person picks another effort in the app between two requests.
    await step($, 'low')
    expect(await drawn(footer)).toContain('"children":[" Off "]')
    await footer.unmount()
  })

  test('on Haiku there is no effort to name', async ($, on) => {
    engine(on, {}, 'claude-haiku-5-5')
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple"}')
    mock.clock(on)
    on('classic.PostModelSwitch', () => ({}) as never)
    const footer = await $.ui.mount(FOOTER)
    await $.classic.PostModelSwitch({
      from_model: 'claude-opus-5-5',
      to_model: 'claude-haiku-5-5',
      requested_model: 'haiku',
      source: 'picker',
      context_tokens: 0,
    } as never)
    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    expect(await drawn(footer)).not.toContain('Low')
    await footer.unmount()
  })

  test('the judge is told that scope counts: a short message can be a big job', async ($, on) => {
    engine(on)
    let system = ''
    on('model.complete', (_$, e) => {
      system = String(e.system)
      return { value: { isAnswered: true as const, text: '{"model":"opus","effort":"high","why":"stor uppgift"}', usage: USAGE } } as never
    })
    await $.prompt.submit({ text: 'go through my whole google drive and clean it up', wait: false, origin: { kind: 'composer' } })
    expect(system).toContain('SCOPE')
    expect(system).toContain('whole drive')
    expect(system).toContain('never low')
  })

  test('a thinking state while the judge decides', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    // The judge takes half a second to answer.
    on('model.complete', async () => {
      await mocked.sleep(500)
      return { value: { isAnswered: true as const, text: '{"model":"sonnet","effort":"high","why":"x"}', usage: USAGE } } as never
    })
    const footer = await $.ui.mount(FOOTER)
    expect(await drawn(footer)).not.toContain('Deciding')

    const submitted = $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await mocked.advance(100)
    expect(await drawn(footer)).toContain('"children":[" Deciding… "]')

    await mocked.advance(600)
    await submitted
    expect(await drawn(footer)).not.toContain('Deciding')
    expect(await drawn(footer)).toContain('"children":[" High "]')
    await footer.unmount()
  })

  test('a switch is shown as Low → High for a moment, then only the level', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    let verdict = '{"model":"sonnet","effort":"low","why":"simple"}'
    on('model.complete', () => ({ value: { isAnswered: true as const, text: verdict, usage: USAGE } }) as never)
    const footer = await $.ui.mount(FOOTER)

    // The first verdict has nothing to switch from.
    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    expect(await drawn(footer)).not.toContain('→')

    verdict = '{"model":"sonnet","effort":"high","why":"hard"}'
    await $.prompt.submit({ text: 'hard task across several files', wait: false, origin: { kind: 'composer' } })
    expect(await drawn(footer)).toContain('"children":[" Low → High "]')

    await mocked.advance(2600)
    const settled = await drawn(footer)
    expect(settled).not.toContain('→')
    expect(settled).toContain('"children":[" High "]')
    await footer.unmount()
  })

  test('/effortless stats reports the measured cost of every token kind, per effort, and the judge', async ($, on) => {
    engine(on)
    mock.clock(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"simple"}')
    on('turn.step', async function* (_$, e) {
      return {
        turnId: e.turnId,
        index: e.index,
        answer: '',
        toolUses: [],
        stopReason: 'end_turn',
        usage: { input_tokens: 100, output_tokens: 600, cache_read_input_tokens: 10000, cache_creation_input_tokens: 800, model: 'claude-opus-5-5' },
      } as never
    })
    expect(await asked($)).toContain('nothing measured yet')

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await step($, 'high')

    // 100 in + 800 written x1.25 + 10000 read x0.1 + 600 out x5 = 100 + 1000 + 1000 + 3000 = 5100.
    const text = await asked($)
    expect(text).toContain('1 prompts, 1 requests, cost about 5.1k')
    expect(text).toContain('cache reads 20 %, cache writes 20 %, output 59 %')
    expect(text).toContain('Low 1, average 5.1k')
    expect(text).toContain('Judge: Jev 0, Haiku 1')
    expect(text).not.toContain('saved about')
  })

  test('requests you steered yourself are not counted', async ($, on) => {
    engine(on)
    saving(on, 600)
    const rows = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await rows.press({ key: 'e-low' })
    await step($, 'high')
    expect(await asked($)).toContain('nothing measured yet')
    await rows.unmount()
  })

  test('nothing is drawn above the prompt on desktop', async ($, on) => {
    engine(on)
    await appOwnsDrawing($, DESK_BAND)
  })

  test('a model suggestion still asks above the prompt on desktop', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple"}')
    mock.clock(on)
    const rows = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await rows.press({ key: 'auto-model' })

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    const ask = await $.ui.mount(DESK_BAND)
    expect(await ask.find({ key: 'accept' })).toBeDefined()
    await ask.unmount()
    await rows.unmount()
  })

  test('the model row is paused: effort only, unless EFFORTLESS_MODEL_UI=1', async ($, on) => {
    engine(on, { EFFORTLESS_MODEL_UI: '0' })
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    expect(await ui.find({ key: 'e-high' })).toBeDefined()
    expect(await ui.find({ key: 'm-opus' })).toBeUndefined()
    expect(await ui.find({ key: 'auto-model' })).toBeUndefined()
    await ui.unmount()
  })
})

describe('helpers', () => {
  test('cacheSafe: effort may change on Opus 5.5 and Sonnet 5.5 only', () => {
    expect(cacheSafe('claude-opus-5-5')).toBe(true)
    expect(cacheSafe('claude-sonnet-5-5[1m]')).toBe(true)
    expect(cacheSafe('claude-fable-5-1')).toBe(false)
    expect(cacheSafe('claude-fable-5-2')).toBe(true)
    expect(cacheSafe('claude-opus-4-8')).toBe(false)
    expect(cacheSafe('claude-opus-5')).toBe(false)
  })

  test('parseJevKey reads the key line, quoted or not, and nothing else', () => {
    expect(parseJevKey('TYPESAFE_API_KEY=abc')).toBe('abc')
    expect(parseJevKey('X=1\n  TYPESAFE_API_KEY = "q w" \n')).toBe('q w')
    expect(parseJevKey('TYPESAFE_API_KEY=')).toBeUndefined()
    expect(parseJevKey('OTHER=1')).toBeUndefined()
  })

  test('parseJevAnswer: Jev\'s effort stands, sure or not, raised to the Nouls\' floors; junk is nothing', () => {
    const current = { model: 'opus' as const, effort: 'high' as const, why: '', by: 'manual' as const }
    const withNouls = (effort: string, continues: number, lookup: number) =>
      JSON.stringify({ answers: { effort: { choice: effort, confidence: 0.9 }, continues_work: { noul: continues }, needs_lookup: { noul: lookup } } })
    expect(parseJevAnswer(jevReply('low', 0.9), current)?.effort).toBe('low')
    expect(parseJevAnswer(jevReply('low', 0.4), current)?.effort).toBe('low')
    const raised = parseJevAnswer(withNouls('low', 0.8, 0.1), current)
    expect(raised).toMatchObject({ effort: 'high', why: 'raised from low' })
    expect(raised?.least).toBe('high')
    // A lean down (effortBias -1/-2) never undoes the floor, also when Jev's unsure pick already sits on it.
    const onFloor = JSON.stringify({ answers: { effort: { choice: 'medium', confidence: 0.4 }, continues_work: { noul: 0.1 }, needs_lookup: { noul: 0.8 } } })
    const v = { ...parseJevAnswer(onFloor, current)!, by: 'jev' as const }
    expect(v).toMatchObject({ effort: 'medium', sure: 0.4, least: 'medium' })
    expect(leanedVerdict(v, -1)).toBe('medium')
    expect(leanedVerdict(v, -2)).toBe('medium')
    expect(leanedVerdict(v, 1)).toBe('high')
    expect(leanedVerdict({ ...v, least: undefined }, -1)).toBe('low')
    expect(parseJevAnswer(withNouls('low', 0.1, 0.1), current)).not.toHaveProperty('least')
    expect(parseJevAnswer(withNouls('low', 0.1, 0.8), current)?.effort).toBe('medium')
    expect(parseJevAnswer(withNouls('low', 0.49, 0.49), current)?.effort).toBe('low')
    expect(parseJevAnswer(withNouls('xhigh', 0.9, 0.9), current)?.effort).toBe('xhigh')
    // No model question asked: the model stays the current one.
    expect(parseJevAnswer(withNouls('low', 0, 0), current)?.model).toBe('opus')
    expect(parseJevAnswer(jevReply('turbo'), current)).toBeUndefined()
    expect(parseJevAnswer('nope', current)).toBeUndefined()
  })

  test('jevFloor: carrying on keeps the current effort, a lookup is at least medium, 0.5 is the line', () => {
    expect(jevFloor('low', 'high', 0.5, 0)).toBe('high')
    expect(jevFloor('low', 'high', 0.49, 0)).toBe('low')
    expect(jevFloor('low', 'low', 0.9, 0.5)).toBe('medium')
    expect(jevFloor('low', undefined, 0.9, 0)).toBe('low')
    expect(jevFloor('max', 'medium', 0.9, 0.9)).toBe('max')
    // Max is never carried on (EFR-13 案C): the floor stops at xhigh.
    expect(jevFloor('low', 'max', 0.9, 0)).toBe('xhigh')
    expect(jevFloor('low', 'medium', undefined, undefined)).toBe('low')
  })

  test('jevRequest: no current_model, criteria with examples, two Nouls; the model question only when asked for', () => {
    const current = { model: 'opus' as const, effort: 'medium' as const, why: '', by: 'manual' as const }
    const body = jevRequest('次のやつも頼む', current, 'user: x', false)
    expect(Object.keys(body.state)).toEqual(['task', 'current_effort', 'recent_conversation', 'next_message'])
    expect(body.state.task).not.toContain('one step lower on Opus')
    expect(body.state.task).not.toContain('needs no tools is low')
    expect(Object.keys(body.questions)).toEqual(['effort', 'continues_work', 'needs_lookup'])
    expect(body.questions.effort.criteria.medium.examples).toContain('Is the staging DB still on the old schema?')
    expect(body.questions.continues_work.type).toBe('noul')
    expect(Object.keys(jevRequest('x', current, '', true).questions)).toEqual(['effort', 'model', 'continues_work', 'needs_lookup'])
  })
})

describe('follow-ups', () => {
  test('isFollowUp: short go-aheads yes, real requests no', () => {
    for (const t of ['go', 'ok', ' yes ', 'ok go', 'continue', 'OK!']) expect(isFollowUp(t)).toBe(true)
    for (const t of ['', 'rename x to count in utils', 'go through my whole drive']) expect(isFollowUp(t)).toBe(false)
  })

  test('isFollowUp in Japanese goes by the word list, not by length', () => {
    for (const t of ['はい', 'うん', '続けて', 'お願いします', 'はいお願いします', 'うん、続けて。', 'ありがとう', '続けてください', '進めてください', '了解です', 'わかりました', 'OKです']) expect(isFollowUp(t)).toBe(true)
    // Short requests: 12 characters or fewer, and still work for the judge.
    for (const t of ['テスト直して', 'git status見せて', '型注釈を付けて', 'はい、でもテストも']) expect(isFollowUp(t)).toBe(false)
  })

  test('isThanks: thanks and nothing else', () => {
    for (const t of ['ありがとう', 'ありがとう、助かった', 'ありがとうございます！', 'thanks!', 'Thank you', '助かった笑']) expect(isThanks(t)).toBe(true)
    for (const t of ['ok', 'はい', 'ありがとう、次はテストも', 'thanks, now add a test']) expect(isThanks(t)).toBe(false)
  })

  test('thanks is low by rule, past the effort before it, and asks no judge', async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"opus","effort":"xhigh","why":"hard"}')
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'granska hela relayn', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    await $.prompt.submit({ text: 'ありがとう、助かった', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    expect(asked.length).toBe(1)
    expect(sent.map(s => s.effort)).toEqual(['xhigh', 'low'])
  })

  test('a short Japanese request goes to the judge', async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"opus","effort":"high","why":"x"}')
    await $.prompt.submit({ text: 'granska hela relayn', wait: false, origin: { kind: 'composer' } })
    await $.prompt.submit({ text: 'テスト直して', wait: false, origin: { kind: 'composer' } })
    expect(asked.length).toBe(2)
  })

  test('"go" after a judged prompt goes out at the session effort: no rewrite, no judge', async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"opus","effort":"high","why":"hard"}')
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'granska hela relayn', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    await $.prompt.submit({ text: 'go', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    expect(asked.length).toBe(1)
    expect(sent.map(s => s.effort)).toEqual(['high', 'medium'])
  })

  test('a go-ahead as the first message asks no judge', async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"opus","effort":"high","why":"hard"}')
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'はい', wait: false, origin: { kind: 'composer' } })
    await step($, 'low')
    expect(asked.length).toBe(0)
    expect(sent.map(s => s.effort)).toEqual(['low'])
  })
})

describe('named level', () => {
  test('namedEffort: a level said with the word effort, or xhigh, counts; other senses and negations do not', () => {
    expect(namedEffort('do this with max effort please')).toBe('max')
    expect(namedEffort('Effort: high, then refactor the relay')).toBe('high')
    expect(namedEffort('run it at effort low')).toBe('low')
    expect(namedEffort('use extra high effort for this one')).toBe('xhigh')
    expect(namedEffort('xhigh, review the whole repo')).toBe('xhigh')
    expect(namedEffort('maximum effort on this bug')).toBe('max')
    expect(namedEffort('make a medium sized image')).toBeUndefined()
    expect(namedEffort('this needs a lot of effort, the bug is high up in the stack')).toBeUndefined()
    expect(namedEffort("don't use max effort for this")).toBeUndefined()
    expect(namedEffort('no need for high effort here')).toBeUndefined()
    expect(namedEffort('a high effort job: migrate everything')).toBe('high')
  })

  test('a prompt that names a level runs at it without asking the judge, past Max', { options: { effortCeiling: 'high' } } as never, async ($, on) => {
    engine(on)
    const asked = judgeSays(on, '{"model":"opus","effort":"low","why":"small"}')
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'max effort: find why the relay drops messages', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    expect(asked.length).toBe(0)
    expect(sent[0].effort).toBe('max')
    // The next prompt without a level goes back to the judge, within Max.
    await $.prompt.submit({ text: 'now rename the helper in utils', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')
    expect(asked.length).toBe(1)
    expect(sent[1].effort).toBe('low')
  })
})

describe('state from an older version', () => {
  test('the pre-0.2.0 tally { requests, actual, baseline } reads as an empty tally, never throws', () => {
    const old = { requests: 3, actual: 900, baseline: 1500 } as never
    expect(asSpent(old).judge).toEqual({ jev: 0, haiku: 0, ms: 0, tokens: 0 })
    expect(asSpent(old).byEffort).toEqual({})
    expect(() => savedText(old)).not.toThrow()
    expect(asSpent(undefined).prompts).toBe(0)
  })
})

describe('cache countdown', () => {
  const answer = (on: On, cacheCreation?: Record<string, number>) =>
    on('turn.step', async function* (_$, e) {
      return {
        turnId: e.turnId,
        index: e.index,
        answer: '',
        toolUses: [],
        stopReason: 'end_turn',
        usage: { ...USAGE, ...(cacheCreation ? { cache_creation: cacheCreation } : {}) },
      } as never
    })
  // The countdown's timer starts with the session, as in the app.
  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }
  const shows = (text: string) => `"children":["${text}"]`

  test('cacheTtlOf and cacheLabel', () => {
    expect(cacheTtlOf({ cache_creation: { ephemeral_1h_input_tokens: 900, ephemeral_5m_input_tokens: 0 } })).toBe('1h')
    expect(cacheTtlOf({ cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 10 } })).toBe('5m')
    expect(cacheTtlOf({ input_tokens: 1 })).toBeUndefined()
    expect(cacheLabel(60)).toBe('59m')
    expect(cacheClock(3_521_000)).toBe('58:41')
    expect(cacheClock(59_400)).toBe('1:00')
    expect(cacheClock(5_000)).toBe('0:05')
    expect(cacheClock(0)).toBe('❄ Cold')
    expect(cacheLabel(1)).toBe('<1m')
    expect(cacheLabel(0)).toBe('❄ Cold')
    expect(cacheColor(60)).toBeUndefined()
    expect(cacheColor(22)).toBeUndefined()
    expect(cacheColor(21)).toBe('#e0a33a')
    expect(cacheColor(7)).toBe('#e0a33a')
    expect(cacheColor(6)).toBe('#e5534b')
    expect(cacheColor(1)).toBe('#e5534b')
    expect(cacheColor(0)).toBe('#7cc4ff')
    expect(mostlyCached({ input_tokens: 90000, cache_read_input_tokens: 10 })).toBe(false)
  })

  test('nothing before the first response; then it counts down with no further response, turns amber, goes cold', { timeoutMs: 20_000 } as never, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    answer(on, { ephemeral_1h_input_tokens: 500, ephemeral_5m_input_tokens: 0 })
    await start($, on)
    const footer = await $.ui.mount(FOOTER)
    expect(await drawn(footer)).not.toContain('Cold')

    await step($)
    expect(await drawn(footer)).toContain(shows('59m'))

    // No request in between: the session's own timer moves it.
    await mocked.advance(30 * 60_000)
    expect(await drawn(footer)).toContain(shows('29m'))

    expect(await drawn(footer)).not.toContain('"color":"#e')
    await mocked.advance(10 * 60_000)
    expect(await drawn(footer)).toContain(shows('19m'))
    expect(await drawn(footer)).toContain('"color":"#e0a33a"')
    await mocked.advance(16 * 60_000)
    const late = await drawn(footer)
    expect(late).toContain(shows('3m'))
    expect(late).toContain('"color":"#e5534b"')

    await mocked.advance(5 * 60_000)
    expect(await drawn(footer)).toContain(shows('❄ Cold'))

    await step($)
    expect(await drawn(footer)).toContain(shows('59m'))
    await footer.unmount()
  })

  test('a response that does not say its lifetime is counted as 1 hour', async ($, on) => {
    engine(on)
    mock.clock(on)
    answer(on)
    await start($, on)
    const footer = await $.ui.mount(FOOTER)
    await step($)
    expect(await drawn(footer)).toContain(shows('59m'))
    await footer.unmount()
  })

  test('a response that says 5 minutes counts down 5 minutes', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    answer(on, { ephemeral_5m_input_tokens: 500 })
    await start($, on)
    const footer = await $.ui.mount(FOOTER)
    await step($)
    expect(await drawn(footer)).toContain(shows('4m'))
    await mocked.advance(6 * 60_000)
    expect(await drawn(footer)).toContain(shows('❄ Cold'))
    await footer.unmount()
  })

  /** The band above the prompt, with the first-run setup guide closed so the cold band can show. */
  const coldBand = async ($: Engine) => {
    const band = await $.ui.mount(DESK_BAND)
    if (await band.find({ key: 'setup-haiku' })) {
      await band.press({ key: 'setup-haiku' })
      await band.press({ key: 'setup-close' })
    }
    return band
  }

  // A clock run over an hour: 2 to 4 seconds here, more on a busy machine.
  test('Compact appears only once the cache is cold, and a click compacts', { timeoutMs: 20_000 } as never, async ($, on) => {
    engine(on)
    on('session.usage', () => ({ value: { context: { tokens: 500_000, window: 1_000_000, percent: 50 } } }) as never)
    const mocked = mock.clock(on)
    answer(on, { ephemeral_1h_input_tokens: 500, ephemeral_5m_input_tokens: 0 })
    let compacted = 0
    let note = ''
    on('command.run', (_$, e) => {
      if (e.command === 'compact') note = e.args
      if (e.command === 'compact') compacted++
      return { text: 'ok' }
    })
    await start($, on)
    await step($)
    await mocked.advance(59 * 60_000)
    // Still warm: no band (only the first-run guide, closed here), so nothing to compact yet.
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-haiku' })
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await appOwnsDrawing($, DESK_BAND)
    await mocked.advance(2 * 60_000)
    const band = await $.ui.mount(DESK_BAND)
    expect(await band.find({ key: 'cold-compact' })).toBeDefined()
    await band.press({ key: 'cold-compact' })
    // The bar asks for an optional note first; Enter in it compacts with the note as /compact's instructions.
    await band.input({ key: 'compact-note', text: 'keep the API decisions' })
    await mocked.advance(100)
    // The test kit's compaction has no transcript to run over, so only the call is checked here.
    expect(compacted).toBe(1)
    expect(note).toBe('keep the API decisions')
    await band.unmount()
  })

  test('/effortless cold shows Cold and the Compact button at once, for testing', async ($, on) => {
    engine(on)
    mock.clock(on)
    answer(on, { ephemeral_1h_input_tokens: 500 })
    await start($, on)
    const footer = await $.ui.mount(FOOTER)
    await step($)
    const reply = await $.command.run({ command: 'effortless', args: 'cold' })
    expect(String(reply.text)).toContain('cold')
    expect(await drawn(footer)).toContain(shows('❄ Cold'))
    expect(await footer.find({ key: 'compact' })).toBeUndefined()
    const band = await coldBand($)
    expect(await band.find({ key: 'cold-compact' })).toBeDefined()
    await band.unmount()
    await footer.unmount()
  })

  test('a compact that fails says why in a toast, nothing breaks', async ($, on) => {
    engine(on)
    on('session.usage', () => ({ value: { context: { tokens: 500_000, window: 1_000_000, percent: 50 } } }) as never)
    const mocked = mock.clock(on)
    answer(on, { ephemeral_5m_input_tokens: 500 })
    on('command.run', (_$, e) => {
      if (e.command === 'compact') throw new Error('compact is not available here')
      return { text: 'ok' }
    })
    const toasts: string[] = []
    on('ui.toast', (_$, e) => {
      toasts.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    await start($, on)
    const footer = await $.ui.mount(FOOTER)
    const band = await coldBand($)
    await step($)
    await mocked.advance(6 * 60_000)
    await band.press({ key: 'cold-compact' })
    // The bar asks for an optional note first; Compact runs it.
    await band.press({ key: 'compact-go' })
    expect(toasts.join(' ')).toContain('compact failed')
    expect(await drawn(footer)).toContain(shows('❄ Cold'))
    await band.unmount()
    await footer.unmount()
  })
})

describe('cache guard', () => {
  test('on Fable Auto neither judges nor changes the effort, and the footer says Paused', async ($, on) => {
    engine(on, {}, 'claude-fable-5-1')
    const asked = judgeSays(on, '{"model":"opus","effort":"low","why":"x"}')
    const sent: unknown[] = []
    on('turn.step', async function* (_$, e) {
      sent.push(e.effort)
      return { turnId: e.turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
    })
    const footer = await $.ui.mount(FOOTER)
    await $.prompt.submit({ text: 'hard task', wait: false, origin: { kind: 'composer' } })
    const stream = $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-1', effort: 'xhigh', messageCount: 1 })
    for await (const _ of stream) {
      // drain
    }
    expect(asked.length).toBe(0)
    expect(sent).toEqual(['xhigh'])
    expect(await drawn(footer)).toContain('"children":[" Paused "]')
    await footer.unmount()
  })

  test('a pick made on Opus 5.5 is not applied to a Fable request', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"opus","effort":"low","why":"x"}')
    const sent: unknown[] = []
    on('turn.step', async function* (_$, e) {
      sent.push(e.effort)
      return { turnId: e.turnId, index: 0, answer: '', toolUses: [], stopReason: 'end_turn', usage: null }
    })
    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    for (const model of ['claude-opus-5-5', 'claude-fable-5-1']) {
      const stream = $.turn.step({ turnId: 't1', index: 0, model, effort: 'xhigh', messageCount: 1 })
      for await (const _ of stream) {
        // drain
      }
    }
    expect(sent).toEqual(['low', 'xhigh'])
  })
})

describe('footer', () => {
  test('auto sets the effort of the request, never runs /effort or /model', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"simple"}')
    const ran = recordCommands(on)
    const sent = recordSteps(on)

    await $.prompt.submit({ text: 'rename the function', wait: false, origin: { kind: 'composer' } })
    await step($, 'medium')

    expect(sent[0].effort).toBe('low')
    expect(ran).toEqual([])
  })

  test('a different model is only suggested, and /effortless switch switches it', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple"}')
    const ran = recordCommands(on)
    const mocked = mock.clock(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await ui.press({ key: 'auto-model' })

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await mocked.advance(10)
    expect(ran.some(c => c.startsWith('/model'))).toBe(false)
    await ui.redraw()
    expect(await ui.find({ key: 'accept' })).toBeDefined()

    await ui.press({ key: 'accept' })
    expect(ran).toContain('/model haiku')
    await ui.unmount()
  })

  test('Keep turns the suggestion down and it does not come back', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple"}')
    recordCommands(on)
    const mocked = mock.clock(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await ui.press({ key: 'auto-model' })

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await mocked.advance(10)
    await ui.redraw()
    await ui.press({ key: 'decline' })
    await $.prompt.submit({ text: 'hej igen', wait: false, origin: { kind: 'composer' } })
    await mocked.advance(10)
    await ui.redraw()

    expect(await ui.find({ key: 'accept' })).toBeUndefined()
    await ui.unmount()
  })
})

describe('band', () => {
  for (const surface of ['terminal'] as const) {
    test(`clicking an effort turns auto off and is what the turn runs with (${surface})`, async ($, on) => {
      engine(on)
      const asked = judgeSays(on, '{"model":"haiku","effort":"low","why":"x"}')
      const sent = recordSteps(on)
      const ran = recordCommands(on)

      const ui = await $.ui.mount({ plugin: 'effortless', surface, ...BAND })
      expect((await ui.find({ key: 'auto' }))?.text).toContain('Auto on')

      await ui.press({ key: 'e-xhigh' })
      expect((await ui.find({ key: 'auto' }))?.text).toContain('Auto off')
      expect(ran).toEqual([])

      await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
      await step($, 'xhigh')

      expect(asked.length).toBe(0)
      expect(sent[0]).toEqual({ model: 'claude-opus-5-5', effort: 'xhigh' })

      await ui.press({ key: 'auto' })
      expect((await ui.find({ key: 'auto' }))?.text).toContain('Auto on')
      await ui.unmount()
    })
  }
})

describe('review fixes', () => {
  test('a Jev endpoint that never answers holds the prompt only for the timeout, then Haiku judges', async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    const mocked = mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    on('http.fetch', () => new Promise(() => undefined) as never)
    const sent = recordSteps(on)

    const submitted = $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await mocked.advance(3500)
    await submitted
    await step($, 'high')

    expect(asked.length).toBe(1)
    expect(sent[0].effort).toBe('low')
  })

  test('Jev answering with an error status falls through to Haiku', async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    on('http.fetch', () => ({ value: { status: 500, ok: false, headers: {}, text: 'boom' } }))

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    expect(asked.length).toBe(1)
  })

  test('a model switch that changes the engine effort is not read as you choosing, Auto stays on', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"simple"}')
    mock.clock(on)
    on('classic.PostModelSwitch', () => ({}) as never)
    const sent = recordSteps(on)

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    await step($, 'xhigh')
    expect(sent[0].effort).toBe('low')

    // The person picks another model; the engine's own effort for it is different.
    await $.classic.PostModelSwitch({
      from_model: 'claude-opus-5-5',
      to_model: 'claude-sonnet-5-5',
      requested_model: 'sonnet',
      source: 'picker',
      context_tokens: 0,
    } as never)
    await step($, 'medium')

    // Auto still decides: the request keeps the judged effort instead of the engine's 'medium'.
    expect(sent[1].effort).toBe('low')
  })

  test('/effortless switch switches to the suggested model and /effortless keep turns it down', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"haiku","effort":"low","why":"simple"}')
    const ran = recordCommands(on)
    const mocked = mock.clock(on)
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await ui.press({ key: 'auto-model' })

    await $.prompt.submit({ text: 'hej', wait: false, origin: { kind: 'composer' } })
    const result = await $.command.run({ command: 'effortless', args: 'switch' })
    await mocked.advance(10)
    expect(String(result.text)).toContain('haiku')
    expect(ran).toContain('/model haiku')

    await $.prompt.submit({ text: 'a new question about something else', wait: false, origin: { kind: 'composer' } })
    const kept = await $.command.run({ command: 'effortless', args: 'keep' })
    expect(String(kept.text)).toContain('Keeping')
    await ui.unmount()
  })
})

describe('judge choice (plugin settings)', () => {
  const chat = (content: string) =>
    JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: 300, completion_tokens: 20 } })

  test('readConfig: an unknown or empty judge is haiku, values are trimmed', () => {
    expect(readConfig(undefined).judge).toBe('haiku')
    expect(readConfig({ judge: 'gpt' }).judge).toBe('haiku')
    // The Custom judge is gone: a saved 'custom' reads as haiku.
    expect(readConfig({ judge: 'custom' }).judge).toBe('haiku')
    expect(readConfig({ judge: ' jev ' }).judge).toBe('jev')
    expect(readConfig({ judge: 'auto' }).judge).toBe('auto')
    expect(readConfig({})).toEqual({
      judge: 'haiku',
      typesafeKey: '',
      handoffSkill: '',
      handoffAfter: 'continue',
      bias: 0,
      floor: 'low',
      ceiling: 'max',
      hide: ['reason'],
      swampAt: 70,
      layout: 'default',
      compactWith: 'session',
      handoffButton: 'always',
      modelAuto: 'off',
      helpers: 'off',
      theme: 'violet',
      appearance: 'auto',
      phases: [
        { name: 'design', effort: 'xhigh', skills: ['brainstorming', 'grill-with-docs', 'grilling', 'writing-plans', 'plan-review-loop'] },
        { name: 'build', effort: 'medium', skills: ['executing-plans', 'subagent-driven-development', 'test-driven-development', 'split-exec'] },
        { name: 'check', effort: 'high', skills: ['requesting-code-review', 'code-review', 'verification-before-completion'] },
      ],
    })
    expect(readConfig({ swampAt: '20' })).toMatchObject({ swampAt: 20 })
    expect(readConfig({ swampAt: '33' }).swampAt).toBe(70)
    expect(readConfig({ handoffSkill: '/session-handoff', handoffAfter: 'confirm' })).toMatchObject({
      handoffSkill: 'session-handoff',
      handoffAfter: 'confirm',
    })
  })

  test('haiku: a TypeSafe key in the environment is not used', { options: { judge: 'haiku' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    let fetched = 0
    on('http.fetch', () => {
      fetched++
      return { value: { status: 500, ok: false, headers: {}, text: '' } }
    })
    await $.prompt.submit({ text: 'hello there', wait: false, origin: { kind: 'composer' } })
    expect(fetched).toBe(0)
    expect(asked.length).toBe(1)
  })

  test('jev: the key from the settings is used before the environment', { options: { judge: 'jev', typesafeKey: 'from-settings' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'from-env' })
    mock.clock(on)
    const auth: (string | undefined)[] = []
    on('http.fetch', (_$, e) => {
      auth.push((e.init?.headers as Record<string, string> | undefined)?.authorization)
      return { value: { status: 200, ok: true, headers: {}, text: jevReply('high') } }
    })
    await $.prompt.submit({ text: 'hard task here', wait: false, origin: { kind: 'composer' } })
    expect(auth).toEqual(['Bearer from-settings'])
  })
})

describe('context for the judge', () => {
  test("the assistant's last reply goes along, long and from its end, where its question sits", () => {
    const question = 'Which section should I build: A (simple), B (a complicated multi-step layout) or C?'
    const reply = 'x'.repeat(5000) + ' ' + question
    const text = contextFrom([
      { role: 'user', text: 'make me a new section' },
      { role: 'assistant', text: reply },
    ])
    expect(text).toContain(question)
    expect(text).toContain('user: make me a new section')
    expect(text.length).toBeLessThan(2500)
    expect(contextFrom([])).toBe('')
  })

  test("Haiku is handed the assistant's question and told how to judge an answer to it", async ($, on) => {
    mock.store(on)
    mock.env(on, {})
    mock.clock(on)
    on('prompt.submit', (_$, e) => ({ text: e.text }))
    on('ui.status', () => ({ value: undefined }))
    on('session.model', () => ({ value: 'claude-opus-5-5' }))
    on('session.messages', () => ({
      value: [
        { role: 'user', text: 'make me a new section' },
        { role: 'assistant', text: 'Which one: A (simple) or B (a complicated multi-step layout)?' },
      ],
    }) as never)
    const seen: { system?: string; prompt: string }[] = []
    on('model.complete', (_$, e) => {
      seen.push({ system: e.system, prompt: e.prompt })
      return { value: { isAnswered: true as const, text: '{"model":"opus","effort":"high","why":"B is big"}', usage: USAGE } }
    })
    await $.prompt.submit({ text: 'B', wait: false, origin: { kind: 'composer' } })
    expect(seen[0].prompt).toContain('B (a complicated multi-step layout)')
    expect(seen[0].system).toContain('judge only the work that answer starts')
    expect(seen[0].system).toContain('should I archive this?')
  })
})

describe('model-aware effort', () => {
  test('the judge is told which model runs and that effort is relative to it', async ($, on) => {
    engine(on, {}, 'claude-sonnet-5-5')
    mock.clock(on)
    const seen: { system?: string; prompt: string }[] = []
    on('model.complete', (_$, e) => {
      seen.push({ system: e.system, prompt: e.prompt })
      return { value: { isAnswered: true as const, text: '{"model":"sonnet","effort":"high","why":"x"}', usage: USAGE } }
    })
    await $.prompt.submit({ text: 'refactor the parser', wait: false, origin: { kind: 'composer' } })
    expect(seen[0].prompt).toContain('Current: sonnet')
    expect(seen[0].system).toContain('Opus at medium does about what Sonnet does at high')
  })

  test('Jev gets the current effort, not the model, and no rule to step down on Opus', { options: { judge: 'auto' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' }, 'claude-opus-5-5')
    mock.clock(on)
    const bodies: Record<string, any>[] = []
    on('http.fetch', (_$, e) => {
      bodies.push(JSON.parse(String(e.init?.body)))
      return { value: { status: 200, ok: true, headers: {}, text: jevReply('medium') } }
    })
    await $.prompt.submit({ text: 'refactor the parser', wait: false, origin: { kind: 'composer' } })
    expect(bodies[0].state.current_effort).toBe('medium')
    expect(bodies[0].state).not.toHaveProperty('current_model')
    expect(bodies[0].questions).not.toHaveProperty('model')
    expect(bodies[0].state.task).not.toContain('Opus at medium does about what')
  })

  test("on Fable 5.2 a judge's max goes out at xhigh; a max named in the message goes out at max", async ($, on) => {
    engine(on, {}, 'claude-fable-5-2')
    mock.clock(on)
    judgeSays(on, '{"model":"fable","effort":"max","why":"audit"}')
    const sent = recordSteps(on)
    for (const [turnId, text] of [['f1', 'audit the payment code on your own'], ['f2', 'max effort: audit the payment code on your own']] as const) {
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-fable-5-2', effort: 'high', messageCount: 1 })) {
        // drain
      }
    }
    expect(sent.map(s => s.effort)).toEqual(['xhigh', 'max'])
  })
})

/** A chat on `model` whose judge (Haiku) answers `verdict`; every request recorded with its model and effort. */
const chat = ($: Engine, on: On, model: string, verdict = '{"model":"opus","effort":"max","why":"audit"}') => {
  engine(on, { EFFORTLESS_LOG: '/x/proof.log' }, model)
  const clock = mock.clock(on)
  // What the judge (Haiku) answers next; 'none' is no usable answer.
  const judge = { says: verdict }
  const asked: string[] = []
  on('model.complete', (_$, e) => {
    asked.push(e.prompt)
    return { value: { isAnswered: true as const, text: judge.says, usage: USAGE } }
  })
  const written: Record<string, string> = {}
  on('fs.write', (_$, e) => {
    written[String(e.path)] = String(e.text)
    return { value: undefined } as never
  })
  const sent = recordSteps(on)
  on('turn.complete', () => ({ text: '' }) as never)
  const at = async (turnId: string, index: number, m = model, agentId?: string) => {
    for await (const _ of $.turn.step({ turnId, index, model: m, effort: 'high', messageCount: 1, ...(agentId ? { agentId } : {}) } as never)) {
      // drain
    }
  }
  const typed = (text: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
  const done = (turnId: string) => $.turn.complete({ turnId, answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
  return { asked, judge, sent, at, typed, done, clock, log: () => written['/x/proof.log'] ?? '' }
}

describe('max (EFR-13 案C and 案D)', () => {
  test("an app command, or a message no judge answers, starts a turn no judge decided for: a judge's max goes down to xhigh", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await c.typed('/compact')
    await c.at('t2', 0)
    await c.done('t2')
    await c.typed('audit the payment code on your own')
    await c.at('t3', 0)
    await c.done('t3')
    c.judge.says = 'none'
    await c.typed('and the refunds too')
    await c.at('t4', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'xhigh', 'max', 'xhigh'])
  })

  test("a message typed mid-turn that no judge answers starts its turn without the judge's max", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await $.prompt.submit({ text: 'and the refunds too', wait: false, origin: { kind: 'composer' }, turnId: 't1' } as never)
    await c.done('t1')
    c.judge.says = 'none'
    await c.at('carried', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'xhigh'])
  })

  test('a message typed mid-turn that a judge answers with max runs its own turn at max', async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', '{"model":"opus","effort":"high","why":"audit"}')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await $.prompt.submit({ text: 'and prove the refunds can never pay out twice', wait: false, origin: { kind: 'composer' }, turnId: 't1' } as never)
    await c.done('t1')
    c.judge.says = '{"model":"opus","effort":"max","why":"proof"}'
    await c.at('carried', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['high', 'max'])
  })

  test("with Auto off the judge's old max is left alone: nothing is rewritten or logged", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await $.command.run({ command: 'effortless', args: 'auto' })
    await c.at('notice', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'high'])
    expect(c.log()).not.toContain('not carried on')
  })

  test("a turn nobody typed (a notice) does not carry a judge's max on: it runs at xhigh; a named max is carried", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.at('t1', 1)
    await c.done('t1')
    // No prompt.submit: the turn a finished subagent's notice starts.
    await c.at('notice', 0)
    await c.at('notice', 1)
    await c.done('notice')
    await c.typed('max effort: audit the payment code on your own')
    await c.at('t2', 0)
    await c.done('t2')
    await c.at('notice2', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'max', 'xhigh', 'xhigh', 'max', 'max'])
    expect(c.asked.length).toBe(1)
  })

  test("a go-ahead after a judge's max goes out at the app's own level, not max: no judge is asked", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await c.typed('continue')
    await c.at('t2', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'high'])
    expect(c.asked.length).toBe(1)
  })

  test("a fallback to Fable 5.2 in the middle of a turn at a judge's max: that request goes as xhigh, the Opus one at max, and debug says so", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.at('t1', 1, 'claude-fable-5-2')
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max', 'claude-fable-5-2 xhigh'])
    const debug = String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    expect(debug).toContain('sent claude-fable-5-2 at xhigh')
    expect(c.log()).toContain('request 1: the model changed mid-turn (claude-opus-5-5 -> claude-fable-5-2), xhigh goes out')
    // Back on Opus with no break: the level the Fable request took holds.
    await c.at('t1', 2)
    expect(c.sent.at(-1)?.effort).toBe('max')
    expect(String((await $.command.run({ command: 'effortless', args: 'debug' })).text)).toContain('sent claude-opus-5-5 at max')
  })

  test("a judged max whose turn sent no request does not mark the next turn as judged: a notice after it runs at xhigh", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.done('t1')
    await c.at('notice', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['xhigh'])
  })

  test("after a switch from Opus to Fable 5.2, the next turn nobody typed does not send the judge's max", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    on('classic.PostModelSwitch', () => ({}) as never)
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await $.classic.PostModelSwitch({ from_model: 'claude-opus-5-5', to_model: 'claude-fable-5-2' } as never)
    await c.at('notice', 0, 'claude-fable-5-2')
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max', 'claude-fable-5-2 xhigh'])
  })

  test("with the cheaper model on, a Fable 5.2 chat's prompt routed to Opus keeps the judge's max", { options: { modelAuto: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-fable-5-2')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max'])
  })

  test("with Helpers on, a fork on Fable 5.2 that follows an Opus turn at a judge's max runs at xhigh, the turn at max", { options: { helpers: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    on('agent.spawn', () => ({ agentId: 'fk', model: 'claude-fable-5-2' }) as never)
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await $.agent.spawn({ prompt: 'check the refunds too', description: 'refunds', subagentType: 'fork', fork: true } as never)
    await c.at('t1', 0, 'claude-fable-5-2', 'fk')
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max', 'claude-fable-5-2 xhigh'])
    expect(c.asked.length).toBe(1)
  })

  test("with Helpers on, a fork on Fable 5.2 that follows a turn at a named max runs at max: the person's level", { options: { helpers: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    on('agent.spawn', () => ({ agentId: 'fn', model: 'claude-fable-5-2' }) as never)
    await c.typed('max effort: audit the payment code on your own')
    await c.at('t1', 0)
    await $.agent.spawn({ prompt: 'check the refunds too', description: 'refunds', subagentType: 'fork', fork: true } as never)
    await c.at('t1', 0, 'claude-fable-5-2', 'fn')
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max', 'claude-fable-5-2 max'])
    expect(c.asked.length).toBe(0)
  })

  test("Auto switched off and on again after a judge's max: the next turn nobody typed runs at xhigh", async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await $.command.run({ command: 'effortless', args: 'auto' })
    await $.command.run({ command: 'effortless', args: 'auto' })
    await c.at('notice', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'xhigh'])
  })

  test("with the cheaper model on, a routed judge's max is not carried into the next turn nobody typed: it goes out at xhigh", { options: { modelAuto: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-fable-5-2')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await c.at('notice', 0)
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['claude-opus-5-5 max', 'claude-opus-5-5 xhigh'])
  })

  test("on Fable 5.2 with a Min of max, a max the judge answered goes out at xhigh; a named max at max (EFR-13 案D)", { options: { effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-fable-5-2')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await c.typed('max effort: audit the refunds too')
    await c.at('t2', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['xhigh', 'max'])
    expect(c.asked.length).toBe(1)
  })

  test("on Fable 5.2 with a Min of max, a lower answer the Min raises to max goes out at max, the level the person set", { options: { effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-fable-5-2', '{"model":"opus","effort":"high","why":"audit"}')
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max'])
  })

  test("with Helpers on and a Min of max, a max the judge answered for a subagent on Fable 5.2 goes out at xhigh", { options: { helpers: 'on', effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    on('agent.spawn', () => ({ agentId: 'h52m', model: 'claude-fable-5-2' }) as never)
    await $.agent.spawn({ prompt: 'audit the refunds', description: 'refunds', subagentType: 'general-purpose' } as never)
    await c.at('t1', 0, 'claude-fable-5-2', 'h52m')
    expect(c.sent.map(s => s.effort)).toEqual(['xhigh'])
  })

  test('with Helpers on, a Min of max holds for a subagent on Fable 5.2', { options: { helpers: 'on', effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', '{"model":"opus","effort":"high","why":"audit"}')
    on('agent.spawn', () => ({ agentId: 'h52', model: 'claude-fable-5-2' }) as never)
    await $.agent.spawn({ prompt: 'audit the refunds', description: 'refunds', subagentType: 'general-purpose' } as never)
    await c.at('t1', 0, 'claude-fable-5-2', 'h52')
    expect(c.sent.map(s => s.effort)).toEqual(['max'])
  })

  test("with Helpers on, a judge's max for a subagent on Fable 5.1 goes out as max: the rule is Fable 5.2's", { options: { helpers: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5')
    on('agent.spawn', () => ({ agentId: 'h51', model: 'claude-fable-5-1' }) as never)
    await $.agent.spawn({ prompt: 'audit the refunds', description: 'refunds', subagentType: 'general-purpose' } as never)
    await c.at('t1', 0, 'claude-fable-5-1', 'h51')
    expect(c.sent.map(s => s.effort)).toEqual(['max'])
  })
})

// Short names: past a size, `claude plugin test` loses this file's whole report ("the file did not load"; EFR-15).
describe('Min (EFR-15)', () => {
  // The judge answers below max: a max it answered itself still goes to Fable 5.2 as xhigh, whatever the Min (案D).
  const HIGH = '{"model":"opus","effort":"high","why":"audit"}'

  test('a go-ahead runs at Min, not the app level', { options: { effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', HIGH)
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await c.typed('continue')
    await c.at('t2', 0)
    await c.done('t2')
    await c.typed('続けて')
    await c.at('t3', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'max', 'max'])
    expect(c.asked.length).toBe(1)
  })

  test('a go-ahead runs at Max, not above it', { options: { effortCeiling: 'medium' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', '{"model":"opus","effort":"medium","why":"edit"}')
    await c.typed('rename the helper in utils')
    await c.at('t1', 0)
    await c.done('t1')
    await c.typed('continue')
    await c.at('t2', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['medium', 'medium'])
  })

  test('a go-ahead as the first message runs at Min', { options: { effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', HIGH)
    await c.typed('continue')
    await c.at('t1', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['max'])
    expect(c.asked.length).toBe(0)
  })

  test('an unanswered first message runs at Min', { options: { effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', 'none')
    on('tool.call', () => ({ result: 'ok', isError: false }) as never)
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.at('t1', 1)
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await c.at('t1', 2)
    expect(c.sent.map(s => s.effort)).toEqual(['max', 'max', 'max'])
    expect(c.log()).toContain('under your Min')
  })

  test('a Min raised mid-chat holds on the next turns', async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', HIGH)
    on('config.set', (_$, e) => ({ value: e.value }) as never)
    const setMin = async (value: string) => {
      await $.command.run({ command: 'effortless', args: 'settings' } as never)
      const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND } as never)
      // The panel opens again on the card it showed last.
      if (await panel.find({ key: 'settings-card-effort' })) await panel.press({ key: 'settings-card-effort' })
      await panel.select({ key: 'settings-floor', value })
      await panel.press({ key: 'settings-save' })
      await panel.unmount()
      // The "Settings saved" card goes after a moment; the panel opens again then.
      await c.clock.advance(5000)
    }
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await setMin('max')
    await c.at('notice', 0)
    await c.done('notice')
    c.judge.says = 'none'
    await c.typed('and the refunds too')
    await c.at('t2', 0)
    await c.done('t2')
    // A level named before the Min went up stays outside it.
    await setMin('low')
    await c.typed('low effort: and the fees')
    await c.at('t3', 0)
    await c.done('t3')
    await setMin('max')
    await c.at('notice2', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['high', 'max', 'max', 'low', 'low'])
  })

  test('a routed prompt keeps Min after a break', { options: { modelAuto: 'on', effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', '{"model":"sonnet","effort":"high","why":"edit"}')
    on('skill.prompt', (_$, e) => ({ text: e.text }))
    on('tool.call', async (_$, e) => {
      // A skill whose own file sets high: the app sends high for the rest of the turn, and that stays outside the Min.
      const skill = String((e as { skill?: string }).skill)
      if (e.tool === 'Skill') await $.skill.prompt({ skill, text: 'the skill', frontmatter: skill === 'probe-high' ? { effort: 'high' } : {}, source: 'plugin' } as never)
      return { result: 'ok', isError: false } as never
    })
    await c.typed('rename the helper and update its callers')
    await c.at('t1', 0)
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await c.at('t1', 1)
    await $.tool.call({ tool: 'Skill', skill: 'probe-high' } as never)
    await c.at('t1', 2)
    // A later skill without its own effort: the app still sends the first skill's level, and it stays outside the Min.
    await $.tool.call({ tool: 'Skill', skill: 'plain' } as never)
    await c.at('t1', 3)
    await c.done('t1')
    // A level named mid-turn stays outside the Min too, and goes to the cheaper model (EFR-16).
    await c.typed('rename the other helper too')
    await c.at('t2', 0)
    await $.prompt.submit({ text: 'low effort please', wait: false, origin: { kind: 'composer' }, turnId: 't2' } as never)
    await c.at('t2', 1)
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['max', 'max', 'high', 'high', 'max', 'low'].map(e => `claude-sonnet-5-5 ${e}`))
  })

  test('a routed prompt re-sends the pick', { options: { modelAuto: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', '{"model":"sonnet","effort":"low","why":"edit"}')
    on('tool.call', () => ({ result: 'ok', isError: false }) as never)
    await c.typed('rename the helper and update its callers')
    await c.at('t1', 0)
    // After a break the app sends its own high: the judge's low goes out again.
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await c.at('t1', 1)
    await $.prompt.submit({ text: 'medium effort from here', wait: false, origin: { kind: 'composer' }, turnId: 't1' } as never)
    await c.at('t1', 2)
    expect(c.sent.map(s => `${s.model} ${s.effort}`)).toEqual(['low', 'low', 'medium'].map(e => `claude-sonnet-5-5 ${e}`))
  })

  test('a routed level named after a skill goes out', { options: { modelAuto: 'on' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', '{"model":"sonnet","effort":"low","why":"edit"}')
    on('skill.prompt', (_$, e) => ({ text: e.text }))
    on('tool.call', async (_$, e) => {
      const skill = String((e as { skill?: string }).skill)
      if (e.tool === 'Skill') await $.skill.prompt({ skill, text: 'the skill', frontmatter: skill === 'probe-high' ? { effort: 'high' } : {}, source: 'plugin' } as never)
      return { result: 'ok', isError: false } as never
    })
    await c.typed('rename the helper and update its callers')
    await c.at('t1', 0)
    await $.tool.call({ tool: 'Skill', skill: 'probe-high' } as never)
    await c.at('t1', 1)
    // Named after the skill: it wins, also after a later skill without its own level; a later skill with one wins again.
    await $.prompt.submit({ text: 'medium effort from here', wait: false, origin: { kind: 'composer' }, turnId: 't1' } as never)
    await c.at('t1', 2)
    await $.tool.call({ tool: 'Skill', skill: 'plain' } as never)
    await c.at('t1', 3)
    await $.tool.call({ tool: 'Skill', skill: 'probe-high' } as never)
    await c.at('t1', 4)
    expect(c.sent.map(s => s.effort)).toEqual(['low', 'high', 'medium', 'medium', 'high'])
  })

  test('save mode caps how far Min raises', { options: { effortFloor: 'high' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', HIGH)
    await $.command.run({ command: 'effortless', args: 'save' })
    await c.typed('audit the payment code on your own')
    await c.at('t1', 0)
    await c.done('t1')
    await c.at('notice', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['medium', 'medium'])
  })

  test("a skill's own level leaves no Min pick", { options: { effortFloor: 'high' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', 'none')
    on('skill.prompt', (_$, e) => ({ text: e.text }))
    const at = async (turnId: string, effort: 'low' | 'xhigh') => {
      for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-opus-5-5', effort, messageCount: 1 })) {
        // drain
      }
    }
    await c.typed('/session-handoff now')
    await $.skill.prompt({ skill: 'session-handoff', text: 'the skill', frontmatter: { effort: 'low' }, source: 'user' } as never)
    // The app sends the skill's low, and the next turn its own xhigh: neither is taken for a level under the Min.
    await at('t1', 'low')
    await c.done('t1')
    await at('notice', 'xhigh')
    expect(c.sent.map(s => s.effort)).toEqual(['low', 'xhigh'])
  })

  test('a named level and Auto off stay outside Min', { options: { effortFloor: 'max' } } as never, async ($, on) => {
    const c = chat($, on, 'claude-opus-5-5', 'none')
    on('tool.call', () => ({ result: 'ok', isError: false }) as never)
    on('classic.PostModelSwitch', () => ({}) as never)
    // Auto off: the app's own level goes out, and no pick is made for it.
    await $.command.run({ command: 'effortless', args: 'auto' })
    await c.typed('fix the typo in the README')
    await c.at('t1', 0)
    await c.done('t1')
    expect(c.log()).not.toContain('under your Min')
    await $.command.run({ command: 'effortless', args: 'auto' })
    // A named low holds after a break, on a turn nobody typed and for a message no judge answers.
    await c.typed('low effort: and the other typo')
    await c.at('t2', 0)
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await c.at('t2', 1)
    await c.done('t2')
    await c.at('notice', 0)
    await c.done('notice')
    await c.typed('and the third one')
    await c.at('t3', 0)
    await c.done('t3')
    // One typed mid-turn runs its own turn at it.
    await c.typed('max effort: audit the payment code')
    await c.at('t4', 0)
    await $.prompt.submit({ text: 'low effort: no, keep it quick', wait: false, origin: { kind: 'composer' }, turnId: 't4' } as never)
    await c.done('t4')
    await c.at('carried', 0)
    await c.done('carried')
    // Auto off and on again, and a switch to Fable 5.2: the named low still holds.
    await $.command.run({ command: 'effortless', args: 'auto' })
    await $.command.run({ command: 'effortless', args: 'auto' })
    await $.classic.PostModelSwitch({ from_model: 'claude-opus-5-5', to_model: 'claude-fable-5-2' } as never)
    await c.at('notice2', 0, 'claude-fable-5-2')
    await c.done('notice2')
    // A go-ahead keeps the app's own level, not the named one (as before EFR-15): the Min holds for it.
    await c.typed('continue')
    await c.at('t5', 0)
    expect(c.sent.map(s => s.effort)).toEqual(['high', 'low', 'low', 'low', 'low', 'max', 'low', 'low', 'max'])
  })
})

describe('keys', () => {
  test('auto never opens ~/.config/jev/.env: it judges with Haiku', async ($, on) => {
    engine(on, { USERPROFILE: 'C:/Users/x' })
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    const read: string[] = []
    on('fs.read', (_$, e) => {
      read.push(e.path)
      return { value: 'TYPESAFE_API_KEY=secret' } as never
    })
    await $.prompt.submit({ text: 'hello there', wait: false, origin: { kind: 'composer' } })
    expect(read.filter(path => path.includes('.env'))).toEqual([])
    expect(asked.length).toBe(1)
  })
})

describe('setup guide', () => {
  const DESK = { plugin: 'effortless', surface: 'desktop', ...BAND } as never
  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }
  const settings = (on: On) => {
    const set: { key: string; value: unknown }[] = []
    on('config.set', (_$, e) => {
      set.push({ key: e.key, value: e.value })
      return { value: e.value } as never
    })
    return set
  }
  const toasts = (on: On) => {
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    return said
  }

  test('an app with no /config row for the plugin: the choices are kept in the store and come back next session', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('config.set', () => ({ deny: 'no /config row with key effortless.judge ($.config.list names them)' }) as never)
    const said = toasts(on)
    await start($, on)
    const band = await $.ui.mount(DESK)
    await band.press({ key: 'setup-haiku' })
    await band.press({ key: 'setup-next' })
    await band.press({ key: 'setup-next' })
    await band.press({ key: 'setup-next' })
    await band.press({ key: 'setup-done' })
    await band.unmount()
    await mocked.advance(16_000)
    expect(said.join(' ')).not.toContain('could not save')
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    await $.command.run({ command: 'effortless', args: 'settings' })
    const panel = await $.ui.mount(DESK)
    expect(await drawn(panel)).toContain('Haiku')
    await panel.press({ key: 'settings-card-judge' })
    expect(await drawn(panel)).toContain('Haiku only')
    expect(await drawn(panel)).not.toContain('custom')
    await panel.unmount()
  })

  test('the steps run judge, lean, handoff, done; Back goes one step back', () => {
    expect(setupNext('pick')).toBe('lean')
    expect(setupNext('jev')).toBe('lean')
    expect(setupNext('lean')).toBe('handoff')
    expect(setupNext('handoff')).toBe('look')
    expect(setupNext('look')).toBe('done')
    expect(setupNext('done')).toBeNull()
    expect(setupBack('pick')).toBeNull()
    expect(setupBack('jev')).toBe('pick')
    expect(setupBack('lean')).toBe('pick')
    expect(setupBack('look')).toBe('handoff')
    expect(setupBack('done')).toBe('look')
    expect(setupCounter('jev')).toBe('1/4')
    expect(setupCounter('handoff')).toBe('3/4')
    expect(setupCounter('look')).toBe('4/4')
    expect(setupCounter('done')).toBe('')
  })

  test('opens by itself the first time; the choices are saved together at Done, which closes it for good', async ($, on) => {
    engine(on)
    mock.clock(on)
    const set = settings(on)
    const said = toasts(on)
    await start($, on)
    const band = await $.ui.mount(DESK)
    expect(await band.find({ key: 'setup-haiku' })).toBeDefined()
    expect(await band.find({ key: 'setup-custom' })).toBeUndefined()
    expect(await band.find({ key: 'setup-back' })).toBeUndefined()
    await clickable(band, 'setup-actions')
    // Branded: the name in the footer's purple, the step counter beside it.
    expect(await drawn(band)).toContain('"color":"#a79cf7"')
    expect(await drawn(band)).toContain('✦ effortless setup  1/4')
    expect(await drawn(band)).toContain('Just Haiku (no key)')
    // The right side: a still SVG (every click redraws the band, and a redrawn animation flickers) with the gradient.
    const first = await drawn(band)
    expect(first).toContain('"type":"Svg"')
    expect(first).not.toContain('"isInteractive":true')
    expect(first).toContain('linearGradient')
    await band.press({ key: 'setup-haiku' })
    // Nothing is saved yet: each saved setting reloads the plugin and puts a notice in the chat.
    expect(set).toEqual([])
    expect(said.join(' ')).toContain('Haiku 5.5 judges')

    // 2/4 the lean: each stop is named and says what it does; the track lights toward the marker.
    expect(await drawn(band)).toContain('2/4')
    expect(await drawn(band)).toContain('Balanced: ')
    await band.press({ key: 'setup-bias4' })
    expect(await drawn(band)).toContain('Smartest: ')
    expect(await drawn(band)).toContain('{"color":"#a79cf7"},"children":["──"]')
    await band.press({ key: 'setup-next' })

    // 3/4 the handoff: the installed skills to pick from.
    expect(await drawn(band)).toContain('3/4')
    expect(await drawn(band)).toContain('/session-handoff')
    await band.select({ key: 'setup-skill', value: 'session-handoff' })
    await band.press({ key: 'setup-next' })

    // 4/4 the look: match Claude Code, dark or light. Light is picked here.
    expect(await drawn(band)).toContain('4/4')
    expect(await drawn(band)).toContain('Dark or light panels?')
    expect(await drawn(band)).toContain('◉ Match Claude Code')
    await band.press({ key: 'setup-look-light' })
    expect(await drawn(band)).toContain('◉ Light')
    await band.press({ key: 'setup-next' })

    // The last word: the footer's buttons and Fable; no step of ticks. Back goes to the look step.
    expect(await drawn(band)).toContain('Auto pauses on Fable')
    expect(await band.find({ key: 'setup-box-timer' })).toBeUndefined()
    await band.press({ key: 'setup-back' })
    expect(await drawn(band)).toContain('4/4')
    await band.press({ key: 'setup-next' })
    expect(set).toEqual([])
    await band.press({ key: 'setup-done' })
    expect(set).toEqual([
      { key: 'effortless.effortBias', value: '2' },
      { key: 'effortless.handoffSkill', value: 'session-handoff' },
      { key: 'effortless.appearance', value: 'light' },
    ])
    await band.unmount()
    await appOwnsDrawing($, DESK)

    // A new session: the guide stays closed; /effortless setup opens it again.
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    await appOwnsDrawing($, DESK)
    await $.command.run({ command: 'effortless', args: 'setup' })
    const again = await $.ui.mount(DESK)
    expect(await again.find({ key: 'setup-jev' })).toBeDefined()
    await again.unmount()
  })

  test('Jev without a key asks for it in the band; Skip goes on to the lean, Back returns to the pick', async ($, on) => {
    engine(on)
    mock.clock(on)
    const set = settings(on)
    await start($, on)
    const band = await $.ui.mount(DESK)
    await band.press({ key: 'setup-jev' })
    expect(set).toEqual([])
    expect(await drawn(band)).toContain('typesafe.ai')
    expect(await drawn(band)).toContain('typesafe.ai')
    expect(await band.find({ key: 'setup-key' })).toBeDefined()
    expect(await band.find({ key: 'setup-haiku' })).toBeUndefined()
    await band.press({ key: 'setup-skip' })
    expect(await band.find({ key: 'setup-bias2' })).toBeDefined()
    await band.press({ key: 'setup-back' })
    expect(await band.find({ key: 'setup-jev' })).toBeDefined()
    // The cross keeps what was picked so far.
    await band.press({ key: 'setup-close' })
    expect(set).toEqual([{ key: 'effortless.judge', value: 'jev' }])
    await band.unmount()
  })

  test('Skip on the judge keeps the default judge and moves on; the footer then shows the gear', async ($, on) => {
    engine(on)
    mock.clock(on)
    const set = settings(on)
    await start($, on)
    const band = await $.ui.mount(DESK)
    await band.press({ key: 'setup-skip' })
    expect(set).toEqual([])
    expect(await drawn(band)).toContain('2/4')
    await band.press({ key: 'setup-close' })
    await band.unmount()
    const footer = await $.ui.mount(FOOTER)
    expect(await footer.find({ key: 'setup' })).toBeUndefined()
    expect(await footer.find({ key: 'settings' })).toBeDefined()
    await footer.unmount()
  })

  test('Jev with a key already in the environment needs no second step', async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    settings(on)
    const said = toasts(on)
    await start($, on)
    const band = await $.ui.mount(DESK)
    await band.press({ key: 'setup-jev' })
    expect(said.join(' ')).toContain('Jev judges')
    expect(await drawn(band)).toContain('2/4')
    await band.press({ key: 'setup-close' })
    await band.unmount()
    await appOwnsDrawing($, DESK)
  })
})

describe('judge failures are said', () => {
  test('judgeFailure names the cause', () => {
    expect(judgeFailure('Jev', 402)).toContain('out of credits')
    expect(judgeFailure('Jev', 429)).toContain('rate limited')
    expect(judgeFailure('Jev', 401)).toContain('rejected the key')
    expect(judgeFailure('Jev', 'timeout')).toContain('did not answer')
  })

  test('Jev out of credits: the person is told once, and Haiku judges', { options: { judge: 'auto' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    on('http.fetch', () => ({ value: { status: 402, ok: false, headers: {}, text: 'payment required' } }))
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    await $.prompt.submit({ text: 'first question here', wait: false, origin: { kind: 'composer' } })
    await $.prompt.submit({ text: 'second question here', wait: false, origin: { kind: 'composer' } })
    expect(asked.length).toBe(2)
    expect(said.filter(t => t.includes('out of credits')).length).toBe(1)
    expect(said[0]).toContain('Haiku judges for now')
  })
})

describe('judge benchmark', () => {
  const c = (id: string, ok: ('low' | 'medium' | 'high')[], message = 'do a thing please') =>
    ({ id, kind: 'k', current: { model: 'sonnet', effort: 'medium' }, message, ok }) as never

  test('grades an answer as right, too low, too high or missing', () => {
    expect(benchGrade(c('a', ['medium', 'high']), 'high')).toBe('hit')
    expect(benchGrade(c('a', ['medium', 'high']), 'low')).toBe('under')
    expect(benchGrade(c('a', ['low']), 'xhigh')).toBe('over')
    expect(benchGrade(c('a', ['low']), undefined)).toBe('none')
  })

  test('the report counts per judge and lists the misses', () => {
    const cases = [c('a', ['low']), c('b', ['high'])]
    const report = benchReport(cases, [
      { id: 'a', judge: 'haiku', effort: 'low', ms: 300, tokens: 10 },
      { id: 'b', judge: 'haiku', effort: 'medium', ms: 500, tokens: 10 },
    ])
    expect(report).toContain('| haiku | 50% | 1 | 0 | 0 | 500 |')
    expect(report).toContain('haiku b: said medium, wanted high')
  })

  test('/effortless bench runs every case through Haiku, keeps follow-ups, and writes the report', async ($, on) => {
    engine(on)
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    const cases = { cases: [c('a', ['low'], 'rename foo to bar in utils.ts'), c('f', ['medium'], 'go')] }
    on('fs.read', (_$, e) => ({ value: String(e.path).endsWith('judge-cases.json') ? JSON.stringify(cases) : '' }) as never)
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const res = await $.command.run({ command: 'effortless', args: 'bench' })
    expect(asked.length).toBe(1)
    expect(res.text).toContain('| haiku | 100% |')
    expect(res.text).toContain('| always medium |')
    expect(Object.keys(written).some(p => p.endsWith('.md'))).toBe(true)
  })
})

describe('short answers to a question', () => {
  test('a short reply after a question goes to the judge; between two steps it keeps the effort', () => {
    const asked = 'user: tidy up\nassistant: Done. Should I archive it?'
    const told = 'user: add export\nassistant: Added the button. Next I wire it up.'
    expect(endsOnQuestion(asked)).toBe(true)
    expect(endsOnQuestion(told)).toBe(false)
    expect(endsOnQuestion('')).toBe(false)
    expect(keepsEffort('yes', asked)).toBe(false)
    expect(keepsEffort('go', told)).toBe(true)
    expect(keepsEffort('build the whole thing', told)).toBe(false)
  })

  test('"yes" to "should I archive it?" is judged, not kept', async ($, on) => {
    const said: { role: string; text: string }[] = []
    engine(on, {}, 'claude-sonnet-5-5', said)
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"high","why":"x"}')
    await $.prompt.submit({ text: 'refactor the sync engine end to end', wait: false, origin: { kind: 'composer' } })
    said.push({ role: 'assistant', text: 'Done. Should I archive the old branch?' })
    await $.prompt.submit({ text: 'yes', wait: false, origin: { kind: 'composer' } })
    expect(asked.length).toBe(2)
  })

  test('Jev unsure: its answer stands, Haiku is not asked', { options: { judge: 'auto' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' }, 'claude-sonnet-5-5')
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: jevReply('high', 0.3, 'sonnet') } }))
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'show me the last five commits please', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(asked.length).toBe(0)
    expect(sent[0]?.effort).toBe('high')
  })

  test('a lean down (effortBias -1) does not send less than the lookup floor, even when Jev picked the floor itself', { options: { judge: 'jev', effortBias: '-1' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' }, 'claude-sonnet-5-5')
    mock.clock(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    const reply = JSON.stringify({ answers: { effort: { choice: 'medium', confidence: 0.4 }, continues_work: { noul: 0.1 }, needs_lookup: { noul: 0.8 } } })
    on('http.fetch', () => ({ value: { status: 200, ok: true, headers: {}, text: reply } }))
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'why does the nightly sync fail on staging', wait: false, origin: { kind: 'composer' } })
    await step($)
    expect(sent[0]?.effort).toBe('medium')
  })

  test('with modelAuto on, Jev is asked the model question too', { options: { judge: 'auto', modelAuto: 'on' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' }, 'claude-sonnet-5-5')
    mock.clock(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    const bodies: Record<string, any>[] = []
    on('http.fetch', (_$, e) => {
      bodies.push(JSON.parse(String(e.init?.body)))
      return { value: { status: 200, ok: true, headers: {}, text: jevReply('medium', 0.9, 'sonnet') } }
    })
    await $.prompt.submit({ text: 'show me the last five commits please', wait: false, origin: { kind: 'composer' } })
    expect(bodies[0].questions.model.type).toBe('choice')
  })
})

describe('images', () => {
  test('the judge is told what the message carries', () => {
    expect(withAttachments('fix this', [{ type: 'image' }, { type: 'image' }])).toContain('[The message comes with 2 images to look at.]')
    expect(withAttachments('fix this')).toBe('fix this')
  })

  test('"fix this" with a screenshot is judged, not kept as a follow-up', async ($, on) => {
    engine(on, {}, 'claude-sonnet-5-5')
    mock.clock(on)
    const asked = judgeSays(on, '{"model":"sonnet","effort":"medium","why":"x"}')
    await $.prompt.submit({ text: 'refactor the sync engine end to end', wait: false, origin: { kind: 'composer' } })
    await $.prompt.submit({ text: 'fix this', wait: false, origin: { kind: 'composer' }, attachments: [{ type: 'image', mediaType: 'image/png' }] } as never)
    expect(asked.length).toBe(2)
    expect(asked[1]).toContain('1 image')
  })
})

describe('compaction by Haiku', () => {
  const SUMMARY = '1. Primary request: rename userId across the app. ' + 'Details. '.repeat(40)
  const said = [
    { role: 'user', text: 'rename this variable to userId', toolUses: [] },
    { role: 'assistant', text: 'Renamed in 4 files.', toolUses: [{ tool_use_id: 't1', tool: 'Edit', input: { file_path: 'a.ts' }, text: 'x'.repeat(5000) }] },
  ]
  /** Claude Code's own compaction beneath the mod, and whether it ran. */
  const core = (on: On) => {
    const ran = { core: 0 }
    on('session.compact', (_$, e) => {
      ran.core++
      return { messages: [{ role: 'user', text: 'core summary', toolUses: [] }] } as never
    })
    return ran
  }

  test('the last messages reach Haiku nearly whole: the code just written is not cut to 400 characters', () => {
    const code = 'x'.repeat(5000)
    const old = Array.from({ length: 10 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: `turn ${i}`, toolUses: [{ tool: 'Edit', input: { new_string: code }, text: code }] }))
    const text = compactTranscript(old as never)
    // The first message is cut, the last one is whole.
    expect(text.split('turn 0')[1].split('turn 1')[0]).toContain('more characters')
    expect(text.split('turn 9')[1]).not.toContain('more characters')
  })

  test('the transcript names each tool call and cuts long results', () => {
    // Two messages are all tail; with the tail held to the same 2000 the cut shows.
    const text = compactTranscript(said as never, 2000, 2000)
    expect(text).toContain('USER: rename this variable to userId')
    expect(text).toContain('[Edit {"file_path":"a.ts"}]')
    expect(text).toContain('[3000 more characters]')
  })

  test('Haiku 5.5 writes the summary, with the note typed after /compact; Claude Code does not compact', { options: { compactWith: 'haiku' } } as never, async ($, on) => {
    engine(on, {}, 'claude-opus-5-5', said as never)
    const ran = core(on)
    const asked: { model: string; prompt: string }[] = []
    on('model.complete', (_$, e) => {
      asked.push({ model: e.model, prompt: e.prompt })
      return { value: { isAnswered: true as const, text: SUMMARY, usage: USAGE } }
    })
    const out = (await $.session.compact({ instructions: 'keep the API decisions' })) as { messages?: { text: string }[] }
    expect(ran.core).toBe(0)
    expect(asked[0].model).toBe('claude-haiku-5-5')
    expect(asked[0].prompt).toContain('keep the API decisions')
    expect(out.messages?.[0].text).toContain('rename userId across the app')
  })

  test('when Haiku fails, Claude Code compacts as usual and a toast says why', { options: { compactWith: 'haiku' } } as never, async ($, on) => {
    engine(on)
    const ran = core(on)
    const toasts: string[] = []
    on('ui.toast', (_$, e) => {
      toasts.push(String((e as { text?: string }).text ?? JSON.stringify(e)))
      return { value: undefined } as never
    })
    on('model.complete', () => ({ value: { isAnswered: false as const, reason: 'api-error', status: 500 } }) as never)
    await $.session.compact({})
    expect(ran.core).toBe(1)
    expect(toasts.join(' ')).toContain('Haiku could not compact')
  })

  test("set to the chat's model, Claude Code compacts and Haiku is never asked", { options: { compactWith: 'session' } } as never, async ($, on) => {
    engine(on)
    const ran = core(on)
    let asked = 0
    on('model.complete', () => {
      asked++
      return { value: { isAnswered: true as const, text: SUMMARY, usage: USAGE } }
    })
    await $.session.compact({})
    expect(ran.core).toBe(1)
    expect(asked).toBe(0)
  })
})

describe('deciding glow', () => {
  const op = (svg: string | null) => Number(/\.r\{opacity:([\d.]+)/.exec(svg ?? '')?.[1] ?? NaN)
  test('rises, holds at full while deciding as a still image, then fades from full in short pieces', () => {
    const at = (end: number | null, now: number) => judgeGlowAt(1000, end, now)
    expect(at(null, 999)).toBeNull()
    expect(op(at(null, 1000))).toBe(0)
    expect(op(at(null, 1000 + JUDGE_RISE_MS / 2))).toBeGreaterThan(0.3)
    // Held: no animation at all, so an old copy drawn again cannot restart anything.
    for (const now of [1000 + JUDGE_RISE_MS, 1900, 9000]) {
      expect(at(null, now)).not.toContain('animation')
      expect(op(at(null, now))).toBe(0.85)
    }
    // A verdict after the rise: the fade starts at once, from full, in pieces of JUDGE_STEP_MS.
    expect(op(at(3000, 3000))).toBe(0.85)
    expect(at(3000, 3000)).toContain('animation:r ' + (JUDGE_PIECE_MS / 1000).toFixed(3) + 's linear forwards')
    expect(at(3000, 3000 + JUDGE_FADE_MS)).toBeNull()
    // A verdict inside the rise: the rise finishes first, so the fade never starts from half-way.
    expect(op(at(1100, 1300))).toBeLessThan(0.85)
    expect(op(at(1100, 1000 + JUDGE_RISE_MS))).toBe(0.85)
    expect(at(1100, 1000 + JUDGE_RISE_MS + JUDGE_FADE_MS)).toBeNull()
  })
  test('each piece runs along the true curve for longer than the app takes to redraw, so the fade never stands still or goes up', () => {
    const pts = (svg: string) => [...svg.matchAll(/(\d+)%\{opacity:([\d.]+)\}/g)].map(m => Number(m[2]))
    for (let t = 0; t < JUDGE_FADE_MS; t += 37) {
      const p = pts(judgeGlowSvg('fade', t))
      expect(p.length).toBe(5)
      // Starts on the curve, only goes down, and ends where the curve is at the end of the piece.
      expect(Math.abs(p[0] - judgeBrightnessAt('fade', t))).toBeLessThan(0.001)
      for (let k = 1; k < 5; k++) expect(p[k]).toBeLessThanOrEqual(p[k - 1])
      expect(Math.abs(p[4] - judgeBrightnessAt('fade', Math.min(JUDGE_FADE_MS, t + JUDGE_PIECE_MS)))).toBeLessThan(0.001)
    }
    expect(JUDGE_PIECE_MS).toBeGreaterThan(120)
    expect(pts(judgeGlowSvg('fade', JUDGE_FADE_MS - 10))[4]).toBe(0)
    expect(Math.abs(judgeBrightnessAt('fade', JUDGE_FADE_MS / 2) - 0.425)).toBeLessThan(0.001)
  })
})

describe('cold band', () => {
  test('shows above the prompt when the cache is cold, compacts in one click, and hides until the next cold', async ($, on) => {
    engine(on)
    mock.clock(on)
    on('session.compact', () => ({ value: { messages: [] } }) as never)
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const DESK = { plugin: 'effortless', surface: 'desktop', ...BAND } as never
    const guide = await $.ui.mount(DESK)
    await guide.press({ key: 'setup-haiku' })
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await $.command.run({ command: 'effortless', args: 'cold' })
    const band = await $.ui.mount(DESK)
    expect(await drawn(band)).toContain('Chat went cold')
    expect(await drawn(band)).toContain('class=\\"f\\"')
    await band.press({ key: 'cold-hide' })
    await band.unmount()
    await appOwnsDrawing($, DESK)
  })
})

describe('handoff', () => {
  test('the first message carries the handoff and what to do next', () => {
    expect(handoffMessage(' the plan ', 'continue')).toBe(
      'Handoff from the previous chat:\n\nthe plan\n\nContinue with the next step. If it is marked "needs user", say what you need and wait.',
    )
    expect(handoffMessage('x', 'confirm')).toContain('then wait for me')
    // Full: the skill saved the handoff; its last words may only say so. The new chat reads what it saved first.
    const full = handoffMessage("I've saved the handoff.", 'continue', 'session-handoff')
    expect(full).toContain('it ran /session-handoff')
    expect(full).toContain('First read the handoff /session-handoff saved')
    expect(full).toContain('HANDOFF.md')
    expect(full).toContain('Continue with the next step')
  })

  test('the prompt asks for checked work, marked user steps and git as of last check', () => {
    expect(HANDOFF_PROMPT).toContain('needs user')
    expect(HANDOFF_PROMPT).toContain('as of last check')
    expect(HANDOFF_PROMPT).toContain('Never present something planned, skipped or untested as done')
    expect(HANDOFF_PROMPT).toContain('Do not use tools')
  })

  /** Presses ⇥ in the footer, makes the choices in the handoff bar, and presses Go. */
  async function handOff($: Engine, footer: { press: (at: { key: string }) => Promise<unknown> }, keys: string[] = [], after?: string) {
    await footer.press({ key: 'handoff' })
    const bar = await $.ui.mount(DESK_BAND)
    for (const key of keys) await bar.press({ key })
    if (after) await bar.select({ key: 'handoff-after', value: after })
    await bar.press({ key: 'handoff-go' })
    await bar.unmount()
  }

  function handoffEngine(on: On, said: { role: string; text: string }[] = []) {
    mock.store(on)
    mock.env(on, { EFFORTLESS_MODEL_UI: '1' })
    on('ui.status', () => ({ value: undefined }))
    on('session.messages', () => ({ value: said }) as never)
    on('session.model', () => ({ value: 'claude-opus-5-5' }))
    on('command.list', () => ({ value: [{ name: 'model' }, { name: 'effort' }] as never }))
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    const forked: string[] = []
    on('model.fork', (_$, e) => {
      forked.push(e.prompt)
      return { value: { isAnswered: true, text: 'Goal: quick.', usage: USAGE } } as never
    })
    const ran: string[] = []
    on('command.run', (_$, e) => {
      ran.push(e.command)
      return { text: 'ok' }
    })
    const submitted: string[] = []
    on('prompt.submit', (_$, e) => {
      submitted.push(e.text)
      return { text: e.text }
    })
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    return { forked, ran, submitted }
  }

  test('⇥ opens the handoff bar; it says what happens and starts nothing until Go', async ($, on) => {
    const { forked } = handoffEngine(on)
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await footer.press({ key: 'handoff' })
    const bar = await $.ui.mount(DESK_BAND)
    await clickable(bar, 'handoff-actions')
    expect(await drawn(bar)).toContain('Handoff')
    expect(await drawn(bar)).toContain('A few seconds')
    await bar.select({ key: 'handoff-after', value: 'copy' })
    expect(await drawn(bar)).toContain('"value":"copy"')
    await mocked.advance(2500)
    expect(forked).toEqual([])
    await bar.press({ key: 'handoff-close' })
    await bar.unmount()
    const after = await $.ui.mount(DESK_BAND)
    expect(await after.find({ key: 'handoff-go' })).toBeUndefined()
    await after.unmount()
    await footer.unmount()
  })

  test('on a cold cache, Quick is written by Haiku from the transcript, not a fork that rereads the chat', async ($, on) => {
    const { forked, submitted } = handoffEngine(on, [{ role: 'user', text: 'build the thing' }, { role: 'assistant', text: 'built it' }])
    const asked: string[] = []
    on('model.complete', (_$, e) => {
      asked.push(String(e.model))
      return { value: { isAnswered: true as const, text: `Goal: from Haiku. ${'x'.repeat(120)}`, usage: USAGE } }
    })
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    await $.command.run({ command: 'effortless', args: 'cold' })
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer, ['handoff-quick'])
    await mocked.advance(2500)
    expect(forked).toEqual([])
    expect(asked.some(m => m.includes('haiku'))).toBe(true)
    expect(submitted.some(t => t.includes('Goal: from Haiku'))).toBe(true)
    await footer.unmount()
  })

  test('hotVisible: closed, the band stays away for its window and comes back once at 95%', () => {
    const heat = { kind: 'five_hour', percent: 82, resetsAt: '2026-10-10T20:00:00Z' }
    expect(hotVisible(heat, null)).toBe(true)
    const closed = { window: 'five_hour ' + Math.round(new Date(heat.resetsAt).getTime() / 900_000), percent: 82 }
    expect(hotVisible({ ...heat, percent: 91 }, closed)).toBe(false)
    expect(hotVisible({ ...heat, percent: 96 }, closed)).toBe(true)
    expect(hotVisible({ ...heat, percent: 96 }, { ...closed, percent: 96 })).toBe(false)
    expect(hotVisible({ ...heat, resetsAt: '2026-10-11T01:00:00Z' }, closed)).toBe(true)
  })

  test('with a skill set, Quick forks and Full runs the skill', { options: { handoffSkill: 'session-handoff' } } as never, async ($, on) => {
    const { forked, ran, submitted } = handoffEngine(on)
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer, ['handoff-quick'])
    await mocked.advance(2500)
    expect(forked).toEqual([HANDOFF_PROMPT])
    expect(ran).not.toContain('session-handoff')
    expect(ran).toContain('clear')
    await handOff($, footer, ['handoff-full'])
    await mocked.advance(1000)
    expect(ran).toContain('session-handoff')
    expect(forked).toHaveLength(1)
    // The skill's last words only say it saved the handoff: the new chat is told to read what it saved.
    await $.turn.complete({ turnId: 't2', answer: "I've saved the handoff.", durationMs: 1, isAborted: false, reason: 'answer' } as never)
    await mocked.advance(2500)
    expect(submitted.at(-1)).toContain('First read the handoff /session-handoff saved')
    await footer.unmount()
  })

  test('the bar opens on the choice made last', { options: { handoffSkill: 'session-handoff' } } as never, async ($, on) => {
    handoffEngine(on)
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer, ['handoff-full'], 'confirm')
    await mocked.advance(1000)
    await $.turn.complete({ turnId: 't1', answer: 'Goal: full.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    await mocked.advance(1500)
    await footer.press({ key: 'handoff' })
    const bar = await $.ui.mount(DESK_BAND)
    expect(await drawn(bar)).toContain('"/session-handoff"')
    expect(await drawn(bar)).toContain('"value":"confirm"')
    await bar.unmount()
    await footer.unmount()
  })

  test("without a skill, Full is effortless's own: a turn that checks git and saves HANDOFF.md, no fork", async ($, on) => {
    const { forked, submitted } = handoffEngine(on)
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await footer.press({ key: 'handoff' })
    const bar = await $.ui.mount(DESK_BAND)
    await bar.press({ key: 'handoff-full' })
    expect(await drawn(bar)).toContain('Saves HANDOFF.md')
    await bar.press({ key: 'handoff-go' })
    await mocked.advance(2500)
    expect(forked).toEqual([])
    expect(submitted.some(t => t.includes('Rewrite HANDOFF.md'))).toBe(true)
    await bar.unmount()
    await footer.unmount()
  })

  test('Keep chat & copy copies the handoff and clears nothing', async ($, on) => {
    const { ran, submitted } = handoffEngine(on)
    const copied: string[] = []
    on('ui.copy', (_$, e) => {
      copied.push(e.text)
      return { value: { isCopied: true } } as never
    })
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer, [], 'copy')
    await mocked.advance(2500)
    expect(copied).toHaveLength(1)
    expect(copied[0]).toContain('Goal: quick.')
    expect(copied[0]).toContain('Continue with the next step.')
    expect(ran).not.toContain('clear')
    expect(submitted).toEqual([])
    await footer.unmount()
  })

  test('a handoff card shows above the prompt, not under the reply: handing off, then landed, gone after the next message', async ($, on) => {
    handoffEngine(on)
    on('ui.copy', () => ({ value: { isCopied: true } }) as never)
    on('ui.render', { component: 'AssistantMessage' }, (h, e) => {
      const { Text } = h.ui.resolve(e)
      return Text({ children: e.props.text } as never) as never
    })
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const reply = (text: string) =>
      ({ plugin: 'effortless', surface: 'desktop', component: 'AssistantMessage', props: { text, isFirstOfReply: true } }) as never
    await $.turn.complete({ turnId: 't1', answer: 'Last reply.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    const footer = await $.ui.mount(FOOTER)
    await footer.press({ key: 'handoff' })
    const bar = await $.ui.mount(DESK_BAND)
    await bar.select({ key: 'handoff-after', value: 'copy' })
    await bar.press({ key: 'handoff-go' })
    await bar.unmount()
    // The first-run guide comes before the card: closed here.
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    const under = await $.ui.mount(reply('Last reply.'))
    expect(await under.find({ key: 'reply-handoff' })).toBeUndefined()
    await under.unmount()
    const during = await $.ui.mount(DESK_BAND)
    expect(await drawn(during)).toContain('Handing off')
    await during.unmount()
    await mocked.advance(2500)
    const landed = await $.ui.mount(DESK_BAND)
    expect(await drawn(landed)).toContain('Handoff copied')
    expect(await landed.find({ key: 'card-close' })).toBeDefined()
    await landed.unmount()
    await $.prompt.submit({ text: 'next', wait: false, origin: { kind: 'composer' } })
    await $.turn.complete({ turnId: 't2', answer: 'Next reply.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    // The card is gone: the band draws whatever else it has, or nothing.
    const after = await $.ui.mount(DESK_BAND).catch(() => null)
    expect(after ? await after.find({ key: 'reply-handoff' }) : undefined).toBeUndefined()
    await after?.unmount()
    await footer.unmount()
  })

  test('if the clipboard refuses, the handoff goes in the prompt box', async ($, on) => {
    const { ran } = handoffEngine(on)
    on('ui.copy', () => ({ value: { isCopied: false, reason: 'no clipboard' } }) as never)
    const filled: string[] = []
    on('prompt.fill', (_$, e) => {
      filled.push(e.text)
      return { isFilled: true } as never
    })
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer, [], 'copy')
    await mocked.advance(2500)
    expect(filled.join('')).toContain('Goal: quick.')
    expect(ran).not.toContain('clear')
    await footer.unmount()
  })

  test('the handoff is written by a fork: no turn in the chat, then cleared and sent', async ($, on) => {
    mock.store(on)
    mock.env(on, { EFFORTLESS_MODEL_UI: '1' })
    on('ui.status', () => ({ value: undefined }))
    on('session.messages', () => ({ value: [] }) as never)
    on('session.model', () => ({ value: 'claude-opus-5-5' }))
    on('command.list', () => ({ value: [{ name: 'model' }, { name: 'effort' }] as never }))
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    const forked: string[] = []
    on('model.fork', (_$, e) => {
      forked.push(e.prompt)
      return { value: { isAnswered: true, text: 'Goal: fork it. Next: ship.', usage: USAGE } } as never
    })
    const ran: string[] = []
    on('command.run', (_$, e) => {
      ran.push(e.command)
      return { text: 'ok' }
    })
    const submitted: string[] = []
    on('prompt.submit', (_$, e) => {
      submitted.push(e.text)
      return { text: e.text }
    })
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer)
    await mocked.advance(1000)
    expect(forked).toEqual([HANDOFF_PROMPT])
    expect(submitted).not.toContain(HANDOFF_PROMPT)
    await mocked.advance(1500)
    expect(ran).toContain('clear')
    expect(submitted.at(-1)).toContain('Goal: fork it. Next: ship.')
    await footer.unmount()
  })

  test('without a fork (no reply yet, or it failed) the handoff is written as a turn, then cleared and sent', async ($, on) => {
    // engine() without its prompt.submit, so this test can see what the mod sends.
    mock.store(on)
    mock.env(on, { EFFORTLESS_MODEL_UI: '1' })
    on('ui.status', () => ({ value: undefined }))
    on('session.messages', () => ({ value: [] }) as never)
    on('session.model', () => ({ value: 'claude-opus-5-5' }))
    on('command.list', () => ({ value: [{ name: 'model' }, { name: 'effort' }] as never }))
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    const ran: string[] = []
    on('command.run', (_$, e) => {
      ran.push(e.command)
      return { text: 'ok' }
    })
    const submitted: string[] = []
    on('prompt.submit', (_$, e) => {
      submitted.push(e.text)
      return { text: e.text }
    })
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer)
    await mocked.advance(1000)
    expect(submitted.at(-1)).toBe(HANDOFF_PROMPT)
    await $.turn.complete({ turnId: 't9', answer: 'Goal: ship it. Next: tests.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    await mocked.advance(1500)
    expect(ran).toContain('clear')
    expect(submitted.at(-1)).toContain('Goal: ship it. Next: tests.')
    expect(submitted.at(-1)).toContain('Continue with the next step.')
    await footer.unmount()
  })

  test('a fork that writes nothing says why: in a toast and in /effortless debug, and the turn takes over', async ($, on) => {
    mock.store(on)
    mock.env(on, { EFFORTLESS_MODEL_UI: '1' })
    on('ui.status', () => ({ value: undefined }))
    on('session.messages', () => ({ value: [] }) as never)
    on('session.model', () => ({ value: 'claude-opus-5-5' }))
    on('command.list', () => ({ value: [{ name: 'model' }, { name: 'effort' }] as never }))
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    on('model.fork', () => ({ value: { isAnswered: false, reason: 'api-error', status: 529, error: 'overloaded', usage: USAGE } }) as never)
    on('command.run', () => ({ text: 'ok' }))
    const submitted: string[] = []
    on('prompt.submit', (_$, e) => {
      submitted.push(e.text)
      return { text: e.text }
    })
    const toasts: string[] = []
    on('ui.toast', (_$, e) => {
      toasts.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    const mocked = mock.clock(on)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const footer = await $.ui.mount(FOOTER)
    await handOff($, footer)
    await mocked.advance(1000)
    expect(submitted.at(-1)).toBe(HANDOFF_PROMPT)
    expect(toasts.join(' ')).toContain('api-error 529 overloaded')
    const debug = String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    expect(debug).toContain('last fork: api-error 529 overloaded')
    await footer.unmount()
  })

  test('the fork outcome names the reason, or what an answer cost', () => {
    expect(forkOutcome({ isAnswered: false, reason: 'nothing-to-fork' }, 0)).toBe('nothing-to-fork (0.0s)')
    expect(forkOutcome({ isAnswered: false, reason: 'aborted', usage: USAGE }, 2500)).toBe('aborted (2.5s)')
    expect(forkOutcome({ isAnswered: false, reason: 'api-error', status: null, error: 'unknown', usage: USAGE }, 0)).toBe('api-error no response unknown (0.0s)')
    expect(forkOutcome(new Error('refused from a timer'), 100)).toBe('threw: refused from a timer (0.1s)')
    const usage = { input_tokens: 10, output_tokens: 700, cache_read_input_tokens: 90, cache_creation_input_tokens: 0 }
    expect(forkOutcome({ isAnswered: true, text: 'Goal', usage }, 4000)).toBe('answered, 700 out, 90% cached (4.0s)')
    expect(forkOutcome({ isAnswered: true, text: '  ', usage }, 0)).toBe('answered with blank text (0.0s)')
  })
})

describe('swamp band and setup entry', () => {
  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }

  test('the swamp band waits for the threshold set: 21% of a 1M window is not swamped at the default 70%', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 208_000, window: 1_000_000, percent: 21 } } }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    // Nothing to draw above the prompt: the engine has no band to mount.
    const band = await $.ui.mount(DESK_BAND).catch(() => null)
    expect(band ? await drawn(band) : '').not.toContain('Chat is getting swamped')
    await band?.unmount()
  })

  test('at a 20% threshold the same chat is swamped', { options: { swampAt: '20' } } as never, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 208_000, window: 1_000_000, percent: 21 } } }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Chat is getting swamped')
    await band.unmount()
  })

  test('a swamped context shows Compact and Handoff above the prompt; closing hides it until the context grows', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    let tokens = 180_000
    on('session.usage', () => ({ value: { context: { tokens, window: 250_000, percent: Math.round(tokens / 2_500) } } }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Chat is getting swamped')
    expect(await drawn(band)).toContain('180k tokens')
    expect(await band.find({ key: 'swamp-compact' })).toBeDefined()
    expect(await band.find({ key: 'swamp-handoff' })).toBeDefined()
    await band.press({ key: 'swamp-close' })
    await band.unmount()
    await appOwnsDrawing($, DESK_BAND)
    tokens = 240_000
    await mocked.advance(16_000)
    const again = await $.ui.mount(DESK_BAND)
    expect(await drawn(again)).toContain('240k tokens')
    await again.unmount()
  })

  test('the swamp band waits while a turn runs and comes back when it ends', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('turn.complete', () => ({ text: '' }) as never)
    on('session.usage', () => ({ value: { context: { tokens: 200_000, window: 250_000, percent: 80 } } }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    await $.prompt.submit({ text: '/status', wait: false, origin: { kind: 'composer' } })
    const busy = await $.ui.mount(DESK_BAND).catch(() => null)
    expect(busy ? await drawn(busy) : '').not.toContain('Chat is getting swamped')
    await busy?.unmount()
    await $.turn.complete({ turnId: 't1', answer: 'Done.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    const after = await $.ui.mount(DESK_BAND)
    expect(await drawn(after)).toContain('Chat is getting swamped')
    await after.unmount()
  })

  test('while compacting, the swamp band steps aside: the card under the reply says it', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    let release = () => {}
    on('command.run', (_$, e) => {
      if (e.command !== 'compact') return { text: 'ok' }
      return new Promise(resolve => {
        release = () => resolve({ text: 'ok' })
      }) as never
    })
    on('session.usage', () => ({ value: { context: { tokens: 200_000, window: 250_000, percent: 80 } } }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    await band.press({ key: 'swamp-compact' })
    const pressed = band.press({ key: 'compact-go' })
    await mocked.advance(100)
    const during = await $.ui.mount(DESK_BAND).catch(() => null)
    expect(during ? await drawn(during) : '').not.toContain('Chat is getting swamped')
    expect(await during?.find({ key: 'swamp-compact' })).toBeUndefined()
    release()
    await pressed
    await during?.unmount()
    await band.unmount()
  })

  test('Compact shows its card above the prompt at once: Compacting while it runs, then Compact complete until the next reply', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    let release = () => {}
    on('command.run', (_$, e) => {
      if (e.command !== 'compact') return { text: 'ok' }
      return new Promise(resolve => {
        release = () => resolve({ text: 'ok' })
      }) as never
    })
    on('session.usage', () => ({ value: { context: { tokens: 200_000, window: 250_000, percent: 80 } } }) as never)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    on('ui.render', { component: 'AssistantMessage' }, (h, e) => {
      const { Text } = h.ui.resolve(e)
      return Text({ children: e.props.text } as never) as never
    })
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    await $.turn.complete({ turnId: 't1', answer: 'Last reply.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    const reply = () => $.ui.mount({ plugin: 'effortless', surface: 'desktop', component: 'AssistantMessage', props: { text: 'Last reply.', isFirstOfReply: true } } as never)
    const band = await $.ui.mount(DESK_BAND)
    await band.press({ key: 'swamp-compact' })
    const pressed = band.press({ key: 'compact-go' })
    await mocked.advance(100)
    expect(await drawn(band)).toContain('Compacting…')
    // Not under the old reply: after a compact no reply sits past the boundary.
    const during = await reply()
    expect(await during.find({ key: 'reply-handoff' })).toBeUndefined()
    await during.unmount()
    release()
    await pressed
    expect(await drawn(band)).toContain('Compact complete')
    await band.unmount()
    // The first reply after it takes it away.
    await $.turn.complete({ turnId: 't2', answer: 'Next reply.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    const later = await $.ui.mount(DESK_BAND)
    expect(await drawn(later)).not.toContain('Compact complete')
    await later.unmount()
  })

  test('a swamped chat draws no card under the reply: the band above the prompt says it', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 200_000, window: 250_000, percent: 80 } } }) as never)
    on('turn.complete', (_$, e) => ({ text: e.answer }))
    // The app's own drawing of a reply block, beneath the plugin.
    on('ui.render', { component: 'AssistantMessage' }, (h, e) => {
      const { Text } = h.ui.resolve(e)
      return Text({ children: e.props.text } as never) as never
    })
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    await $.turn.complete({ turnId: 't1', answer: 'First answer.', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    const reply = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', component: 'AssistantMessage', props: { text: 'First answer.', isFirstOfReply: true } } as never)
    expect(await reply.find({ key: 'reply-warn' })).toBeUndefined()
    expect(await drawn(reply)).not.toContain('swamped')
    await reply.unmount()
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Chat is getting swamped')
    await band.unmount()
  })

  test('/effortless save switches save mode on and off', async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    expect(String((await $.command.run({ command: 'effortless', args: 'save' })).text)).toContain('save mode on')
    expect(String((await $.command.run({ command: 'effortless', args: 'save' })).text)).toContain('save mode off')
  })

  test('save mode paints the footer level ember; off again, it is purple', async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    await $.command.run({ command: 'effortless', args: 'save' })
    const footer = await $.ui.mount(FOOTER)
    expect(await drawn(footer)).toContain('"color":"#f08a3c"')
    await $.command.run({ command: 'effortless', args: 'save' })
    await footer.unmount()
    const again = await $.ui.mount(FOOTER)
    const text = await drawn(again)
    expect(text).not.toContain('"color":"#f08a3c"')
    expect(text).toContain('"color":"#a79cf7"')
    await again.unmount()
  })

  test('the setup can be closed with the cross; the footer then offers Setup, which opens it again', async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await appOwnsDrawing($, DESK_BAND)
    const footer = await $.ui.mount(FOOTER)
    expect(await footer.find({ key: 'setup' })).toBeDefined()
    await footer.press({ key: 'setup' })
    const reopened = await $.ui.mount(DESK_BAND)
    expect(await reopened.find({ key: 'setup-jev' })).toBeDefined()
    await reopened.press({ key: 'setup-haiku' })
    await reopened.press({ key: 'setup-close' })
    await reopened.unmount()
    expect(await footer.find({ key: 'setup' })).toBeUndefined()
    // Once set up, the same place is a gear that opens the settings panel.
    await footer.press({ key: 'settings' })
    const panel = await $.ui.mount(DESK_BAND)
    expect(await drawn(panel)).toContain('"key":"settings-title"')
    await panel.unmount()
    await footer.unmount()
  })
})

describe('running hot and judge down', () => {
  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }

  test('save mode caps at medium, and reset times read short', () => {
    expect(capped('xhigh', true)).toBe('medium')
    expect(capped('low', true)).toBe('low')
    expect(capped('xhigh', false)).toBe('xhigh')
    const now = new Date('2026-10-06T10:00:00').getTime()
    expect(resetLabel('2026-10-06T14:20:00', now)).toBe('14:20')
    expect(resetLabel(null, now)).toBe('')
  })

  test('a limit past 80% shows the running-hot band; save mode can be switched on', async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 1000, window: 200_000, percent: 1 }, rateLimits: [
      { kind: 'five_hour', percentUsed: 84, resetsAt: '2026-10-06T14:20:00Z' },
      { kind: 'seven_day', percentUsed: 40 },
    ] } }) as never)
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Running hot')
    expect(await drawn(band)).toContain('84% of your 5h limit used')
    await band.press({ key: 'hot-save' })
    expect(said.join(' ')).toContain('save mode on')
    await band.unmount()
  })

  test('a failing judge shows the judge-down band until it answers again', { options: { judge: 'auto' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    judgeSays(on, '{"model":"sonnet","effort":"low","why":"x"}')
    let status = 402
    on('http.fetch', () => ({ value: status === 200
      ? { status: 200, ok: true, headers: {}, text: jevReply('high', 0.9, 'sonnet') }
      : { status, ok: false, headers: {}, text: 'payment required' } }))
    on('ui.toast', () => ({ value: undefined }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await $.prompt.submit({ text: 'refactor the sync engine end to end', wait: false, origin: { kind: 'composer' } })
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Judge down')
    expect(await drawn(band)).toContain('out of credits')
    await band.unmount()
    status = 200
    await $.prompt.submit({ text: 'now write tests for the queue module', wait: false, origin: { kind: 'composer' } })
    await appOwnsDrawing($, DESK_BAND)
  })
})

describe('settings panel', () => {
  test('Test asks the picked judge one sample and says if it answered, or why not', { options: { layout: 'default' } } as never, async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    let status = 200
    const toasts: string[] = []
    on('ui.toast', (_$, e) => {
      toasts.push(String(e))
      return { value: undefined } as never
    })
    on('http.fetch', () => ({ value: { status, ok: status === 200, headers: {}, text: status === 200 ? jevReply('low') : 'no' } }))
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    const band = await $.ui.mount(DESK_BAND)
    await band.press({ key: 'dash-settings' })
    await band.press({ key: 'settings-card-judge' })
    await band.select({ key: 'settings-judge-pick', value: 'auto' })
    await band.press({ key: 'settings-judge-test' })
    const result = async () => (await band.findAll({ type: 'Text' })).map(t => t.text).find(t => /^[✓✗]/.test(t))
    expect(await result()).toContain('✓ Jev answered: low in')
    status = 401
    await band.press({ key: 'settings-judge-test' })
    expect(await result()).toBe('✗ Jev rejected the key (401)')
    // A test warns nobody: no toast, no judge-down band.
    expect(toasts).toEqual([])
    await band.unmount()
  })

  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }

  test('the slider tips only close calls; floor and ceiling clamp; the key line is set in place', () => {
    expect(tipped('medium', 0.6, 1)).toBe('high')
    expect(tipped('medium', 0.9, 1)).toBe('medium')
    expect(tipped('medium', 0.8, 1)).toBe('medium')
    expect(tipped('medium', 0.8, 2)).toBe('high')
    expect(tipped('medium', 0.6, -1)).toBe('low')
    expect(tipped('low', 0.3, -2)).toBe('low')
    expect(tipped('medium', undefined, 2)).toBe('medium')
    expect(bounded('low', 'medium', 'max')).toBe('medium')
    expect(bounded('max', 'low', 'high')).toBe('high')
    expect(withJevKey('A=1\nTYPESAFE_API_KEY=old\n', 'new')).toBe('A=1\nTYPESAFE_API_KEY=new\n')
    expect(withJevKey('A=1', 'new')).toBe('A=1\nTYPESAFE_API_KEY=new\n')
    expect(parseVerdict('{"model":"opus","effort":"high","sure":0.7,"why":"x"}')?.sure).toBe(0.7)
  })

  test('Open settings opens the panel; the slider, range and key are saved from it', async ($, on) => {
    const home = '/fixture-home'
    engine(on, { HOME: home })
    const mocked = mock.clock(on)
    const set: { key: string; value: unknown }[] = []
    on('config.set', (_$, e) => {
      set.push({ key: e.key, value: e.value })
      return { value: e.value } as never
    })
    const files: Record<string, string> = { [`${home}/.config/jev/.env`]: 'OTHER=1\n' }
    on('fs.read', (_$, e) => ({ value: files[fixturePath(e.path)] ?? '' }) as never)
    on('fs.write', (_$, e) => {
      files[fixturePath(e.path)] = e.text
      return { value: undefined } as never
    })
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await $.command.run({ command: 'effortless', args: 'down' } as never)
    const down = await $.ui.mount(DESK_BAND)
    await down.press({ key: 'down-settings' })
    await down.unmount()
    const panel = await $.ui.mount(DESK_BAND)
    expect(await drawn(panel)).toContain('"key":"settings-title"')
    // The panel opens on the four cards; each opens its own controls, Back returns.
    expect(await panel.find({ key: 'settings-card-effort' })).toBeDefined()
    expect(await panel.find({ key: 'bias3' })).toBeUndefined()
    await panel.press({ key: 'settings-card-effort' })
    await panel.press({ key: 'bias3' })
    await panel.select({ key: 'settings-floor', value: 'medium' })
    // Helpers: the Auto switch again, off by default.
    expect(await drawn(panel)).toContain('Helpers off')
    await panel.press({ key: 'settings-helpers-switch' })
    expect(await drawn(panel)).toContain('Helpers on')
    await panel.press({ key: 'settings-back' })
    await panel.press({ key: 'settings-card-judge' })
    await panel.select({ key: 'settings-judge-pick', value: 'auto' })
    await panel.input({ key: 'settings-key', text: ' tk-new ' })
    await panel.press({ key: 'settings-back' })
    await panel.press({ key: 'settings-card-handoff' })
    await panel.select({ key: 'settings-skill', value: 'session-handoff' })
    expect(await panel.find({ key: 'show-box-swamp' })).toBeDefined()
    expect(await panel.find({ key: 'show-box-cold' })).toBeDefined()
    await panel.press({ key: 'settings-back' })
    // Model has its own card: two choices, and the card says which is on. Off by default.
    expect(await drawn(panel)).toContain("Always the chat's")
    await panel.press({ key: 'settings-card-model' })
    await panel.press({ key: 'settings-model-on' })
    // Compact with is a model choice: it lives here, not in the Handoff card.
    expect(await panel.find({ key: 'settings-compact-with' })).toBeDefined()
    await panel.press({ key: 'settings-back' })
    expect(await drawn(panel)).toContain('Cheaper when it can')
    // The cards say what is set, unsaved changes included.
    expect(await drawn(panel)).toContain('Smarter · medium to max · helpers')
    expect(await drawn(panel)).toContain('/session-handoff · compact alert at')
    await panel.press({ key: 'settings-card-show' })
    await panel.press({ key: 'show-box-timer' })
    await panel.press({ key: 'show-box-reason' })
    expect(await panel.find({ key: 'show-box-sounds' })).toBeUndefined()
    // The judge line starts off, so its box switches it on; the cache timer goes off. No progress, sounds or alert.
    // The alerts are in the Handoff card, beside when the context alert shows.
    expect(await panel.find({ key: 'show-box-swamp' })).toBeUndefined()
    expect(set).toEqual([])
    await panel.press({ key: 'settings-save' })
    expect(set).toContainEqual({ key: 'effortless.hide', value: 'timer' })
    expect(set).toContainEqual({ key: 'effortless.handoffSkill', value: 'session-handoff' })
    expect(set).toContainEqual({ key: 'effortless.effortBias', value: '1' })
    expect(set).toContainEqual({ key: 'effortless.effortFloor', value: 'medium' })
    expect(set).toContainEqual({ key: 'effortless.judge', value: 'jev' })
    expect(set).toContainEqual({ key: 'effortless.modelAuto', value: 'on' })
    expect(set).toContainEqual({ key: 'effortless.helpers', value: 'on' })
    expect(said.join(' | ')).toContain('key saved')
    expect(files[`${home}/.config/jev/.env`]).toBe('OTHER=1\nTYPESAFE_API_KEY=tk-new\n')
    await panel.unmount()
    // A plain card says it was saved, then goes.
    const saved = await $.ui.mount(DESK_BAND)
    expect(await drawn(saved)).toContain('Settings saved')
    await saved.unmount()
    await mocked.advance(3000)
    await appOwnsDrawing($, DESK_BAND)
  })
})

describe('switching parts off', () => {
  test('readConfig keeps only parts that can be switched off; the judge-down alert is not among them', () => {
    expect(readConfig({ hide: 'swamp, handoff,bogus,down,progress' }).hide).toEqual(['swamp', 'handoff', 'progress'])
  })

  test('a hidden handoff button is not in the footer; a switched-off context alert does not show', { options: { hide: 'handoff,swamp' } } as never, async ($, on) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 600_000, window: 1_000_000, percent: 60 } } }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    // Nothing above the prompt: the swamp band was the only thing to draw.
    await appOwnsDrawing($, DESK_BAND)
    const footer = await $.ui.mount(FOOTER)
    expect(await footer.find({ key: 'handoff' })).toBeUndefined()
    await footer.unmount()
  })
})

describe('the command file', () => {
  test('/effortless:effortless, as the app may name the command file, is answered by the mod', async ($, on) => {
    engine(on)
    mock.clock(on)
    const answer = await $.command.run({ command: 'effortless:effortless', args: 'settings' } as never)
    expect(String((answer as { text?: string }).text)).toContain('settings are open')
  })
})


// The progress bar is switched off for now (hooks/progress.tsx stays for later): its rules only.
describe('progress bar rules', () => {
  const todos = (statuses: ('pending' | 'in_progress' | 'completed')[]) =>
    statuses.map((status, i) => ({ content: `Step ${i + 1}`, activeForm: `Doing step ${i + 1}`, status }))
  test('the steps: share, number and the one named', () => {
    const steps = stepsFromTodos(todos(['completed', 'in_progress', 'pending', 'pending']))
    expect(progressShare(steps)).toBe(1.5 / 4)
    expect(stepNumber(steps)).toBe(2)
    expect(currentStep(steps)?.doing).toBe('Doing step 2')
    expect(stepNumber(stepsFromTodos(todos(['completed', 'completed', 'completed'])))).toBe(3)
    expect(progressShare([])).toBe(0)
  })

  test('tasks are added, updated and deleted by id', () => {
    let steps = withTaskCreated([], '1', { subject: 'Read', activeForm: 'Reading' })
    steps = withTaskCreated(steps, '2', { subject: 'Write' })
    steps = withTaskUpdated(steps, { taskId: '1', status: 'in_progress' })
    expect(steps.map(s => [s.id, s.status, s.doing])).toEqual([['1', 'in_progress', 'Reading'], ['2', 'pending', 'Write']])
    expect(withTaskUpdated(steps, { taskId: '2', status: 'deleted' }).map(s => s.id)).toEqual(['1'])
  })

  test('a turn ends done, asking or paused; too short a list ends the bar', () => {
    const q = endsOnQuestion
    const p = (s: ('pending' | 'in_progress' | 'completed')[]) => ({ phase: 'working' as const, steps: stepsFromTodos(todos(s)) })
    expect(phaseAtTurnEnd(p(['completed', 'completed', 'completed']), { reason: 'answer', answer: 'All done.' }, q)).toBe('done')
    expect(phaseAtTurnEnd(p(['completed', 'pending', 'pending']), { reason: 'answer', answer: 'Should I go on?' }, q)).toBe('asking')
    expect(phaseAtTurnEnd(p(['completed', 'pending', 'pending']), { reason: 'aborted', answer: '' }, q)).toBe('paused')
    expect(phaseAtTurnEnd(p(['completed', 'pending']), { reason: 'answer', answer: '' }, q)).toBeNull()
  })

  test('a prompt carries an asking or paused task on and ends a finished one; slash commands change nothing', () => {
    const steps = stepsFromTodos(todos(['completed', 'pending', 'pending']))
    const said = { text: 'yes', origin: { kind: 'composer' } }
    expect(afterPrompt({ phase: 'asking', steps }, said)?.phase).toBe('working')
    expect(afterPrompt({ phase: 'paused', steps }, said)?.phase).toBe('working')
    expect(afterPrompt({ phase: 'done', steps }, said)).toBeNull()
    expect(afterPrompt({ phase: 'done', steps }, { text: '/effortless debug', origin: { kind: 'composer' } })?.phase).toBe('done')
  })

  test('where it shows, what it says, and when the judge calls a turn big', () => {
    const steps = stepsFromTodos(todos(['completed', 'in_progress', 'pending']))
    expect(progressShows({ phase: 'working', steps }, null, 'active')).toBe(true)
    expect(progressShows({ phase: 'working', steps }, null, 'resting')).toBe(false)
    expect(progressShows({ phase: 'done', steps }, null, 'active')).toBe(true)
    expect(progressShows({ phase: 'paused', steps }, null, 'resting')).toBe(true)
    expect(progressShows({ phase: 'working', steps }, 'Step 1\nStep 2\nStep 3', 'active')).toBe(false)
    expect(progressShows({ phase: 'working', steps: steps.slice(0, 2) }, null, 'active')).toBe(false)
    expect(progressTitle({ phase: 'asking', steps })).toBe('Waiting for your answer · step 2 of 3')
    expect(progressTitle({ phase: 'done', steps })).toBe('Done · all 3 steps')
  })

  test('Windows plays the chime with PowerShell; elsewhere the app plays it', () => {
    const argv = soundArgv('C:\\Users\\x\\plugins\\effortless', 'sounds/done.wav')
    expect(argv?.[0]).toBe('powershell.exe')
    expect(argv?.join(' ')).toContain("SoundPlayer 'C:\\Users\\x\\plugins\\effortless\\sounds\\done.wav'")
    expect(soundArgv('/Users/x/.claude/plugins/effortless', 'sounds/done.wav')).toBeNull()
  })

})

describe('terminal art', () => {
  test('a frame is 16 by 2 cells of ▀, faded in from the left', () => {
    // 32 cells of three 4-byte words: 384 bytes, 512 base64 characters.
    expect(artFrame('swamp', 0)).toHaveLength(512)
    for (const kind of ['cold', 'swamp', 'hot', 'down', 'brand', 'calm', 'compacting', 'done'] as const) {
      expect(artPixel(kind, 3, 0, 1)).toBe(artPixel(kind, 9, 0, 1))
    }
  })

  test('moving kinds change over time; still ones do not', () => {
    const frames = (kind: Parameters<typeof artFrame>[0]) => new Set(Array.from({ length: 30 }, (_, t) => artFrame(kind, t))).size
    for (const kind of MOVING) expect(frames(kind)).toBeGreaterThan(1)
    expect(frames('brand')).toBe(1)
    expect(frames('calm')).toBe(1)
    expect(frames('done')).toBe(1)
  })
})

describe('terminal bands', () => {
  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'terminal', isInteractive: true } as never)
  }
  const at = (columns: number) =>
    ({ plugin: 'effortless', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: columns, maxRows: 14 } }) as never

  for (const kind of ['swamp', 'cold', 'hot', 'down'] as const) {
    test(`${kind}: art on the right when wide, none at 80 columns; the effort row stays under it`, async ($, on) => {
      engine(on)
      mock.clock(on)
      await start($, on)
      const guide = await $.ui.mount(at(120))
      await guide.press({ key: 'setup-close' })
      await guide.unmount()
      await $.command.run({ command: 'effortless', args: kind } as never)
      const wide = await $.ui.mount(at(120))
      const text = await drawn(wide)
      expect(text).toContain('"type":"Raster"')
      expect(text).toContain('"children":["Effort"]')
      await wide.unmount()
      const narrow = await $.ui.mount(at(80))
      const small = await drawn(narrow)
      expect(small).not.toContain('"type":"Raster"')
      expect(small).toContain('"children":["Effort"]')
      await narrow.unmount()
    })
  }

  test('Settings in a narrow terminal: cards keep their text, the header wraps, the bug link copies', async ($, on) => {
    engine(on)
    mock.clock(on)
    const copied: string[] = []
    on('ui.copy', (_$, e) => {
      copied.push(e.text)
      return { value: { isCopied: true } } as never
    })
    await start($, on)
    const guide = await $.ui.mount(at(36))
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount(at(36))
    const text = await drawn(panel)
    // No blank buttons laid over the cards: a terminal paints their spaces over the title and summary.
    expect(text).not.toContain(' '.repeat(800))
    expect(text).toContain('Effort ›')
    // Title and buttons are in the flow, so a narrow window wraps them instead of drawing one over the other.
    expect(text).not.toMatch(/"key":"settings-(title|actions)"[^}]*"position":"absolute"/)
    expect(text).not.toContain('"href"')
    await panel.press({ key: 'settings-bug' })
    expect(copied[0]).toContain('heycubit.github.io/effortless/report/')
    await panel.press({ key: 'settings-card-effort' })
    expect(await drawn(panel)).toContain('Helpers')
    expect(await drawn(panel)).not.toContain(' '.repeat(40))
    // Short choices are buttons, not a dropdown that opens inside the row: one press picks.
    await panel.press({ key: 'settings-back' })
    await panel.press({ key: 'settings-card-show' })
    expect(await panel.find({ key: 'settings-theme' })).toBeDefined()
    await panel.press({ key: 'settings-theme-rose' })
    expect(await drawn(panel)).toContain('unsaved changes')
    expect(JSON.stringify(await panel.find({ key: 'settings-theme-rose' }))).toContain('"variant":"secondary"')
    await panel.unmount()
  })
})

describe('dashboard', () => {
  const DASH = { options: { layout: 'default' } } as never
  const start = async ($: Engine, on: On, surface: 'desktop' | 'terminal' = 'desktop') => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface, isInteractive: true } as never)
  }
  const closeSetup = async ($: Engine, band: unknown) => {
    const guide = await $.ui.mount(band as never)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
  }

  test('cache-aware routing, live through the hooks: a cold Sonnet is skipped on a big warm Opus chat, Haiku moves, a cold chat moves, and a routed reply leaves the countdown alone', { timeoutMs: 20_000, options: { modelAuto: 'on' } } as never, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 100_000, window: 1_000_000, percent: 10 } } }) as never)
    let verdict = '{"model":"opus","effort":"high","why":"big refactor"}'
    on('model.complete', () => ({ value: { isAnswered: true as const, text: verdict, usage: USAGE } }))
    const sent: string[] = []
    const used = { input_tokens: 5, output_tokens: 40, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 10_000, cache_creation: { ephemeral_1h_input_tokens: 10_000 } }
    on('turn.step', async function* (_$, e) {
      sent.push(e.model)
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: used } as never
    })
    await start($, on)
    await closeSetup($, DESK_BAND)
    await mocked.advance(16_000)
    const ask = async (v: string, text: string) => {
      verdict = v
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      await step($)
    }
    const cacheLine = async () => String((await $.command.run({ command: 'effortless', args: 'debug' })).text).split(' | ').find(l => l.startsWith('cache:')) ?? ''
    // A hard prompt on the chat's own model warms the Opus cache.
    await ask('{"model":"opus","effort":"high","why":"big refactor"}', 'refactor the whole auth layer')
    expect(sent.at(-1)).toBe('claude-opus-5-5')
    // Sonnet has never answered: its cache is cold, and writing 100k tokens there costs more than reading them on Opus.
    await ask('{"model":"sonnet","effort":"low","why":"small fix"}', 'rename this variable to userId')
    expect(sent.at(-1)).toBe('claude-opus-5-5')
    // A cold Haiku loses to a warm Opus read as well, whatever the size of the chat.
    await mocked.advance(30 * 60_000)
    await ask('{"model":"haiku","effort":"low","why":"lookup"}', 'what is the folder called')
    expect(sent.at(-1)).toBe('claude-opus-5-5')
    // An hour and more on, the Opus cache is cold too: staying would write it all again, so Sonnet is worth it now.
    await mocked.advance(61 * 60_000)
    await ask('{"model":"sonnet","effort":"low","why":"small fix"}', 'add a log line here')
    expect(sent.at(-1)).toBe('claude-sonnet-5-5')
    // Opus warm again, Sonnet warm from the last reply: the switch reads a warm cache and goes ahead.
    await ask('{"model":"opus","effort":"high","why":"hard"}', 'debug the race in the queue')
    expect(sent.at(-1)).toBe('claude-opus-5-5')
    await ask('{"model":"sonnet","effort":"low","why":"small fix"}', 'fix the typo in the log line')
    expect(sent.at(-1)).toBe('claude-sonnet-5-5')
    // Twenty minutes on, a routed reply from the warm Sonnet must not restart the chat's countdown: Opus is still 40 min out.
    await mocked.advance(20 * 60_000)
    await ask('{"model":"sonnet","effort":"low","why":"small fix"}', 'fix another typo in the log line')
    expect(sent.at(-1)).toBe('claude-sonnet-5-5')
    expect(await cacheLine()).toContain('40 min left')
  })

  test('a routed turn: the log and /effortless debug name the same effort for every request', { options: { modelAuto: 'on' } } as never, async ($, on) => {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log' }, 'claude-fable-5-2')
    judgeSays(on, '{"model":"sonnet","effort":"high","why":"work"}')
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    const sent = recordSteps(on)
    await $.prompt.submit({ text: 'Explain this implementation', wait: false, origin: { kind: 'composer' } })
    for (const index of [0, 1]) {
      for await (const _ of $.turn.step({ turnId: 'r1', index, model: 'claude-fable-5-2', effort: 'low', messageCount: 1 })) {
        // drain
      }
    }
    const debug = String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    const routedLines = (written['/x/proof.log'] ?? '').split('\n').filter(l => / -> claude-sonnet-5-5 at /.test(l))
    expect(sent.map(s => s.model)).toEqual(['claude-sonnet-5-5', 'claude-sonnet-5-5'])
    expect(routedLines.length).toBe(2)
    for (const line of routedLines) expect(line).toContain('at high')
    expect(debug).toContain('sent claude-sonnet-5-5 at high')
  })

  // No options: the manifest's defaults, as after `claude plugin install` with no --config (docs/fork/install.md).
  test('the cheaper model is off by default: a verdict for a cheaper model never routes, and every request carries the picked effort', async ($, on) => {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log' }, 'claude-fable-5-2')
    let verdict = '{"model":"haiku","effort":"low","why":"simple question"}'
    on('model.complete', () => ({ value: { isAnswered: true as const, text: verdict, usage: USAGE } }))
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    const sent = recordSteps(on)
    for (const [turnId, text] of [['d1', 'what is the folder called?'], ['d2', 'explain this implementation']] as const) {
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      for (const index of [0, 1, 2]) {
        for await (const _ of $.turn.step({ turnId, index, model: 'claude-fable-5-2', effort: 'medium', messageCount: 1 })) {
          // drain
        }
      }
      verdict = '{"model":"sonnet","effort":"high","why":"work"}'
    }
    expect(sent.map(s => s.model)).toEqual(Array(6).fill('claude-fable-5-2'))
    expect(sent.map(s => s.effort)).toEqual(['low', 'low', 'low', 'high', 'high', 'high'])
    const log = written['/x/proof.log'] ?? ''
    expect(log).not.toMatch(/runs on|-> claude-(haiku|sonnet)/)
    expect(String((await $.command.run({ command: 'effortless', args: 'debug' })).text)).toContain("model: always the chat's")
  })

  test('looksLikeRedo: a correction after a cheaper answer, not a thank-you or a new task', () => {
    for (const yes of ["no, that's wrong", 'Nope. still fails on line 3', 'wrong, it is the other file', "that doesn't work", 'still broken', 'try again please', 'funkar inte', 'fel, det ska vara src', 'inte rätt', "it still doesn't compile"])
      expect(looksLikeRedo(yes)).toBe(true)
    for (const no of ['no problem, thanks', 'nothing else to fix', 'now add a test for it', 'looks right, ship it', 'what does this function do', 'normal', 'felsök det här', 'ok'])
      expect(looksLikeRedo(no)).toBe(false)
  })

  test('a redone cheaper answer: the retry and the next prompts stay on the chat model, and stats count it', { timeoutMs: 20_000, options: { modelAuto: 'on' } } as never, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 100_000, window: 1_000_000, percent: 10 } } }) as never)
    let verdict = '{"model":"opus","effort":"high","why":"big refactor"}'
    on('model.complete', () => ({ value: { isAnswered: true as const, text: verdict, usage: USAGE } }))
    const sent: string[] = []
    const used = { input_tokens: 5, output_tokens: 40, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 10_000, cache_creation: { ephemeral_1h_input_tokens: 10_000 } }
    on('turn.step', async function* (_$, e) {
      sent.push(e.model)
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: used } as never
    })
    await start($, on)
    await closeSetup($, DESK_BAND)
    await mocked.advance(16_000)
    const HAIKU = '{"model":"haiku","effort":"low","why":"lookup"}'
    const ask = async (v: string, text: string) => {
      verdict = v
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      await step($)
    }
    await ask('{"model":"opus","effort":"high","why":"big refactor"}', 'refactor the whole auth layer')
    // Once the Opus cache has gone cold, a Haiku move is cheaper than writing it all again.
    await mocked.advance(61 * 60_000)
    await ask(HAIKU, 'what is the folder called')
    expect(sent.at(-1)).toBe('claude-haiku-5-5')
    // The person says it was wrong: the retry runs on Opus, and so do the next ones, though the judge still says Haiku.
    await ask(HAIKU, "no that's wrong, it is the src folder")
    expect(sent.at(-1)).toBe('claude-opus-5-5')
    for (let i = 1; i < REDO_STAY_PROMPTS; i++) {
      await ask(HAIKU, `which file holds the config number ${i}`)
      expect(sent.at(-1)).toBe('claude-opus-5-5')
    }
    await ask(HAIKU, 'what is the folder for the tests')
    expect(sent.at(-1)).toBe('claude-haiku-5-5')
    const stats = String((await $.command.run({ command: 'effortless', args: 'stats' })).text)
    expect(stats).toContain('Cheaper model: 2 prompts moved down, 1 redone (50 %)')
  })

  test('light appearance: surfaces come out pale, text reads on them, alpha and hue are kept', () => {
    const lum = (hex: string) => {
      const n = parseInt(hex.slice(1, 7), 16)
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))
      return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255)
    }
    const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
    // Edges stay a visible step darker than the panels they frame.
    for (const edge of ['#2a2a2f', '#4a3f80']) expect(lum(lightHex(edge, 'surface'))).toBeGreaterThan(0.45)
    for (const dark of ['#141416', '#15121f', '#0e1820', '#111710', '#1a110c', '#0f1c15']) {
      const pale = lightHex(dark, 'surface')
      expect(lum(pale)).toBeGreaterThan(0.6)
    }
    const surfaces = ['#141416', '#15121f', '#0e1820', '#111710', '#1a110c', '#0f1c15', '#12141b'].map(h => lightHex(h, 'surface'))
    for (const text of ['#d4d4d8', '#8b8b93', '#a79cf7', '#7c6cf0', '#7cc4ff', '#a7c98f', '#f08a3c', '#7fe0a4', '#ffffff', '#6b6b73', '#e0a33a', '#e5534b'])
      for (const bg of surfaces) expect(contrast(lightHex(text, 'text'), bg)).toBeGreaterThanOrEqual(4.5)
    // Main text stays darker than dim text, and a colour stays its hue.
    expect(lum(lightHex('#d4d4d8', 'text'))).toBeLessThan(lum(lightHex('#8b8b93', 'text')))
    expect(lightHex('#7fe0a4', 'text')).toMatch(/^#[0-9a-f]{2}[0-9a-f]{2}[0-9a-f]{2}$/)
    const green = parseInt(lightHex('#7fe0a4', 'text').slice(3, 5), 16)
    const red = parseInt(lightHex('#7fe0a4', 'text').slice(1, 3), 16)
    expect(green).toBeGreaterThan(red)
    expect(lightHex('#14141680', 'surface').endsWith('80')).toBe(true)
  })

  test('light appearance: Box, Text and Button props are turned, hover too; dark leaves the apps own parts alone', () => {
    const Box = (p: Record<string, unknown>) => p
    const Text = (p: Record<string, unknown>) => p
    const Button = (p: Record<string, unknown>) => p
    const els = { Box, Text, Button, Svg: (p: Record<string, unknown>) => p }
    expect(themedEls(els).Box).toBe(Box)
    try {
      setLight(true)
      const lit = themedEls(els) as typeof els
      expect(lit.Box).not.toBe(Box)
      const box = lit.Box({ backgroundColor: '#141416', borderColor: '#2a2a2f', hover: { backgroundColor: '#1c1c20' }, flexDirection: 'row' })
      expect(box.backgroundColor).toBe(lightHex('#141416', 'surface'))
      expect(box.borderColor).toBe(lightHex('#2a2a2f', 'surface'))
      expect((box.hover as { backgroundColor: string }).backgroundColor).toBe(lightHex('#1c1c20', 'surface'))
      expect(box.flexDirection).toBe('row')
      expect(lit.Text({ color: '#d4d4d8', bold: true }).color).toBe(lightHex('#d4d4d8', 'text'))
      expect(lit.Text({ color: 'red' }).color).toBe('red')
      expect(lit.Button({ hover: { backgroundColor: '#00000000' } }).hover).toEqual({ backgroundColor: lightHex('#00000000', 'surface') })
      expect(lightProps({ color: '#fff' }).color).toBe('#fff')
    } finally {
      setLight(false)
    }
    expect(isLight()).toBe(false)
  })

  test('light appearance: drawn art turns pale, with the sparkles still petals in rose', () => {
    const art = '<svg><style>.sp{fill:#fff}</style><rect fill="#15121f" width="9" height="9"/><rect fill="#7c6cf0" width="9" height="9"/><path class="sp" style="transform-origin:168px 8px;animation-duration:4.2s;animation-delay:0.3s" d="M168 6.4 L168.34 7.66 Z"/></svg>'
    try {
      setLight(true)
      const violet = tint(art)
      expect(violet).not.toContain('#15121f')
      expect(violet).toContain(lightHex('#15121f'))
      expect(violet).toContain('class="sp"')
      setTheme('rose')
      const rose = tint(art)
      expect(rose).toContain('class="pt"')
      expect(rose).not.toContain('#ffb3cf')
    } finally {
      setTheme('violet')
      setLight(false)
    }
  })

  test('light appearance, set in the settings: the band is drawn pale', { options: { layout: 'default', appearance: 'light' } } as never, async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    await closeSetup($, DESK_BAND)
    const band = await $.ui.mount(DESK_BAND)
    const text = await drawn(band)
    expect(text).toContain(lightHex('#141416', 'surface'))
    expect(text).not.toContain('"backgroundColor":"#141416"')
    await band.unmount()
  })

  test("auto appearance follows Claude Code's own theme row: light turns it pale, dark turns it back", { options: { layout: 'default' } } as never, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    let claudeTheme = 'light'
    on('config.list', () => ({ value: [{ key: 'theme', label: 'Theme', kind: 'choice', value: claudeTheme, provider: { kind: 'engine' }, isLocked: false }] }) as never)
    await start($, on)
    await closeSetup($, DESK_BAND)
    // The first draw reads the row; the redraw it asks for is pale.
    let band = await $.ui.mount(DESK_BAND)
    await band.unmount()
    await mocked.advance(100)
    band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain(lightHex('#141416', 'surface'))
    await band.unmount()
    // Claude Code goes dark: within a few seconds the panels follow.
    claudeTheme = 'dark'
    await mocked.advance(5000)
    band = await $.ui.mount(DESK_BAND)
    await band.unmount()
    await mocked.advance(100)
    band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('"backgroundColor":"#141416"')
    await band.unmount()
  })

  test('a new chat: Low picked by hand in another chat does not beat the effort the app is on when the first prompt goes', async ($, on) => {
    engine(on)
    mock.clock(on)
    on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
    on('prompt.fill', () => ({ isFilled: true }) as never)
    const sent = recordSteps(on)
    await start($, on)
    await closeSetup($, DESK_BAND)
    // The other chat: Low picked by hand in effortless, so Auto went off and the pick is kept for the next chat.
    const rows = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND } as never)
    await rows.press({ key: 'e-low' })
    await rows.unmount()
    // A new chat starts from that; the person sets the app to Extra before the first prompt goes.
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    await $.prompt.submit({ text: 'plan the architecture of the trainer', wait: false, origin: { kind: 'composer' } })
    await step($, 'xhigh')
    expect(sent.at(-1)!.effort).toBe('xhigh')
  })

  test('picking an effort in the app turns Auto off and says so', async ($, on) => {
    engine(on)
    const said: string[] = []
    on('ui.toast', (_$, e) => {
      said.push(String((e as { text?: string }).text ?? e))
      return { value: undefined } as never
    })
    const sent = recordSteps(on)
    await step($, 'high')
    await step($, 'low')
    expect(sent.at(-1)!.effort).toBe('low')
    expect(said.join(' ')).toContain('Auto is off. You picked Low')
    expect(String((await $.command.run({ command: 'effortless', args: 'auto' })).text)).toContain('Auto on')
  })

  test('/effortless debug says what the app asked for and what was sent', async ($, on) => {
    engine(on)
    const sent = recordSteps(on)
    const debug = async () => String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    expect(await debug()).toContain('last request: none yet')
    await $.command.run({ command: 'effortless', args: 'auto' })
    await step($, 'xhigh')
    expect(sent.at(-1)!.effort).toBe('xhigh')
    expect(await debug()).toContain('last request: app asked claude-opus-5-5 at xhigh, sent claude-opus-5-5 at xhigh (unchanged)')
    // The model that ran is also on a line of its own.
    expect((await debug()).split(String.fromCharCode(10)).at(-1)).toBe('model used: claude-opus-5-5 at xhigh')
  })

  test('a thank-you after a cheaper answer is not a redo', { timeoutMs: 20_000, options: { modelAuto: 'on' } } as never, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 100_000, window: 1_000_000, percent: 10 } } }) as never)
    let verdict = '{"model":"opus","effort":"high","why":"big refactor"}'
    on('model.complete', () => ({ value: { isAnswered: true as const, text: verdict, usage: USAGE } }))
    const sent: string[] = []
    const used = { input_tokens: 5, output_tokens: 40, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 10_000, cache_creation: { ephemeral_1h_input_tokens: 10_000 } }
    on('turn.step', async function* (_$, e) {
      sent.push(e.model)
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: used } as never
    })
    await start($, on)
    await closeSetup($, DESK_BAND)
    await mocked.advance(16_000)
    const HAIKU = '{"model":"haiku","effort":"low","why":"lookup"}'
    const ask = async (v: string, text: string) => {
      verdict = v
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      await step($)
    }
    await ask('{"model":"opus","effort":"high","why":"big refactor"}', 'refactor the whole auth layer')
    await mocked.advance(61 * 60_000)
    await ask(HAIKU, 'what is the folder called')
    await ask(HAIKU, 'no problem, now what is the tests folder called')
    expect(sent.at(-1)).toBe('claude-haiku-5-5')
    expect(String((await $.command.run({ command: 'effortless', args: 'stats' })).text)).toContain('0 redone')
  })

  test('the bench report says whether low confidence predicts a miss, and which models the judges picked', () => {
    const cases = [
      { id: 'a', kind: 'k', current: { model: 'sonnet', effort: 'medium', why: '', by: 'manual' }, message: 'x', ok: ['low'] },
      { id: 'b', kind: 'k', current: { model: 'sonnet', effort: 'medium', why: '', by: 'manual' }, message: 'y', ok: ['high'] },
      { id: 'c', kind: 'k', current: { model: 'sonnet', effort: 'medium', why: '', by: 'manual' }, message: 'z', ok: ['medium'] },
    ] as never
    const report = benchReport(cases, [
      { id: 'a', judge: 'haiku', effort: 'low', sure: 0.95, model: 'haiku', ms: 1, tokens: 1 },
      { id: 'b', judge: 'haiku', effort: 'low', sure: 0.5, model: 'sonnet', ms: 1, tokens: 1 },
      { id: 'c', judge: 'haiku', effort: 'medium', sure: 0.9, model: 'sonnet', ms: 1, tokens: 1 },
    ] as never)
    expect(report).toContain('| haiku (3 with a score) | 93% | 50% | 1 of 1 | 1 of 1 | 1 | 1 |')
    expect(report).toContain('| haiku | 1 | 2 | 0 | 0 |')
  })

  test("its lines: the effort, cache and context; the judge's reason and the last reply", () => {
    const base = { auto: true, paused: false, judging: false, effort: 'medium' as const, cacheNow: 42, contextPercent: 18, reason: 'Jev: a small fix', last: null }
    expect(dashboardLines(base).head).toBe(`✦ Medium · cache ${cacheLabel(42)} · 18% context`)
    expect(dashboardLines(base).detail).toBe('Jev: a small fix')
    expect(dashboardLines({ ...base, last: { cost: 42_000, ms: 38_200 } }).detail).toBe('Jev: a small fix · last reply ≈42.0k tokens · 38s')
    expect(dashboardLines({ ...base, auto: false }).head).toBe(`✦ Off · cache ${cacheLabel(42)} · 18% context`)
    expect(dashboardLines({ ...base, cacheNow: null, contextPercent: null }).head).toBe('✦ Medium')
    expect(weighted({ input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 1000, cache_creation_input_tokens: 4 })).toBe(10 + 10 + 100 + 5)
  })

  test('the effort word and the figures after it are drawn apart, so the figures can be cut and the word stays whole', () => {
    const base = { auto: true, paused: false, judging: false, effort: 'low' as const, cacheNow: 42, contextPercent: null, reason: '', last: null }
    expect(dashboardLines(base).what).toBe('Low')
    expect(dashboardLines(base).rest).toBe(` · cache ${cacheLabel(42)}`)
    expect(dashboardLines({ ...base, cacheNow: null }).rest).toBe('')
  })

  test('a new effort glows violet, then turns the band white in one redraw', () => {
    expect(flashColor(0)).toBe('#9b7bff')
    expect(flashColor(999)).toBe('#9b7bff')
    expect(new Set([1000, 1160, 1320, 1480, 1640].map(flashColor)).size).toBe(5)
    expect(flashColor(1400)).not.toBe('#9b7bff')
    expect(flashColor(1400)).not.toBe('#d4d4d8')
    expect(flashColor(null)).toBe('#d4d4d8')
    expect(flashColor(1800)).toBe('#d4d4d8')
  })

  test('desktop: Auto switched off does not light the word up: it turns Off in white', DASH, async ($, on) => {
    engine(on)
    mock.clock(on)
    on('ui.toast', () => ({ value: undefined }) as never)
    on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
    on('prompt.fill', () => ({ isFilled: true }) as never)
    await start($, on)
    await closeSetup($, DESK_BAND)
    const first = await $.ui.mount(DESK_BAND)
    await first.unmount()
    // Picking an effort by hand turns Auto off, so the word becomes Off: the switch says so, no flash.
    const rows = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND })
    await rows.press({ key: 'e-low' })
    await rows.unmount()
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toMatch(/"color":"#d4d4d8","bold":true[^}]*},"children":\["Off"\]/)
    await band.unmount()
  })

  test("desktop: the band above the prompt at rest, with Auto, Handoff and settings; the footer is the app's own", DASH, async ($, on) => {
    engine(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 180_000, window: 1_000_000, percent: 18 } } }) as never)
    await start($, on)
    await closeSetup($, DESK_BAND)
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    // The context as a ring and a figure, as the swamp band shows it.
    expect(await band.find({ key: 'dash-ring' })).toBeDefined()
    expect(await drawn(band)).toContain('"children":["18%"]')
    expect(await band.find({ key: 'dash-auto' })).toBeDefined()
    expect(await band.find({ key: 'dash-settings' })).toBeDefined()
    // A drawn icon on desktop, not the word.
    expect(await band.find({ key: 'dash-settings-icon' })).toBeDefined()
    expect(await drawn(band)).not.toContain('"label":"Settings"')
    // The mark stands in for the ✦ on desktop.
    expect(await band.find({ key: 'dash-mark' })).toBeDefined()
    await band.press({ key: 'dash-auto' })
    expect(await drawn(band)).toContain('Auto off')
    // Compact opens the compact card, which can switch to Handoff.
    await band.press({ key: 'dash-compact' })
    expect(await drawn(band)).toContain('compact-bar')
    await band.press({ key: 'compact-to-handoff' })
    expect(await drawn(band)).toContain('⇥ Handoff')
    await band.unmount()
    await appOwnsDrawing($, FOOTER)
  })

  test('Handoff button set to always: Handoff from the start, calm, no glow, with Compact beside it', { options: { layout: 'default', handoffButton: 'always' } } as never, async ($, on) => {
    engine(on)
    recordSteps(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 100_000, window: 1_000_000, percent: 10 } } }) as never)
    await start($, on)
    await closeSetup($, DESK_BAND)
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    expect(await band.find({ key: 'dash-handoff' })).toBeDefined()
    expect(await band.find({ key: 'dash-glow' })).toBeUndefined()
    expect(await band.find({ key: 'dash-handoff-h' })).toBeUndefined()
    const text = await drawn(band)
    expect(text).toContain('Handoff')
    // Compact stays beside it as quiet text, so both are a press away.
    expect(await band.find({ key: 'dash-compact' })).toBeDefined()
    await band.unmount()
  })

  test('readConfig keeps handoffButton to advised or always', () => {
    // always by default: the advised button asks Haiku every few messages.
    expect(readConfig({}).handoffButton).toBe('always')
    expect(readConfig({ handoffButton: 'advised' }).handoffButton).toBe('advised')
    expect(readConfig({ handoffButton: 'sometimes' }).handoffButton).toBe('always')
  })

  test('one button: Compact until the Haiku check says a handoff would suit; then Handoff, lit, with the reason', { options: { layout: 'default', handoffButton: 'advised' } } as never, async ($, on) => {
    engine(on)
    recordSteps(on)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 400_000, window: 1_000_000, percent: 40 } } }) as never)
    let handoff: string | null = null
    const systems: string[] = []
    on('model.complete', (_$, e) => {
      systems.push(String((e as { system?: string }).system ?? '').slice(0, 30))
      const text = String((e as { system?: string }).system ?? '').includes('decide whether the person should hand off')
        ? JSON.stringify({ handoff })
        : '{"model":"opus","effort":"high","why":"big refactor"}'
      return { value: { isAnswered: true as const, text, usage: USAGE } }
    })
    await start($, on)
    await closeSetup($, DESK_BAND)
    await mocked.advance(16_000)
    // A fairly full chat, no advice: no glow, no H key, one button, and it says Compact.
    let band = await $.ui.mount(DESK_BAND)
    expect(await band.find({ key: 'dash-handoff' })).toBeDefined()
    expect(await band.find({ key: 'dash-compact' })).toBeUndefined()
    expect(await band.find({ key: 'dash-handoff-h' })).toBeUndefined()
    expect(await band.find({ key: 'dash-glow' })).toBeUndefined()
    expect(await drawn(band)).toContain('Compact')
    await band.unmount()
    // The check runs every second message from 30%. Haiku says a handoff would suit.
    handoff = 'Task done, new topic'
    await $.prompt.submit({ text: 'completely different: help me plan a trip to Lisbon', wait: false, origin: { kind: 'composer' } })
    await step($)
    await $.prompt.submit({ text: 'and which neighbourhood should I stay in for the first night', wait: false, origin: { kind: 'composer' } })
    await step($)
    band = await $.ui.mount(DESK_BAND)
    expect((await band.find({ key: 'dash-handoff-h' }))?.props).toMatchObject({ hotkey: 'h' })
    expect(await band.find({ key: 'dash-glow' })).toBeDefined()
    expect(await drawn(band)).toContain('Handoff would suit: Task done, new topic')
    await band.unmount()
    // A later check that says no clears it again.
    handoff = null
    await $.prompt.submit({ text: 'now make the Lisbon plan a three day one with a budget', wait: false, origin: { kind: 'composer' } })
    await step($)
    await $.prompt.submit({ text: 'add the cost of the tram tickets to the budget as well', wait: false, origin: { kind: 'composer' } })
    await step($)
    band = await $.ui.mount(DESK_BAND)
    expect(await band.find({ key: 'dash-glow' })).toBeUndefined()
    expect(await drawn(band)).not.toContain('Handoff would suit')
    await band.unmount()
  })

  test('the handoff check reads the purpose, the trail, the last reply, the fill and the cache; an unclear answer is no', () => {
    const messages = [
      { role: 'user', text: 'build the settings page' },
      { role: 'assistant', text: 'done, anything else?' },
      { role: 'user', text: 'also fix the footer' },
      { role: 'assistant', text: 'footer fixed' },
    ]
    const text = handoffEvidence(messages, 'plan a trip to Lisbon', 42, true)
    expect(text).toContain('build the settings page')
    expect(text).toContain('footer fixed')
    expect(text).toContain('plan a trip to Lisbon')
    expect(text).toContain('42%')
    expect(text).toContain('cache is cold')
    expect(parseHandoffAnswer('{"handoff":"Task done"}')).toBe('Task done')
    expect(parseHandoffAnswer('{"handoff":null}')).toBeNull()
    expect(parseHandoffAnswer('{"handoff":"  "}')).toBeNull()
    expect(parseHandoffAnswer('maybe')).toBeNull()
  })

  test('parseVerdict keeps only a real handoff reason', () => {
    const base = '"model":"opus","effort":"high","why":"x"'
    expect(parseVerdict(`{${base},"handoff":"Task done"}`)?.handoff).toBe('Task done')
    expect(parseVerdict(`{${base},"handoff":"   "}`)?.handoff).toBeUndefined()
    expect(parseVerdict(`{${base},"handoff":false}`)?.handoff).toBeUndefined()
    expect(parseVerdict(`{${base}}`)?.handoff).toBeUndefined()
  })

  test('the Handoff glow steps up every 10% from 30%', () => {
    expect([0, 29, 30, 39, 40, 55, 69, 70, 95].map(handoffGlowStep)).toEqual([0, 0, 1, 1, 2, 3, 4, 5, 5])
  })

  test("an alert takes the dashboard's place, and the dashboard comes back after it", DASH, async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    await closeSetup($, DESK_BAND)
    await $.command.run({ command: 'effortless', args: 'hot' } as never)
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Running hot')
    expect(await band.find({ key: 'dash-auto' })).toBeUndefined()
    await band.press({ key: 'hot-close' })
    expect(await band.find({ key: 'dash-auto' })).toBeDefined()
    await band.unmount()
  })

  test('terminal: the same band with the effort row under it', DASH, async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on, 'terminal')
    const at = { plugin: 'effortless', surface: 'terminal', ...BAND, props: { ...BAND.props, bodyColumns: 120, maxRows: 14 } } as never
    await closeSetup($, at)
    const band = await $.ui.mount(at)
    const text = await drawn(band)
    // Auto is switched in the bar, not twice: the effort row under it drops its own.
    const before = (await band.find({ key: 'dash-auto' }))?.text
    expect(before).toContain('Auto')
    expect(await band.find({ key: 'auto' })).toBeUndefined()
    await band.press({ key: 'dash-auto' })
    expect((await band.find({ key: 'dash-auto' }))?.text).not.toBe(before)
    expect(await band.find({ key: 'dash-handoff' })).toBeDefined()
    expect(text).toContain('"children":["Effort"]')
    // No still sparkles at rest: 16 by 4 pixels of them read as noise in a terminal.
    expect(text).not.toContain('"type":"Raster"')
    await band.unmount()
  })

  test("the minimal look draws no band and keeps the footer's buttons", { options: { layout: 'minimal' } } as never, async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    await closeSetup($, DESK_BAND)
    await appOwnsDrawing($, DESK_BAND)
    const footer = await $.ui.mount(FOOTER)
    expect(await footer.find({ key: 'auto' })).toBeDefined()
    await footer.unmount()
  })
})

describe('a chat opened again', () => {
  const start = async ($: Engine, on: On) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    on('classic.SessionStart', () => ({}) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }
  const closeSetup = async ($: Engine) => {
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
  }

  test('two hours after its last response: the cache shows cold at once', async ($, on) => {
    engine(on)
    on('session.usage', () => ({ value: { context: { tokens: 500_000, window: 1_000_000, percent: 50 } } }) as never)
    mock.clock(on)
    await start($, on)
    await closeSetup($)
    await $.classic.SessionStart({ source: 'resume', seconds_since_last_response: 7200, prompt_cache_likely_expired: true } as never)
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).toContain('Chat went cold')
    await band.unmount()
  })

  test('a small chat that went cold shows no band: rereading it costs too little', async ($, on) => {
    engine(on)
    mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 30_000, window: 1_000_000, percent: 3 } } }) as never)
    await start($, on)
    await closeSetup($)
    await $.classic.SessionStart({ source: 'resume', seconds_since_last_response: 7200, prompt_cache_likely_expired: true } as never)
    await appOwnsDrawing($, DESK_BAND)
  })

  test('ten minutes after: the countdown goes on from where it was, no cold band', async ($, on) => {
    engine(on)
    mock.clock(on)
    await start($, on)
    await closeSetup($)
    await $.classic.SessionStart({ source: 'resume', seconds_since_last_response: 600, prompt_cache_likely_expired: false } as never)
    await appOwnsDrawing($, DESK_BAND)
    const footer = await $.ui.mount(FOOTER)
    expect(await drawn(footer)).toMatch(/"(49|50)m"/)
    await footer.unmount()
  })
})

describe('handoff look', () => {
  test('no box at 0%, the grey box at 15%, white at 30% where the glow starts, a step each percent', () => {
    expect(handoffLook(0).opacity).toBe(0)
    expect(handoffLook(15)).toMatchObject({ opacity: 1, fill: '#2b2b2f' })
    expect(handoffLook(30)).toMatchObject({ fill: '#ececf0', label: '#141416' })
    expect(handoffLook(80)).toEqual(handoffLook(30))
    expect(new Set(Array.from({ length: 31 }, (_, p) => JSON.stringify(handoffLook(p)))).size).toBe(31)
  })
})

describe('a message typed while a turn runs', () => {
  test('lastNamed: the last level typed wins', () => {
    expect(lastNamed(['max effort please', 'actually use low effort'])).toBe('low')
    expect(lastNamed(['max effort please', 'and add a test'])).toBe('max')
    expect(lastNamed([])).toBeUndefined()
  })

  /** The judge answers with whatever `says.effort` holds at the time. */
  function judgeSaysNow(on: On, says: { effort: string }) {
    const asked: string[] = []
    on('model.complete', (_$, e) => {
      asked.push(e.prompt)
      return { value: { isAnswered: true as const, text: `{"model":"opus","effort":"${says.effort}","why":"x"}`, usage: USAGE } }
    })
    return asked
  }
  /** One request of turn `turnId` at request `index`. */
  async function stepOf($: Engine, turnId: string, index: number) {
    for await (const _ of $.turn.step({ turnId, index, model: 'claude-opus-5-5', effort: 'high', messageCount: 1 })) {
      // drain
    }
  }

  test('no judge mid-turn: the message is judged with the next one, at the start of the next turn', async ($, on) => {
    engine(on)
    const says = { effort: 'high' }
    const asked = judgeSaysNow(on, says)
    const sent = recordSteps(on)
    mock.clock(on)
    on('turn.complete', () => ({ text: '' }) as never)

    await $.prompt.submit({ text: 'refactor the whole auth module across the app', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    says.effort = 'low'
    await $.prompt.submit({ text: 'also rename the helper you made', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    expect(asked.length).toBe(1)
    await stepOf($, 't1', 1)
    await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    // "ok" would keep the effort by rule, but a carried message goes to the judge with it.
    await $.prompt.submit({ text: 'ok', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't2', 0)

    expect(asked.length).toBe(2)
    expect(asked[1]).toContain('also rename the helper you made')
    expect(asked[1]).toContain('Typed earlier')
    expect(sent.map(s => s.effort)).toEqual(['high', 'high', 'low'])
  })

  test('a level named mid-turn runs from the next request on (a typed message is a break), and the next turn too, with no judge', async ($, on) => {
    engine(on)
    const asked = judgeSaysNow(on, { effort: 'low' })
    const sent = recordSteps(on)

    await $.prompt.submit({ text: 'fix the typo in the readme', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    await $.prompt.submit({ text: 'max effort, go through every doc and fix them all', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await stepOf($, 't1', 1)
    await $.prompt.submit({ text: 'now push it', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't2', 0)

    expect(asked.length).toBe(1)
    // The request after the typed message takes the level it named.
    expect(sent.map(s => s.effort)).toEqual(['low', 'max', 'max'])
  })

  test('after a message typed mid-turn the pick is sent again, and that is what the log, debug, footer and the reply line show', async ($, on) => {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log' })
    judgeSaysNow(on, { effort: 'low' })
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    // What each request was sent with, answered with usage so the log writes its response lines.
    const sent: { effort: unknown }[] = []
    on('turn.step', async function* (_$, e) {
      sent.push({ effort: e.effort })
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE } as never
    })
    on('turn.complete', () => ({ text: '' }) as never)
    const at = async (index: number) => {
      for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-opus-5-5', effort: 'low', messageCount: 1 })) {
        // drain
      }
    }
    const lastRequest = async () => String((await $.command.run({ command: 'effortless', args: 'debug' })).text).split(' | ').find(l => l.startsWith('last request:')) ?? ''

    await $.prompt.submit({ text: 'Use high effort. Run the tests.', wait: false, origin: { kind: 'composer' } })
    await at(0)
    await at(1)
    expect(await lastRequest()).toContain('at high')
    await $.prompt.submit({ text: 'thanks', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await at(2)
    // A typed message is a break: the app would go back to its low, so the pick (high) goes with every request.
    expect(sent.map(s => s.effort)).toEqual(['high', 'high', 'high'])
    expect(await lastRequest()).toContain('sent claude-opus-5-5 at high')
    const log = written['/x/proof.log'] ?? ''
    expect(log).toContain('response 1 at high')
    expect(log).toContain('request 2: a message was typed mid-turn, high goes out (re-sent by effortless)')
    expect(log).toContain('response 2 at high')
    const footer = await $.ui.mount(FOOTER)
    const level = async () => (await footer.findAll({ type: 'Text' })).map(t => t.text.trim()).find(t => /^(Low|Medium|High|Max)$/.test(t))
    expect(await level()).toBe('High')
    await $.turn.complete({ turnId: 't1', answer: 'done', durationMs: 4321, isAborted: false, reason: 'answer' } as never)
    const line = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', component: 'TurnDuration', props: { word: 'Worked', durationMs: 4321, isExpanded: false } } as never)
    expect(await drawn(line)).toContain('✦ High')
    await footer.redraw()
    expect(await level()).toBe('High')
    await Promise.all([line.unmount(), footer.unmount()])
  })

  test('after a skill is loaded mid-turn the pick is sent again, and that is what is recorded', async ($, on) => {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log' }, 'claude-fable-5-2')
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    const sent: { effort: unknown }[] = []
    on('turn.step', async function* (_$, e) {
      sent.push({ effort: e.effort })
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE } as never
    })
    on('tool.call', () => ({ result: 'Launching skill', isError: false }) as never)
    on('turn.complete', () => ({ text: '' }) as never)
    const at = async (turnId: string, index: number) => {
      for await (const _ of $.turn.step({ turnId, index, model: 'claude-fable-5-2', effort: 'high', messageCount: 1 })) {
        // drain
      }
    }
    const lastRequest = async () => String((await $.command.run({ command: 'effortless', args: 'debug' })).text).split(' | ').find(l => l.startsWith('last request:')) ?? ''

    await $.prompt.submit({ text: 'Use low effort. Load the skill, then run the tests.', wait: false, origin: { kind: 'composer' } })
    await at('s1', 0)
    await $.tool.call({ tool: 'Skill', skill: 'superpowers:using-superpowers' } as never)
    await at('s1', 1)
    // Measured on 2.1.325: after the skill's text joins the chat the app would send its own high; the pick goes instead.
    expect(sent.map(s => s.effort)).toEqual(['low', 'low'])
    expect(await lastRequest()).toContain('sent claude-fable-5-2 at low')
    const log = written['/x/proof.log'] ?? ''
    expect(log).toContain('request 1: a skill was loaded mid-turn, low goes out (re-sent by effortless)')
    expect(log).toContain('response 1 at low')
    // The next turn starts over: its first request carries the pick again, and a later one keeps it.
    await $.turn.complete({ turnId: 's1', answer: 'done', durationMs: 1234, isAborted: false, reason: 'answer' } as never)
    await $.prompt.submit({ text: 'Use low effort. Run the tests again.', wait: false, origin: { kind: 'composer' } })
    await at('s2', 0)
    await at('s2', 1)
    expect(await lastRequest()).toContain('sent claude-fable-5-2 at low')
  })

  test('a forked skill (context: fork) leaves the turn at its effort: the first request\'s is what is recorded', async ($, on) => {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log' }, 'claude-fable-5-2')
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    on('turn.step', async function* (_$, e) {
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE } as never
    })
    // The Skill tool's output for a skill run in a subagent (2.1.325's types).
    on('tool.call', () => ({ result: { success: true, commandName: 'fork-probe', status: 'forked', agentId: 'a1', result: 'launched', background: true }, isError: false }) as never)
    const at = async (index: number) => {
      for await (const _ of $.turn.step({ turnId: 'f1', index, model: 'claude-fable-5-2', effort: 'high', messageCount: 1 })) {
        // drain
      }
    }
    await $.prompt.submit({ text: 'Use low effort. Run the fork skill.', wait: false, origin: { kind: 'composer' } })
    await at(0)
    await $.tool.call({ tool: 'Skill', skill: 'fork-probe' } as never)
    await at(1)
    // Measured on 2.1.325: after a forked skill the app keeps sending the turn's low.
    const debug = String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    expect(debug).toContain('sent claude-fable-5-2 at low')
    const log = written['/x/proof.log'] ?? ''
    expect(log).toContain('response 1 at low')
    expect(log).not.toContain('a skill was loaded mid-turn')
  })

  test('the terminal rows show the last effort sent after the turn ends, and a pick made between turns once made', async ($, on) => {
    engine(on, {}, 'claude-fable-5-2')
    mock.clock(on)
    judgeSaysNow(on, { effort: 'low' })
    // The click types /effort into an empty prompt box.
    on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
    on('prompt.fill', () => ({ isFilled: true }) as never)
    recordSteps(on)
    on('turn.complete', () => ({ text: '' }) as never)
    const at = async (index: number) => {
      for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-fable-5-2', effort: 'low', messageCount: 1 })) {
        // drain
      }
    }
    const rows = await $.ui.mount({ plugin: 'effortless', surface: 'terminal', ...BAND } as never)
    const lit = async () => {
      await rows.redraw()
      return (await rows.findAll({ type: 'Button' })).find(b => String(b.key).startsWith('e-') && b.props.variant === 'primary')?.key
    }

    await $.prompt.submit({ text: 'Use high effort. Run the tests.', wait: false, origin: { kind: 'composer' } })
    await at(0)
    expect(await lit()).toBe('e-high')
    await $.prompt.submit({ text: 'thanks', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await at(1)
    // After the typed message the pick (high) is sent again, not the app's low.
    expect(await lit()).toBe('e-high')
    await $.turn.complete({ turnId: 't1', answer: 'done', durationMs: 1234, isAborted: false, reason: 'answer' } as never)
    expect(await lit()).toBe('e-high')
    // A pick between turns is what the rows show next.
    await rows.press({ key: 'e-max' })
    expect(await lit()).toBe('e-max')
    await rows.unmount()
  })

  test('a message typed mid-turn that runs as its own turn is decided at that turn\'s first request, and only there', async ($, on) => {
    engine(on)
    const asked = judgeSaysNow(on, { effort: 'medium' })
    const sent = recordSteps(on)
    on('turn.complete', () => ({ text: '' }) as never)

    await $.prompt.submit({ text: 'Use low effort. Reply ok.', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    await $.prompt.submit({ text: 'Use max effort. Reply queued.', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    // The queued message runs as t2: no prompt.submit starts it.
    await stepOf($, 't2', 0)
    await $.turn.complete({ turnId: 't2', answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    // It was used up there: the next message is judged on its own.
    await $.prompt.submit({ text: 'what does the regex mean', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't3', 0)

    expect(asked.length).toBe(1)
    expect(asked[0]).not.toContain('Reply queued')
    expect(sent.map(s => s.effort)).toEqual(['low', 'max', 'medium'])
  })

  test('go-aheads and thanks typed mid-turn follow the rules: no judge, the session effort or low', async ($, on) => {
    engine(on)
    const asked = judgeSaysNow(on, { effort: 'high' })
    const sent = recordSteps(on)
    on('turn.complete', () => ({ text: '' }) as never)
    const at = async (turnId: string) => {
      for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1 })) {
        // drain
      }
    }
    const done = (turnId: string) => $.turn.complete({ turnId, answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    const typed = (text: string, turnId?: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...(turnId ? { turnId } : {}) } as never)

    await typed('Use high effort. Run the tests.')
    await at('t1')
    // A queued はい runs as its own turn: the session effort.
    await typed('はい', 't1')
    await done('t1')
    await at('t2')
    await done('t2')
    // A queued ありがとう: low.
    await typed('ありがとう', 't2')
    await done('t2')
    await at('t3')
    await done('t3')
    // A はい typed mid-turn, then はい as the next message: the session effort.
    await typed('Use high effort. Run them again.')
    await at('t4')
    await typed('はい', 't4')
    await done('t4')
    await typed('はい')
    await at('t5')

    expect(asked.length).toBe(0)
    expect(sent.map(s => s.effort)).toEqual(['high', 'medium', 'low', 'high', 'medium'])
  })

  test('the same level named mid-turn is written as yours, not the judge\'s', async ($, on) => {
    engine(on, { HOME: '/h' })
    on('session.id', () => ({ value: 's2' }) as never)
    const written: string[] = []
    on('fs.write', (_$, e) => {
      if (e.path.endsWith('effortless-applied-s2.json')) written.push(e.text)
      return { value: undefined } as never
    })
    judgeSaysNow(on, { effort: 'low' })
    recordSteps(on)
    await $.prompt.submit({ text: 'fix the typo in the readme', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    expect(JSON.parse(written.at(-1)!)).toMatchObject({ effort: 'low', auto: true })
    await $.prompt.submit({ text: 'actually use low effort', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await stepOf($, 't1', 1)
    expect(JSON.parse(written.at(-1)!)).toMatchObject({ effort: 'low', auto: false, by: 'named' })
  })

  test('of two levels typed mid-turn, the later one wins', async ($, on) => {
    engine(on)
    const asked = judgeSaysNow(on, { effort: 'high' })
    const sent = recordSteps(on)
    on('turn.complete', () => ({ text: '' }) as never)

    await $.prompt.submit({ text: 'Use high effort. Run the tests.', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    await $.prompt.submit({ text: 'Use max effort. Do a thorough pass.', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await $.prompt.submit({ text: 'Actually use low effort. Just the quick check.', wait: false, turnId: 't1', origin: { kind: 'composer' } } as never)
    await $.turn.complete({ turnId: 't1', answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    await $.prompt.submit({ text: '続けて', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't2', 0)

    expect(asked.length).toBe(0)
    expect(sent.map(s => s.effort)).toEqual(['high', 'low'])
  })

  test("every request carries the pick when it differs from the app's effort; the level in force is what is recorded", async ($, on) => {
    engine(on)
    const says = { effort: 'high' }
    judgeSaysNow(on, says)
    const sent = recordSteps(on)
    const lastRequest = async () => String((await $.command.run({ command: 'effortless', args: 'debug' })).text).split(' | ').find(l => l.startsWith('last request:')) ?? ''

    await $.prompt.submit({ text: 'refactor the whole auth module across the app', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    expect(await lastRequest()).toContain('(unchanged)')
    says.effort = 'low'
    await $.prompt.submit({ text: 'list the files in hooks', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't2', 0)
    await stepOf($, 't2', 1)
    await stepOf($, 't2', 2)

    expect(sent.map(s => s.effort)).toEqual(['high', 'low', 'low', 'low'])
    expect(await lastRequest()).toContain('sent claude-opus-5-5 at low')
  })

  test('Auto switched off or on mid-turn leaves the running turn at its effort', async ($, on) => {
    engine(on)
    const says = { effort: 'high' }
    judgeSaysNow(on, says)
    const sent = recordSteps(on)
    const auto = () => $.command.run({ command: 'effortless', args: 'auto' })

    await $.prompt.submit({ text: 'refactor the whole auth module across the app', wait: false, origin: { kind: 'composer' } })
    await stepOf($, 't1', 0)
    expect(String((await auto()).text)).toContain('Auto off')
    await stepOf($, 't1', 1)
    expect(String((await auto()).text)).toContain('Auto on')
    await stepOf($, 't1', 2)

    expect(sent.map(s => s.effort)).toEqual(['high', 'high', 'high'])
  })
})

describe('phases: a loaded skill sets the level, again after every break', () => {
  test('parsePhases reads name=level: skills rows; a bad row or "off" is none; names match without their plugin', () => {
    const rows = parsePhases('design=max: brainstorming, superpowers:writing-plans; bogus=huge: x; check=high:  ; build = low : tdd')
    expect(rows).toEqual([
      { name: 'design', effort: 'max', skills: ['brainstorming', 'writing-plans'] },
      { name: 'build', effort: 'low', skills: ['tdd'] },
    ])
    expect(parsePhases('off')).toEqual([])
    expect(parsePhases('')).toEqual([])
    expect(phaseOf(rows, 'superpowers:brainstorming')?.name).toBe('design')
    expect(phaseOf(rows, '/writing-plans')?.name).toBe('design')
    expect(phaseOf(rows, 'commit')).toBeUndefined()
    expect(bareSkill('/superpowers:brainstorming')).toBe('brainstorming')
    expect(parsePhases(DEFAULT_PHASES).map(p => `${p.name}=${p.effort}`)).toEqual(['design=xhigh', 'build=medium', 'check=high'])
  })

  /** The engine beneath: judge low, every request recorded with the effort it carried, a Skill call that expands the skill. */
  function rig($: Engine, on: On, model = 'claude-opus-5-5', env: Record<string, string> = {}) {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log', ...env }, model)
    mock.clock(on)
    const asked: string[] = []
    on('model.complete', (_$, e) => {
      asked.push(e.prompt)
      return { value: { isAnswered: true as const, text: '{"model":"opus","effort":"low","why":"small"}', usage: USAGE } }
    })
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    const sent: unknown[] = []
    on('turn.step', async function* (_$, e) {
      sent.push(e.effort)
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: 'end_turn', usage: USAGE } as never
    })
    on('skill.prompt', (_$, e) => ({ text: e.text }))
    // A skill's frontmatter by name; the Skill tool expands it (skill.prompt) as the engine does.
    const files: Record<string, Record<string, string>> = {}
    on('tool.call', async (_$, e) => {
      const skill = (e as { skill?: string }).skill
      if (e.tool === 'Skill' && skill) await $.skill.prompt({ skill, text: 'the skill', frontmatter: files[skill] ?? {}, source: 'plugin' } as never)
      return { result: 'ok', isError: false } as never
    })
    on('turn.complete', () => ({ text: '' }) as never)
    const at = async (turnId: string, index: number, effort = 'medium') => {
      for await (const _ of $.turn.step({ turnId, index, model, effort, messageCount: 1 })) {
        // drain
      }
    }
    const typed = (text: string, turnId?: string) => $.prompt.submit({ text, wait: false, origin: { kind: 'composer' }, ...(turnId ? { turnId } : {}) } as never)
    const done = (turnId: string) => $.turn.complete({ turnId, answer: '', durationMs: 1, isAborted: false, reason: 'completed' } as never)
    const skill = (name: string) => $.tool.call({ tool: 'Skill', skill: name } as never)
    const debug = async () => String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    return { asked, written, sent, files, at, typed, done, skill, debug }
  }

  test('a table skill mid-turn switches at once; the phase holds the next turns with no judge until another table skill', async ($, on) => {
    const r = rig($, on)
    await r.typed('refactor the whole auth module')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await r.at('t1', 1)
    await r.at('t1', 2)
    await r.done('t1')
    // The next message runs in the design phase: no judge.
    await r.typed('what about the error types?')
    await r.at('t2', 0)
    await r.done('t2')
    // A level the person names still wins.
    await r.typed('Use low effort. Just list the files.')
    await r.at('t3', 0)
    await r.done('t3')
    // A go-ahead in a phase is the phase's level, not the session's.
    await r.typed('はい')
    await r.at('t4', 0)
    // A skill the table does not have leaves the phase (many load on their own).
    await r.skill('commit')
    await r.at('t4', 1)
    await r.done('t4')
    await r.typed('now update the docs')
    await r.at('t5', 0)
    // Another table skill moves to its phase, at once.
    await r.skill('superpowers:executing-plans')
    await r.at('t5', 1)

    expect(r.sent).toEqual(['low', 'xhigh', 'xhigh', 'xhigh', 'low', 'xhigh', 'xhigh', 'xhigh', 'medium'])
    expect(r.asked.length).toBe(1)
    const log = r.written['/x/proof.log'] ?? ''
    expect(log).toContain('skill superpowers:brainstorming: the design phase, xhigh')
    expect(log).toContain('request 1: a skill was loaded mid-turn, xhigh goes out (re-sent by effortless)')
    expect(log).not.toContain('skill commit')
    expect(log).toContain('skill superpowers:executing-plans: the design phase ends')
    expect(log).toContain('skill superpowers:executing-plans: the build phase, medium')
    expect(await r.debug()).toContain('phase: build (medium)')
  })

  test('a level named for the turn wins over a table skill loaded in it; the phase takes the next message', async ($, on) => {
    const r = rig($, on)
    await r.typed('Use low effort. Brainstorm names for the flag.')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await r.at('t1', 1)
    await r.done('t1')
    await r.typed('go on with the second one')
    await r.at('t2', 0)
    // Typed with the skill: the same.
    await r.done('t2')
    await r.typed('/brainstorming max effort, the whole settings model')
    await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
    await r.at('t3', 0)
    expect(r.sent).toEqual(['low', 'low', 'xhigh', 'max'])
    expect(r.asked.length).toBe(0)
  })

  test('the skill loaded last decides: one without its own effort after one with lets the pick go out again', async ($, on) => {
    const r = rig($, on)
    r.files['probe-high'] = { name: 'probe-high', effort: 'high' }
    await r.typed('Use low effort. Load probe-high, then brainstorming.')
    await r.at('t1', 0)
    await r.skill('probe-high')
    await r.at('t1', 1, 'high')
    await r.skill('superpowers:brainstorming')
    await r.at('t1', 2, 'high')
    // Named low holds this turn; the table skill took the phase for the next.
    expect(r.sent).toEqual(['low', 'high', 'low'])
    expect(await r.debug()).toContain('phase: design (xhigh)')
  })

  test('on Fable a ToolSearch right after a skill leaves the skill as the break: its phase goes out', async ($, on) => {
    const r = rig($, on, 'claude-fable-5-2')
    await r.typed('refactor the whole auth module')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await r.at('t1', 1)
    expect(r.sent).toEqual(['low', 'xhigh'])
    expect(r.written['/x/proof.log'] ?? '').toContain('request 1: a skill was loaded mid-turn, xhigh goes out (re-sent by effortless)')
  })

  test("a skill whose own file sets effort keeps that level for its turn, also at a later break; Auto stays on", async ($, on) => {
    const r = rig($, on)
    r.files['probe-high'] = { name: 'probe-high', effort: 'high' }
    await r.typed('Use low effort. Load probe-high, then search the tools.')
    await r.at('t1', 0)
    await r.skill('probe-high')
    // The app now sends the skill's high (EFR-4 E0b: its own effort reads high too).
    await r.at('t1', 1, 'high')
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await r.at('t1', 2, 'high')
    expect(await r.debug()).toContain('a skill holds high')
    await r.done('t1')
    // The next turn the app is back on medium: not a change of the person's, so Auto is still on.
    await r.typed('Use low effort. Now the next step.')
    await r.at('t2', 0, 'medium')

    expect(r.sent).toEqual(['low', 'high', 'high', 'low'])
    const log = r.written['/x/proof.log'] ?? ''
    expect(log).toContain('skill probe-high sets effort high itself')
    expect(log).not.toContain('Auto off')
    expect(log).toContain("request 2: ToolSearch ran mid-turn, high goes out (the app's own)")
  })

  test('a table skill whose own file sets the session level keeps it: the frontmatter wins over the table (EFR-4 SM)', async ($, on) => {
    const r = rig($, on)
    r.files['superpowers:brainstorming'] = { name: 'brainstorming', effort: 'medium' }
    await r.typed('Use low effort. Brainstorm the API.')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    // The skill says medium, the session is medium: the request carries medium, not the table's xhigh.
    await r.at('t1', 1, 'medium')
    await r.done('t1')
    expect(r.sent).toEqual(['low', 'medium'])
    expect(await r.debug()).toContain('phase: none')
  })

  test('ToolSearch is a break: the pick goes out after it, not the app\'s level', async ($, on) => {
    const r = rig($, on)
    await r.typed('fix the typo')
    await r.at('t1', 0)
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await r.at('t1', 1)
    await r.at('t1', 2)
    expect(r.sent).toEqual(['low', 'low', 'low'])
    expect(r.written['/x/proof.log'] ?? '').toContain('request 1: ToolSearch ran mid-turn, low goes out (re-sent by effortless)')
  })

  test('a turn nobody typed (a subagent\'s notice) runs at the phase, not at a level named the turn before', async ($, on) => {
    const r = rig($, on)
    await r.typed('refactor the whole auth module')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await r.at('t1', 1)
    await r.done('t1')
    await r.typed('Use low effort. Just list the files.')
    await r.at('t2', 0)
    await r.done('t2')
    // No prompt.submit: the turn a finished subagent's notice starts.
    await r.at('notification', 0)
    await r.at('notification', 1)
    expect(r.sent).toEqual(['low', 'xhigh', 'low', 'xhigh', 'xhigh'])
    expect(r.written['/x/proof.log'] ?? '').toContain('turn started with no message: the design phase, xhigh')
  })

  test('on Fable ToolSearch is no break: the log says so, and the level in force goes on', async ($, on) => {
    const r = rig($, on, 'claude-fable-5-2')
    await r.typed('fix the typo')
    await r.at('t1', 0)
    await $.tool.call({ tool: 'ToolSearch', query: 'select:Read' } as never)
    await r.at('t1', 1)
    expect(r.sent).toEqual(['low', 'low'])
    expect(r.written['/x/proof.log'] ?? '').toContain('request 1: ToolSearch ran mid-turn, low goes out (no break on this model)')
  })

  test('a typed table skill starts its phase with no judge; a skill a subagent loads changes nothing', async ($, on) => {
    const r = rig($, on)
    await r.typed('/brainstorming the settings page')
    await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
    await r.at('t1', 0)
    await r.done('t1')
    expect(r.asked.length).toBe(0)
    // A subagent's Skill call and a preloaded skill: neither is the main chat's.
    await $.tool.call({ tool: 'Skill', skill: 'commit', agentId: 'a1' } as never)
    await $.skill.prompt({ skill: 'superpowers:verification-before-completion', text: 'preloaded', frontmatter: {}, source: 'plugin' } as never)
    await r.typed('and the footer?')
    await r.at('t2', 0)
    expect(r.sent).toEqual(['xhigh', 'xhigh'])
    expect(await r.debug()).toContain('phase: design (xhigh)')
  })

  // EFR-13: levels set outside decide() are logged too. The rig's files, with the log's folder under /s.
  const loggedIn = async (r: ReturnType<typeof rig>, n: number) => {
    const lines = () =>
      Object.keys(r.written)
        .filter(p => p.startsWith('/s/effortless/claude-code/') && p.endsWith('.jsonl'))
        .flatMap(p => (r.written[p] ?? '').split('\n').filter(Boolean))
        .map(l => JSON.parse(l) as { by: string; decided: string | null; auto: boolean })
    for (let i = 0; i < 20 && lines().length < n; i++) await new Promise(res => setTimeout(res, 10))
    return lines().map(l => [l.by, l.decided, l.auto])
  }
  const logRig = ($: Engine, on: On) => {
    const r = rig($, on, 'claude-opus-5-5', { XDG_STATE_HOME: '/s' })
    on('session.id', () => ({ value: 'sess-p' }) as never)
    on('fs.rename', (_$, e) => {
      r.written[e.to] = r.written[e.from] ?? ''
      delete r.written[e.from]
      return { value: undefined } as never
    })
    return r
  }

  test('the phase a typed table skill starts is logged as Auto\'s decision, and so is the phase of the next message', async ($, on) => {
    const r = logRig($, on)
    await r.typed('/brainstorming the settings page')
    await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
    await r.at('t1', 0)
    await r.done('t1')
    await r.typed('and the footer?')
    await r.at('t2', 0)
    expect(r.sent).toEqual(['xhigh', 'xhigh'])
    expect(await loggedIn(r, 2)).toEqual([['phase', 'xhigh', true], ['phase', 'xhigh', true]])
  })

  test('a typed message that starts its own turn is logged once: a named level as named, thanks as the rule', async ($, on) => {
    const r = logRig($, on)
    await r.typed('fix the typo')
    await r.at('t1', 0)
    await r.typed('Use max effort. Reply queued.', 't1')
    await r.done('t1')
    // It runs as t2: no prompt.submit starts it, so it is decided (and logged) at t2's first request.
    await r.at('t2', 0)
    await r.typed('thanks', 't2')
    await r.done('t2')
    await r.at('t3', 0)
    expect(r.sent).toEqual(['low', 'max', 'low'])
    expect(await loggedIn(r, 3)).toEqual([['haiku', 'low', true], ['named', 'max', false], ['rule', 'low', true]])
  })

  test('phases switched off: skills change nothing and the judge decides', { options: { phases: 'off' } } as never, async ($, on) => {
    const r = rig($, on)
    await r.typed('refactor the whole auth module')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await r.at('t1', 1)
    await r.done('t1')
    await r.typed('what about the error types?')
    await r.at('t2', 0)
    expect(r.sent).toEqual(['low', 'low', 'low'])
    expect(r.asked.length).toBe(2)
  })

  test('with Auto off a table skill starts no level: the app\'s own effort goes out', async ($, on) => {
    const r = rig($, on)
    await $.command.run({ command: 'effortless', args: 'auto' })
    await r.typed('refactor the whole auth module')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await r.at('t1', 1)
    expect(r.sent).toEqual(['medium', 'medium'])
  })
})

describe('the line under a reply', () => {
  test('each reply shows the effort its own turn went out with, also after a later turn at another', async ($, on) => {
    engine(on)
    judgeSays(on, '{"model":"opus","effort":"low","why":"small"}')
    recordSteps(on)
    on('turn.complete', () => ({ text: '' }) as never)
    const turn = async (turnId: string, text: string) => {
      await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } })
      for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1 })) {
        // drain
      }
      await $.turn.complete({ turnId, answer: 'done', durationMs: took[turnId], isAborted: false, reason: 'answer' } as never)
    }
    // The app hands the line the turn's duration, the same number turn.complete carries, and no turn id.
    const took: Record<string, number> = { t0: 999, t1: 2334, t2: 11914 }
    const line = (turnId: string) => $.ui.mount({ plugin: 'effortless', surface: 'terminal', component: 'TurnDuration', props: { word: 'Worked', durationMs: took[turnId], isExpanded: false } } as never)

    await turn('t1', 'Use high effort. Reply hi.')
    const first = await line('t1')
    expect(await drawn(first)).toContain('✦ High')
    await turn('t2', 'rename x to count in utils')
    await first.redraw()
    expect(await drawn(first)).toContain('✦ High')
    expect(await drawn(first)).not.toContain('Low')
    const second = await line('t2')
    expect(await drawn(second)).toContain('✦ Low')
    // A turn from before the plugin loaded: its effort is not known, so none is shown rather than today's.
    const older = await line('t0')
    expect(await drawn(older)).not.toContain('✦')
    await Promise.all([first.unmount(), second.unmount(), older.unmount()])
  })
})

describe('updates', () => {
  const DESK = { options: { layout: 'default' } } as never
  /** A session with `installed` on disk and `latest` on main; records what the mod runs. */
  function world(on: On, v: { installed: string; latest: string; fails?: string; git?: string; installPath?: string; noCli?: (bin: string) => boolean; env?: Record<string, string> }) {
    engine(on, v.env)
    const clock = mock.clock(on)
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('fs.read', (_$, e) => {
      if (String(e.path).replaceAll('\\', '/').endsWith('.claude-plugin/plugin.json')) return { value: JSON.stringify({ version: v.installed }) } as never
      if (v.installPath && String(e.path).replaceAll('\\', '/').endsWith('installed_plugins.json')) return { value: JSON.stringify({ plugins: { 'effortless@effortless': [{ installPath: v.installPath }] } }) } as never
      if (String(e.path).replaceAll('\\', '/').endsWith('marketplaces/effortless/public.json')) return { value: JSON.stringify([{ version: v.latest, note: 'Quick and Full as one switch.' }]) } as never
      return { value: '' } as never
    })
    on('http.fetch', (_$, e) => {
      if (String(e.url).includes('public.json'))
        return { value: { status: 200, ok: true, headers: {}, text: JSON.stringify([{ version: v.latest, date: '2026-10-07', note: 'Quick and Full as one switch.' }]) } } as never
      return { value: { status: 404, ok: false, headers: {}, text: '' } } as never
    })
    const ran: string[] = []
    const envs: (Record<string, string> | undefined)[] = []
    on('process.run', (_$, e) => {
      // No claude where the app looks: the engine refuses to start it, as it does for a desktop-only user.
      if (v.noCli?.(e.argv[0])) return { deny: `$.process.run(${e.argv[0]}) failed to start: ENOENT: Command '${e.argv[0]}' not found or is in an unsafe location (current directory)` } as never
      ran.push(e.argv.join(' '))
      envs.push(e.init?.env)
      // git show answers with public.json as it is on stable, when the test gives one.
      const stdout = e.argv[0] === 'git' && e.argv.includes('show') ? (v.git ?? '') : ''
      return { value: v.fails ? { exitCode: 1, stdout: '', stderr: v.fails } : { exitCode: 0, stdout, stderr: '' } } as never
    })
    const commands: string[] = []
    const commandArgs: string[] = []
    on('command.run', (_$, e) => {
      commands.push(`/${e.command}`)
      if (e.args) commandArgs.push(`/${e.command} ${e.args}`)
      return { text: 'ok' }
    })
    const copied: string[] = []
    on('ui.copy', (_$, e) => {
      copied.push((e as { text: string }).text)
      return { value: { isCopied: true as const } } as never
    })
    return { clock, ran, envs, commands, commandArgs, copied }
  }
  const settle = () => new Promise(resolve => setTimeout(resolve, 30))
  /** Through the setup guide a first session opens, which takes the band before any card. */
  async function pastSetup(ui: { find: (q: { key: string }) => Promise<unknown>; press: (q: { key: string }) => Promise<unknown> }) {
    for (let i = 0; i < 6 && (await ui.find({ key: 'setup-close' })); i++)
      await ui.press({ key: (await ui.find({ key: 'setup-haiku' })) ? 'setup-haiku' : 'setup-close' })
  }
  const start = ($: Engine) => $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)

  test('versions compare by number and releases.json gives its newest entry', () => {
    expect(isNewer('1.35.80', '1.35.79')).toBe(true)
    expect(isNewer('1.36.0', '1.35.99')).toBe(true)
    expect(isNewer('1.35.9', '1.35.10')).toBe(false)
    expect(isNewer('1.35.79', '1.35.79')).toBe(false)
    expect(latestRelease('[{"version":"1.2.3","note":"x"},{"version":"1.2.2"}]')).toEqual({ version: '1.2.3', note: 'x' })
    expect(latestRelease('not json')).toBeUndefined()
    expect(latestRelease('[{"version":"latest"}]')).toBeUndefined()
  })

  test('Check for updates in Settings looks now, past a Later, and offers the install in the same place', DESK, async ($, on) => {
    world(on, { installed: '1.0.0', latest: '1.0.1' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-later' })
    expect(await drawn(ui)).not.toContain('is out')
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    expect(await panel.find({ key: 'settings-check-update' })).toBeDefined()
    await panel.press({ key: 'settings-check-update' })
    await settle()
    expect((await panel.find({ key: 'settings-update' }))?.text).toContain('Update to 1.0.1')
  })

  test('a version found earlier is not offered once the installed one is as new', DESK, async ($, on) => {
    const v = { installed: '1.0.0', latest: '1.0.1' }
    world(on, v)
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-later' })
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await panel.press({ key: 'settings-check-update' })
    await settle()
    expect((await panel.find({ key: 'settings-update' }))?.text).toContain('Update to 1.0.1')
    // Installed some other way (a dev release, claude plugin update), and newer than what was found.
    v.installed = '1.0.2'
    v.latest = '1.0.2'
    await start($)
    await settle()
    const again = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    expect(await again.find({ key: 'settings-update' })).toBeUndefined()
    expect(await again.find({ key: 'settings-check-update' })).toBeDefined()
  })

  test('Check for updates trusts git over a web answer that lags behind', DESK, async ($, on) => {
    const w = world(on, { installed: '1.0.1', latest: '1.0.1', git: JSON.stringify([{ version: '1.0.2', note: 'From git.' }]) })
    await start($)
    await settle()
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(panel)
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const again = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await again.press({ key: 'settings-check-update' })
    await settle()
    expect((await again.find({ key: 'settings-update' }))?.text).toContain('Update to 1.0.2')
    expect(w.ran.some(r => r.includes('fetch -q --depth 1 --filter=blob:none origin stable'))).toBe(true)
  })

  test('Check for updates looks again while an earlier Updated card is still up', DESK, async ($, on) => {
    const v = { installed: '1.0.0', latest: '1.0.1' }
    world(on, v)
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-go' })
    await settle()
    v.installed = '1.0.1'
    await start($)
    await settle()
    expect(await drawn(ui)).toContain('Updated to 1.0.1')
    // A newer release lands while that card is still showing.
    v.latest = '1.0.2'
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await panel.press({ key: 'settings-check-update' })
    await settle()
    expect((await panel.find({ key: 'settings-update' }))?.text).toContain('Update to 1.0.2')
  })

  test('Check for updates says Up to date when there is nothing newer', DESK, async ($, on) => {
    world(on, { installed: '1.0.1', latest: '1.0.1' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await panel.press({ key: 'settings-check-update' })
    await settle()
    expect(await drawn(panel)).toContain('Up to date')
  })

  test('the one button says Compact, opens the compact step, and stays on a narrow bar', { options: { layout: 'default', handoffButton: 'advised' } } as never, async ($, on) => {
    world(on, { installed: '1.0.1', latest: '1.0.1' })
    await start($)
    await settle()
    const wide = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(wide)
    expect(await wide.find({ key: 'dash-compact' })).toBeUndefined()
    expect(await wide.find({ key: 'dash-handoff' })).toBeDefined()
    await wide.press({ key: 'dash-handoff' })
    await settle()
    expect(await drawn(wide)).toContain('compact-bar')
    await wide.press({ key: 'compact-close' })
    await settle()
    await wide.unmount()
    const narrow = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', component: 'AbovePrompt', props: { ...BAND.props, bodyColumns: 60 } } as never)
    await pastSetup(narrow)
    expect(await narrow.find({ key: 'dash-handoff' })).toBeDefined()
    await narrow.unmount()
  })

  test('a newer version is offered; ✕ puts it away for a day, then it is offered again', DESK, async ($, on) => {
    world(on, { installed: '1.0.0', latest: '1.0.1' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    expect(await drawn(ui)).toContain('effortless 1.0.1 is out')
    expect((await ui.find({ key: 'update-go' }))?.text).toContain('Update')

    await ui.press({ key: 'update-later' })
    expect(await drawn(ui)).not.toContain('is out')
    await start($)
    await settle()
    expect(await drawn(ui)).not.toContain('is out')

    // A day later, or a newer version, comes back.
    expect(updateSnoozed({ version: '1.0.1', at: 0 }, '1.0.1', 23 * 3600_000)).toBe(true)
    expect(updateSnoozed({ version: '1.0.1', at: 0 }, '1.0.1', 25 * 3600_000)).toBe(false)
    expect(updateSnoozed({ version: '1.0.1', at: 0 }, '1.0.2', 60_000)).toBe(false)
    await ui.unmount()
  })

  test('nothing is offered when the installed version is the newest', DESK, async ($, on) => {
    world(on, { installed: '1.0.1', latest: '1.0.1' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    expect(await drawn(ui)).not.toContain('update-card')
    await ui.unmount()
  })

  test('syncPlan copies the installed version over the running cache folder, and nowhere else', () => {
    const oldDir = 'C:\\Users\\x\\.claude\\plugins\\cache\\effortless-dev\\effortless\\1.57.0'
    const newDir = 'C:\\Users\\x\\.claude\\plugins\\cache\\effortless-dev\\effortless\\1.59.0'
    expect(syncPlan(oldDir, newDir)?.slice(0, 3)).toEqual(['robocopy', newDir, oldDir])
    expect(syncPlan('/h/.claude/plugins/cache/m/effortless/1.0.0', '/h/.claude/plugins/cache/m/effortless/1.0.1')).toEqual(['cp', '-R', '/h/.claude/plugins/cache/m/effortless/1.0.1/.', '/h/.claude/plugins/cache/m/effortless/1.0.0'])
    // The same folder, nothing installed, or a working copy outside the cache: nothing is written.
    expect(syncPlan(newDir, newDir)).toBeUndefined()
    expect(syncPlan(oldDir, undefined)).toBeUndefined()
    expect(syncPlan('C:\\Users\\x\\Documents\\effortless', newDir)).toBeUndefined()
  })

  test('Update runs the two claude plugin commands, reloads, and the new version says Updated with a link', DESK, async ($, on) => {
    const v = { installed: '1.0.0', latest: '1.0.1' }
    const w = world(on, v)
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    w.ran.length = 0
    await ui.press({ key: 'update-go' })
    await settle()
    expect(w.ran).toEqual(['claude plugin marketplace update effortless', 'claude plugin update effortless@effortless'])
    expect(w.commands).toContain('/reload-plugins')
    // Forced: a plain reload holds the new version back to keep the cache, and the old code would go on running.
    expect(w.commandArgs).toContain('/reload-plugins --force')

    // The reload: the new version on disk starts again.
    v.installed = '1.0.1'
    await start($)
    await settle()
    const text = await drawn(ui)
    expect(text).toContain('Updated to 1.0.1')
    expect(text).toContain('/whats-new/')
    expect(text).toContain('Star on GitHub')
    await ui.press({ key: 'update-share-go' })
    await settle()
    expect(w.copied).toEqual(['https://heycubit.github.io/effortless/'])
    expect(text).toContain('github.com/HeyCubit/effortless')
    await ui.unmount()
  })

  test('Settings shows no Star link anywhere; it belongs on the Updated card only', DESK, async ($, on) => {
    world(on, { installed: '1.0.1', latest: '1.0.1' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'dash-settings' })
    expect(await drawn(ui)).not.toContain('Star')
    await ui.press({ key: 'settings-card-show' })
    expect(await drawn(ui)).not.toContain('Star')
    await ui.unmount()
  })

  test('Uninstall in Customize asks for a second press, then uninstalls and reloads', DESK, async ($, on) => {
    const w = world(on, { installed: '1.0.1', latest: '1.0.1' })
    on('ui.toast', () => ({ value: undefined }) as never)
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'dash-settings' })
    await ui.press({ key: 'settings-card-show' })
    expect(await drawn(ui)).toContain('Customize')
    w.ran.length = 0
    await ui.press({ key: 'settings-uninstall' })
    expect(w.ran).toEqual([])
    expect(await drawn(ui)).toContain('Press again to uninstall')
    await ui.press({ key: 'settings-uninstall' })
    await settle()
    expect(w.ran).toEqual(['claude plugin uninstall effortless@effortless'])
    expect(w.commands).toContain('/reload-plugins')
    await ui.unmount()
  })

  test('a failed update says why and offers to try again', DESK, async ($, on) => {
    world(on, { installed: '1.0.0', latest: '1.0.1', fails: 'network down' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-go' })
    await settle()
    const text = await drawn(ui)
    expect(text).toContain('Update failed')
    expect(text).toContain('network down')
    expect((await ui.find({ key: 'update-go' }))?.text).toContain('Try again')
    await ui.unmount()
  })

  test('a failed clone names git\'s own reason, not the tail of a wrapped sentence', () => {
    const ssh = [
      '✘ Failed to install plugin "effortless@effortless": Failed to clone repository: Cloning into \'C:\\x\\temp_github_1\'...',
      'git@github.com: Permission denied (publickey).',
      'fatal: Could not read from remote repository.',
      '',
      'Please make sure you have the correct access rights',
      'and the repository exists.',
    ].join('\r\n')
    expect(updateFailure(ssh)).toBe('Could not read from remote repository.')
    expect(updateFailure('✘ Plugin "effortless" not found in marketplace\n')).toBe('Plugin "effortless" not found in marketplace')
    expect(updateFailure('network down')).toBe('network down')
    expect(updateFailure('x'.repeat(300))).toHaveLength(160)
    expect(updateFailure('')).toBe('')
  })

  test('claude is looked for on PATH, then where the Windows and Mac installers put it', () => {
    expect(claudeCandidates('C:/Users/friend')).toEqual(['claude', 'C:/Users/friend/.local/bin/claude.exe'])
    expect(claudeCandidates('/Users/friend')).toEqual(['claude', '/Users/friend/.local/bin/claude'])
    expect(claudeCandidates(undefined)).toEqual(['claude'])
    expect(noClaudeHint("$.process.run(claude) failed to start: ENOENT: Command 'claude' not found or is in an unsafe location (current directory)", 'C:/Users/friend')).toContain('install.ps1')
    expect(noClaudeHint('spawn claude ENOENT', '/Users/friend')).toContain('install.sh')
    expect(noClaudeHint('network down', '/Users/friend')).toBeUndefined()
  })

  test('with no claude on PATH, the update runs the installed one in .local/bin', DESK, async ($, on) => {
    const w = world(on, { installed: '1.0.0', latest: '1.0.1', noCli: bin => bin === 'claude', env: { USERPROFILE: 'C:/Users/friend' } })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-go' })
    await settle()
    expect(w.ran.filter(r => r.includes('plugin update effortless@'))).toEqual(['C:/Users/friend/.local/bin/claude.exe plugin update effortless@effortless'])
    expect(await drawn(ui)).toContain('Updated to 1.0.1')
    await ui.unmount()
  })

  test('with no claude anywhere, a failed update says the CLI is needed and how to get it', DESK, async ($, on) => {
    const { copied } = world(on, { installed: '1.0.0', latest: '1.0.1', noCli: () => true, env: { USERPROFILE: 'C:/Users/friend' } })
    on('ui.toast', () => ({ value: undefined }) as never)
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-go' })
    await settle()
    const text = await drawn(ui)
    expect(text).toContain('Update failed')
    expect(text).toContain('install.ps1')
    expect(text).not.toContain('ENOENT')
    // The line can be cut off on a narrow card: Copy install command hands it over whole.
    await ui.press({ key: 'update-copy' })
    expect(copied).toEqual(['irm https://claude.ai/install.ps1 | iex'])
    await ui.unmount()
  })

  test('the update reaches GitHub over HTTPS, so users without an SSH key there can update', DESK, async ($, on) => {
    const w = world(on, { installed: '1.0.0', latest: '1.0.1' })
    await start($)
    await settle()
    const ui = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(ui)
    await ui.press({ key: 'update-go' })
    await settle()
    const steps = w.ran.map((r, i) => [r, w.envs[i]] as const).filter(([r]) => r.startsWith('claude plugin'))
    expect(steps.slice(-2).map(([r]) => r)).toEqual(['claude plugin marketplace update effortless', 'claude plugin update effortless@effortless'])
    for (const [, env] of steps) expect(env).toMatchObject({ GIT_CONFIG_KEY_0: 'url.https://github.com/HeyCubit/.insteadOf', GIT_CONFIG_VALUE_0: 'git@github.com:HeyCubit/' })
    await ui.unmount()
  })

})

describe('agent panel', () => {
  const PANE = {
    plugin: 'effortless',
    surface: 'desktop',
    component: 'Pane',
    requestId: 'effortless-agents',
    props: { title: 'Agents', isFocused: false, bodyColumns: 46, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as never
  const start = async ($: Engine, on: On) => {
    engine(on)
    mock.clock(on)
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    on('classic.SessionStart', () => ({}) as never)
    on('ui.open', () => ({ value: { isPlaced: true } }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
  }

  test('the demo shows a card per agent still going and folds the finished ones into one', async ($, on) => {
    await start($, on)
    const reply = await $.command.run({ command: 'effortless', args: 'agents demo' })
    expect(String(reply.text)).toContain('agent panel')
    const pane = await $.ui.mount(PANE)
    const text = await drawn(pane)
    // A tree for tools/render-band (--tree), when asked for.
    if (text && (globalThis as { AGENT_TREE?: boolean }).AGENT_TREE) console.log(`AGENT_TREE ${text}`)
    for (const id of ['demo-1', 'demo-2', 'demo-3']) expect(await pane.find({ key: `agent-${id}` })).toBeDefined()
    expect(await pane.find({ key: 'agent-demo-4' })).toBeUndefined()
    expect(text).toContain('✓ 2 done')
    expect(text).toContain('1 waiting')
    expect(text).toContain('waiting on Bash npm test')
    // Pressing a card opens it: the pick and why show.
    await pane.press({ key: 'agent-demo-2-press' })
    expect(await drawn(pane)).toContain('a review before merge')
    await pane.unmount()
  })

  test('a spawned agent runs, waits on a long tool, and is done when its loop answers', async ($, on) => {
    on('agent.spawn', () => ({ agentId: 'a1', model: 'claude-haiku-5-5' }) as never)
    on('tool.call', () => ({ result: 'ok', isError: false }) as never)
    on('turn.complete', () => ({ text: '' }))
    await start($, on)
    await $.agent.spawn({ prompt: 'look around', description: 'find the hooks', subagentType: 'Explore' } as never)
    await $.command.run({ command: 'effortless', args: 'agents' })
    const pane = await $.ui.mount(PANE)
    expect(await drawn(pane)).toContain('1 working')
    expect(await drawn(pane)).toContain('find the hooks')
    await $.tool.call({ tool: 'Grep', pattern: 'agentId', agentId: 'a1' } as never)
    expect(await drawn(pane)).toContain('Grep agentId')
    await $.turn.complete({ turnId: 'x', agentId: 'a1', answer: 'found', durationMs: 1, isAborted: false, reason: 'answer' } as never)
    const text = await drawn(pane)
    expect(text).toContain('All done')
    expect(text).toContain('✓ 1 done')
    await pane.unmount()
  })

  test('with Helpers on, the judge picks a subagent\'s effort at its spawn and every request of it runs at that', { options: { helpers: 'on' } } as never, async ($, on) => {
    const asked = judgeSays(on, '{"model":"opus","effort":"low","why":"quick search"}')
    on('agent.spawn', () => ({ agentId: 'h1', model: 'claude-opus-5-5' }) as never)
    on('turn.complete', () => ({ text: '' }))
    const sent = recordSteps(on)
    await start($, on)
    await $.agent.spawn({ prompt: 'list the files under hooks', description: 'find files', subagentType: 'Explore' } as never)
    expect(asked.some(p => p.includes('Explore subagent'))).toBe(true)
    for (const index of [0, 1]) {
      for await (const _ of $.turn.step({ turnId: 't1', index, model: 'claude-opus-5-5', effort: 'high', messageCount: 1, agentId: 'h1' } as never)) {
        // drain
      }
    }
    // Helpers start at medium: a low verdict comes up to it.
    expect(sent.map(s => s.effort)).toEqual(['medium', 'medium'])
    await $.command.run({ command: 'effortless', args: 'agents' })
    const pane = await $.ui.mount(PANE)
    await pane.press({ key: 'agent-h1-press' }).catch(() => undefined)
    expect(await drawn(pane)).toContain('Medium')
    expect(await drawn(pane)).toContain('helpers start at medium')
    await pane.unmount()
  })

  test("with Helpers on, a judge's max for a subagent on Fable 5.2 goes out at xhigh", { options: { helpers: 'on' } } as never, async ($, on) => {
    judgeSays(on, '{"model":"fable","effort":"max","why":"audit"}')
    on('agent.spawn', () => ({ agentId: 'hf', model: 'claude-fable-5-2' }) as never)
    const sent = recordSteps(on)
    await start($, on)
    await $.agent.spawn({ prompt: 'audit the payment code for ways to pay twice', description: 'audit payments', subagentType: 'general-purpose' } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-fable-5-2', effort: 'high', messageCount: 1, agentId: 'hf' } as never)) {
      // drain
    }
    expect(sent.map(s => s.effort)).toEqual(['xhigh'])
  })

  test('a subagent\'s first request before its spawn resolves still gets the picked effort', { options: { helpers: 'on' } } as never, async ($, on) => {
    judgeSays(on, '{"model":"opus","effort":"low","why":"quick search"}')
    const sent = recordSteps(on)
    on('agent.list', () => ({ value: [{ id: 'h2', description: 'find files', type: 'Explore', status: 'running' }] }) as never)
    // The engine's own spawn: the subagent's first request goes out before the spawn answers with its id.
    let early: Promise<void> | null = null
    on('agent.spawn', async () => {
      early = (async () => {
        for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'high', messageCount: 1, agentId: 'h2' } as never)) {
          // drain
        }
      })()
      await early
      return { agentId: 'h2', model: 'claude-opus-5-5' } as never
    })
    await start($, on)
    await $.agent.spawn({ prompt: 'list the files under hooks', description: 'find files', subagentType: 'Explore' } as never)
    expect(sent.map(s => s.effort)).toEqual(['medium'])
  })

  test("helperFloor: medium, the person's Min when higher, never above their Max", () => {
    expect(helperFloor('low', 'max')).toBe('medium')
    expect(helperFloor('high', 'max')).toBe('high')
    expect(helperFloor('low', 'low')).toBe('low')
  })

  test('with Helpers off, a subagent runs at the chat\'s effort and the judge is not asked', async ($, on) => {
    const asked = judgeSays(on, '{"model":"opus","effort":"low","why":"quick search"}')
    on('agent.spawn', () => ({ agentId: 'h3', model: 'claude-opus-5-5' }) as never)
    const sent = recordSteps(on)
    await start($, on)
    await $.agent.spawn({ prompt: 'list the files', description: 'find files', subagentType: 'Explore' } as never)
    for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'high', messageCount: 1, agentId: 'h3' } as never)) {
      // drain
    }
    expect(asked.some(p => p.includes('subagent'))).toBe(false)
    expect(sent.map(s => s.effort)).toEqual(['high'])
  })

  test('with Helpers off, a subagent of a judged turn goes out at the app\'s effort, never rewritten', async ($, on) => {
    engine(on)
    let verdict = '{"model":"opus","effort":"xhigh","why":"hard"}'
    const asked: string[] = []
    on('model.complete', (_$, e) => {
      asked.push(e.prompt)
      return { value: { isAnswered: true as const, text: verdict, usage: USAGE } }
    })
    on('agent.spawn', () => ({ agentId: 'h4', model: 'claude-opus-5-5' }) as never)
    const sent = recordSteps(on)
    const sub = async () => {
      for await (const _ of $.turn.step({ turnId: 't1', index: 0, model: 'claude-opus-5-5', effort: 'medium', messageCount: 1, agentId: 'h4' } as never)) {
        // drain
      }
    }
    await $.prompt.submit({ text: 'find why the relay drops messages', wait: false, origin: { kind: 'composer' } })
    await $.agent.spawn({ prompt: 'read relay/worker.js', description: 'read relay', subagentType: 'Explore' } as never)
    await sub()
    verdict = '{"model":"opus","effort":"low","why":"small"}'
    await $.prompt.submit({ text: 'list the files in hooks', wait: false, origin: { kind: 'composer' } })
    await sub()
    // No judge call for the subagent itself, and no rewrite of its effort.
    expect(asked.some(p => p.includes('subagent'))).toBe(false)
    expect(sent.map(s => s.effort)).toEqual(['medium', 'medium'])
  })

  test('the demo map shows the parts touched; a part opens to its files', async ($, on) => {
    await start($, on)
    await $.command.run({ command: 'effortless', args: 'agents demo' })
    const pane = await $.ui.mount(PANE)
    const text = await drawn(pane)
    expect(text).toContain('Map')
    expect(text).toContain('5 parts touched')
    expect(text).toContain('map of 5 parts of the code')
    // The main chat's own list is the total progress: 2 of 5 steps.
    expect(text).toContain('2 of 5 steps')
    expect(text).not.toContain('register.tsx')
    await pane.press({ key: 'mod-hooks-press' })
    const open = await drawn(pane)
    expect(open).toContain('register.tsx')
    expect(open).toContain('agents.tsx')
    await pane.unmount()
  })

  test("a file the main chat reads lands on the map under its folder", async ($, on) => {
    on('tool.call', () => ({ result: 'ok', isError: false }) as never)
    on('fs.read', () => ({ value: "import { a } from '../types'" }) as never)
    on('session.root', () => ({ value: '/proj' }) as never)
    await start($, on)
    await $.tool.call({ tool: 'Read', file_path: '/proj/hooks/x.ts' } as never)
    await $.command.run({ command: 'effortless', args: 'agents' })
    const pane = await $.ui.mount(PANE)
    const text = await drawn(pane)
    expect(text).toContain('1 part touched')
    expect(text).toContain('hooks')
    await pane.unmount()
  })

  test('imports, folders and links between parts', () => {
    expect(relPath('C:\\proj\\hooks\\a.ts', 'C:/proj')).toBe('hooks/a.ts')
    expect(relPath('/elsewhere/a.ts', '/proj')).toBeNull()
    expect(importsOf('hooks/a.tsx', "import x from './b'\nimport type { T } from '../types'")).toEqual(['hooks/b', 'types'])
    expect(importsOf('pkg/mod.py', 'from .util import x\nimport os')).toEqual(['pkg/util', 'os'])
    expect(moduleOf('docs/agent-panel/mockups/x.mjs')).toBe('docs/agent-panel')
    expect(moduleOf('README.md')).toBe('project')
    let files = withTouch([], 'hooks/a.ts', false, 'main', 1, ['types'])
    files = withTouch(files, 'types/index.d.ts', true, 'a1', 2, [])
    expect(moduleLinks(files)).toEqual(['hooks>types'])
    expect(files.find(f => f.path === 'types/index.d.ts')?.by).toEqual(['a1'])
  })
})

describe('theme', () => {
  test('readConfig reads orange and falls back to violet', () => {
    expect(readConfig({ theme: 'orange' }).theme).toBe('orange')
    expect(readConfig({ theme: ' orange ' }).theme).toBe('orange')
    expect(readConfig({ theme: 'pink' }).theme).toBe('violet')
    expect(readConfig({}).theme).toBe('violet')
  })

  test('orange turns the violets and leaves greys, greens, blues and yellows alone', () => {
    try {
      setTheme('orange')
      const hue = (hex: string) => {
        const n = parseInt(hex.slice(1), 16)
        const [r, g, b] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
        const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
        const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
        return (h * 60 + 360) % 360
      }
      for (const violet of ['#a79cf7', '#b9a7ff', '#7c6cf0', '#4a3f80', '#15121f', '#9b7bff', '#e4dfff'])
        expect(Math.abs(hue(tintHex(violet)) - 15) < 4).toBe(true)
      for (const same of ['#ffffff', '#000000', '#141416', '#d4d4d8', '#8b8b93', '#2c2c31', '#7fe0a4', '#e0a33a', '#7cc4ff', '#e5534b', '#5d6a86'])
        expect(tintHex(same)).toBe(same)
      expect(tint('<stop stop-color="#a79cf7"/><path fill="#ffffff"/>')).toBe(`<stop stop-color="${tintHex('#a79cf7')}"/><path fill="#ffffff"/>`)
    } finally {
      setTheme('violet')
    }
  })

  test('rose turns the violets pink, leaves the signal colours alone, and draws the sparkles as falling petals', () => {
    expect(readConfig({ theme: 'rose' }).theme).toBe('rose')
    try {
      setTheme('rose')
      const hue = (hex: string) => {
        const n = parseInt(hex.slice(1), 16)
        const [r, g, b] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
        const max = Math.max(r, g, b), d = max - Math.min(r, g, b)
        const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
        return (h * 60 + 360) % 360
      }
      for (const violet of ['#a79cf7', '#b9a7ff', '#7c6cf0', '#4a3f80', '#9b7bff'])
        expect(Math.abs(hue(tintHex(violet)) - 340) < 4).toBe(true)
      for (const same of ['#ffffff', '#141416', '#7fe0a4', '#e0a33a', '#7cc4ff', '#e5534b'])
        expect(tintHex(same)).toBe(same)
      const art = '<svg><style>.sp{fill:#fff}</style><rect fill="#7c6cf0" width="9" height="9"/><path class="sp" style="transform-origin:168px 8px;animation-duration:4.2s;animation-delay:0.3s" d="M168 6.4 L168.34 7.66 Z"/></svg>'
      const petals = tint(art)
      expect(petals).toContain('class="pt"')
      expect(petals).toContain('<g transform="translate(168 0)">')
      expect(petals).toContain('@keyframes fall')
      expect(petals).not.toContain('class="sp"')
      // Art with no violet in it (the green Done card) keeps its sparkles.
      const green = '<svg><style>.sp{fill:#fff}</style><rect fill="#2fae62" width="9" height="9"/><path class="sp" style="transform-origin:168px 8px;animation-duration:4.2s;animation-delay:0.3s" d="M168 6.4 L168.34 7.66 Z"/></svg>'
      expect(tint(green)).toContain('class="sp"')
      expect(tint(green)).not.toContain('class="pt"')
      // Orange keeps the sparkles.
      setTheme('orange')
      expect(tint(art)).toContain('class="sp"')
    } finally {
      setTheme('violet')
    }
  })

  test('violet changes nothing and the Svg is left as it is', () => {
    setTheme('violet')
    const Svg = (p: Record<string, unknown>) => p
    expect(tint('#a79cf7')).toBe('#a79cf7')
    expect(themedSvg(Svg)).toBe(Svg)
    try {
      setTheme('orange')
      const wrapped = themedSvg(Svg) as typeof Svg
      expect(wrapped({ source: '<g fill="#a79cf7"/>' }).source).toBe(`<g fill="${tintHex('#a79cf7')}"/>`)
      expect(wrapped({ source: 42 }).source).toBe(42)
    } finally {
      setTheme('violet')
    }
  })
})
