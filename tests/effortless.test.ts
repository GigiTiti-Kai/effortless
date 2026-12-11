import { describe, expect, mock } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { helperFloor, namedEffort, parsePhases, phaseOf, bareSkill, DEFAULT_PHASES, hotVisible, looksLikeRedo, REDO_STAY_PROMPTS, routeWorth, syncPlan, tipped, bounded, handoffEvidence, parseHandoffAnswer, withJevKey, parseVerdict, capped, resetLabel, HANDOFF_PROMPT, handoffMessage, withAttachments, endsOnQuestion, keepsEffort, benchGrade, benchReport, judgeFailure, contextFrom, readConfig, asSpent, cacheColor, cacheLabel, cacheClock, cacheSafe, cacheTtlOf, mostlyCached, isFollowUp, isThanks, lastNamed, parseJevAnswer, parseJevKey, jevFloor, jevRequest, leanedVerdict, savedText, forkOutcome, setupNext, setupBack, setupCounter, dashboardLines, flashColor, handoffGlowStep, weighted, handoffLook, isNewer, latestRelease, updateSnoozed, updateFailure, claudeCandidates, noClaudeHint, compactTranscript, judgeGlowSvg, judgeGlowAt, judgeBrightnessAt, JUDGE_RISE_MS, JUDGE_FADE_MS, JUDGE_STEP_MS, JUDGE_PIECE_MS } from '../hooks/register'
import { ART_COLUMNS, artFrame, artPixel, MOVING } from '../hooks/art'
import { isLight, lightHex, lightProps, setLight, setTheme, themedEls, themedSvg, tint, tintHex } from '../hooks/theme'
import { importsOf, moduleLinks, moduleOf, relPath, withTouch } from '../hooks/agents'
import { afterPrompt, currentStep, phaseAtTurnEnd, progressShare, progressShows, progressTitle, soundArgv, stepNumber, stepsFromTodos, withTaskCreated, withTaskUpdated } from '../hooks/progress'
import { test, BAND, USAGE, jevReply, judgeSays, engine, recordCommands, recordSteps, step, FOOTER, DESK_BAND, appOwnsDrawing, fixturePath, drawn, clickable } from './effortless.helpers'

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

  test('jevRequest: no current_model, criteria with examples, four Nouls; the model question only when asked for', () => {
    const current = { model: 'opus' as const, effort: 'medium' as const, why: '', by: 'manual' as const }
    const body = jevRequest('次のやつも頼む', current, 'user: x', false)
    expect(Object.keys(body.state)).toEqual(['task', 'current_effort', 'recent_conversation', 'next_message'])
    expect(body.state.task).not.toContain('one step lower on Opus')
    expect(body.state.task).not.toContain('needs no tools is low')
    expect(Object.keys(body.questions)).toEqual(['effort', 'continues_work', 'needs_lookup', 'starts_plan', 'light_reply'])
    expect(body.questions.effort.criteria.medium.examples).toContain('Is the staging DB still on the old schema?')
    expect(body.questions.continues_work.type).toBe('noul')
    expect(Object.keys(jevRequest('x', current, '', true).questions)).toEqual(['effort', 'model', 'continues_work', 'needs_lookup', 'starts_plan', 'light_reply'])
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
    // A level glued to the word (a label such as "EffortMax") describes a state; it names nothing.
    expect(namedEffort('このセッション、一番最初からEffortMaxのまま動いているのですが')).toBeUndefined()
    expect(namedEffort('the effortMax label stays on')).toBeUndefined()
    expect(namedEffort('effort:high for this one')).toBe('high')
    expect(namedEffort('Effort maxでお願い')).toBe('max')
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
        { name: 'design', effort: 'judge', skills: ['brainstorming', 'grill-with-docs', 'grilling', 'writing-plans', 'plan-review-loop'] },
        { name: 'build', effort: 'judge', skills: ['executing-plans', 'subagent-driven-development', 'test-driven-development', 'split-exec'] },
        { name: 'check', effort: 'judge', skills: ['requesting-code-review', 'code-review', 'verification-before-completion'] },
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

  test('/effortless bench asks Jev about a skill case with no continues-work floor, as at a real skill load', async ($, on) => {
    engine(on, { TYPESAFE_API_KEY: 'k' })
    mock.clock(on)
    judgeSays(on, '{"model":"opus","effort":"medium","why":"x"}')
    on('http.fetch', () => ({
      value: { status: 200, ok: true, headers: {}, text: JSON.stringify({ answers: { effort: { choice: 'medium', confidence: 0.8 }, continues_work: { noul: 0.9 }, needs_lookup: { noul: 0.1 }, starts_plan: { noul: 0.1 } }, usage: USAGE }) },
    }) as never)
    const at = (id: string, skill?: string) =>
      ({ id, kind: 'k', current: { model: 'opus', effort: 'xhigh' }, message: 'carry on with the steps of the export plan please', ok: ['medium'], ...(skill ? { skill } : {}) })
    const cases = { cases: [at('s', 'executing-plans'), at('m')] }
    on('fs.read', (_$, e) => ({ value: String(e.path).endsWith('judge-cases.json') ? JSON.stringify(cases) : '' }) as never)
    const written: Record<string, string> = {}
    on('fs.write', (_$, e) => {
      written[String(e.path)] = String(e.text)
      return { value: undefined } as never
    })
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    on('command.register', () => ({ value: undefined }) as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    await $.command.run({ command: 'effortless', args: 'bench' })
    const json = Object.entries(written).find(([p]) => p.endsWith('.json'))![1]
    const jev = (JSON.parse(json).answers as { id: string; judge: string; effort: string }[]).filter(a => a.judge === 'jev')
    expect(jev.find(a => a.id === 's')?.effort).toBe('medium')
    expect(jev.find(a => a.id === 'm')?.effort).toBe('xhigh')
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

