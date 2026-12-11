import { describe, expect, mock } from 'claude-code/testing'
import type { On } from 'claude-code'
import type { Engine } from 'claude-code/testing'
import { helperFloor, namedEffort, parsePhases, phaseOf, bareSkill, DEFAULT_PHASES, hotVisible, looksLikeRedo, REDO_STAY_PROMPTS, routeWorth, syncPlan, tipped, bounded, handoffEvidence, parseHandoffAnswer, withJevKey, parseVerdict, capped, resetLabel, HANDOFF_PROMPT, handoffMessage, withAttachments, endsOnQuestion, keepsEffort, benchGrade, benchReport, judgeFailure, contextFrom, readConfig, asSpent, cacheColor, cacheLabel, cacheClock, cacheSafe, cacheTtlOf, mostlyCached, isFollowUp, isThanks, lastNamed, parseJevAnswer, parseJevKey, jevFloor, jevRequest, leanedVerdict, savedText, forkOutcome, setupNext, setupBack, setupCounter, dashboardLines, flashColor, handoffGlowStep, weighted, handoffLook, isNewer, latestRelease, updateSnoozed, updateFailure, claudeCandidates, noClaudeHint, compactTranscript, judgeGlowSvg, judgeGlowAt, judgeBrightnessAt, JUDGE_RISE_MS, JUDGE_FADE_MS, JUDGE_STEP_MS, JUDGE_PIECE_MS } from '../hooks/register'
import { ART_COLUMNS, artFrame, artPixel, MOVING } from '../hooks/art'
import { isLight, lightHex, lightProps, setLight, setTheme, themedEls, themedSvg, tint, tintHex } from '../hooks/theme'
import { importsOf, moduleLinks, moduleOf, relPath, withTouch } from '../hooks/agents'
import { afterPrompt, currentStep, phaseAtTurnEnd, progressShare, progressShows, progressTitle, soundArgv, stepNumber, stepsFromTodos, withTaskCreated, withTaskUpdated } from '../hooks/progress'
import { test, BAND, USAGE, jevReply, judgeSays, engine, recordCommands, recordSteps, step, FOOTER, DESK_BAND, appOwnsDrawing, fixturePath, drawn, clickable } from './effortless.helpers'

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

  test('a running-hot band closed in an earlier chat stays closed in a new one, read with no state write while drawing', async ($, on) => {
    const kept = new Map<string, unknown>([['hotClosed', { window: `five_hour ${Math.round(Date.parse('2026-10-06T14:20:00Z') / 900_000)}`, percent: 84 }]])
    on('store.get', (_$, e) => ({ value: kept.get(e.key) ?? null }) as never)
    on('store.set', (_$, e) => {
      kept.set(e.key, e.value)
      return { value: undefined } as never
    })
    engine(on, {}, undefined, [], false)
    const mocked = mock.clock(on)
    on('session.usage', () => ({ value: { context: { tokens: 1000, window: 200_000, percent: 1 }, rateLimits: [
      { kind: 'five_hour', percentUsed: 84, resetsAt: '2026-10-06T14:20:00Z' },
      { kind: 'seven_day', percentUsed: 40 },
    ] } }) as never)
    on('ui.toast', () => ({ value: undefined }) as never)
    await start($, on)
    const guide = await $.ui.mount(DESK_BAND)
    await guide.press({ key: 'setup-close' })
    await guide.unmount()
    await mocked.advance(16_000)
    const band = await $.ui.mount(DESK_BAND)
    expect(await drawn(band)).not.toContain('Running hot')
    const debug = String((await $.command.run({ command: 'effortless', args: 'debug' })).text)
    expect(debug).toContain('band error: none')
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

// The phase table before EFR (build-rejudge): every row at a fixed level. Tests of fixed rows pass it as the setting.
const FIXED_PHASES =
  'design=xhigh: brainstorming, grill-with-docs, grilling, writing-plans, plan-review-loop; ' +
  'build=medium: executing-plans, subagent-driven-development, test-driven-development, split-exec; ' +
  'check=high: requesting-code-review, code-review, verification-before-completion'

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
    expect(parsePhases('design=judge: brainstorming; build=medium: tdd')).toEqual([
      { name: 'design', effort: 'judge', skills: ['brainstorming'] },
      { name: 'build', effort: 'medium', skills: ['tdd'] },
    ])
    expect(parsePhases(DEFAULT_PHASES).map(p => `${p.name}=${p.effort}`)).toEqual(['design=judge', 'build=judge', 'check=judge'])
  })

  /** The engine beneath: judge low, every request recorded with the effort it carried, a Skill call that expands the skill. */
  function rig($: Engine, on: On, model = 'claude-opus-5-5', env: Record<string, string> = {}, verdicts: (string | null)[] = ['low']) {
    engine(on, { EFFORTLESS_LOG: '/x/proof.log', ...env }, model)
    mock.clock(on)
    const asked: string[] = []
    on('model.complete', (_$, e) => {
      // The judge's answers in order, the last one again after; null is an answer with no verdict in it.
      const effort = verdicts[Math.min(asked.length, verdicts.length - 1)]
      asked.push(e.prompt)
      const text = effort === null ? 'no verdict here' : `{"model":"opus","effort":"${effort}","why":"small"}`
      return { value: { isAnswered: true as const, text, usage: USAGE } }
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
    // Skills that run forked (context: fork): their text never joins the chat.
    const forked = new Set<string>()
    on('tool.call', async (_$, e) => {
      const skill = (e as { skill?: string }).skill
      if (e.tool === 'Skill' && skill && forked.has(skill)) return { result: { status: 'forked' }, isError: false } as never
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
    return { asked, written, sent, files, forked, at, typed, done, skill, debug }
  }

  test('with the default table a table skill starts its phase, and the judge still decides every message', async ($, on) => {
    const r = rig($, on)
    await r.typed('/brainstorming the settings page')
    await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
    await r.at('t1', 0)
    await r.done('t1')
    await r.typed('what about the error types?')
    await r.at('t2', 0)
    expect(r.asked.length).toBe(2)
    expect(r.sent).toEqual(['low', 'low'])
    expect(await r.debug()).toContain('phase: design (judge)')
  })

  test('a judge-row skill loaded mid-turn asks the judge about the work ahead; the next request takes its answer', async ($, on) => {
    const r = rig($, on, undefined, undefined, ['high', 'medium'])
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    await r.at('t1', 2)
    expect(r.sent).toEqual(['high', 'medium', 'medium'])
    expect(r.asked.length).toBe(2)
    expect(r.asked[1]).toContain('"executing-plans"')
    expect(r.asked[1]).toContain('implement the plan in docs/plan.md')
    expect(r.written['/x/proof.log'] ?? '').toContain('skill superpowers:executing-plans: the build phase, judged by haiku: medium')
  })

  test('with the default table a level named alongside a typed table skill wins, and the judge is not asked', async ($, on) => {
    const r = rig($, on)
    await r.typed('/brainstorming max effort, the whole settings model')
    await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
    await r.at('t1', 0)
    await r.skill('superpowers:writing-plans')
    await r.at('t1', 1)
    expect(r.sent).toEqual(['max', 'max'])
    expect(r.asked.length).toBe(0)
  })

  test('steps from before /clear never reach the judge at a skill load in the new chat', async ($, on) => {
    on('session.start', (_$, e) => ({ cwd: e.cwd }) as never)
    const r = rig($, on, undefined, undefined, ['high', 'medium'])
    await $.tool.call({ tool: 'TodoWrite', todos: [{ content: 'secret old chat step', status: 'pending', activeForm: 'x' }] } as never)
    await $.session.start({ cwd: '.', surface: 'desktop', isInteractive: true } as never)
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    expect(r.asked.length).toBe(2)
    expect(r.asked[1]).not.toContain('secret old chat step')
  })

  test('the judge may keep max at a skill load; a turn nobody typed after it drops the max to xhigh', async ($, on) => {
    const r = rig($, on, undefined, undefined, ['max', 'max'])
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    await r.done('t1')
    await r.at('notification', 0)
    expect(r.sent).toEqual(['max', 'max', 'xhigh'])
  })

  test('no verdict at a skill load leaves the level as it was', async ($, on) => {
    const r = rig($, on, undefined, undefined, ['high', null])
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    expect(r.sent).toEqual(['high', 'high'])
    expect(r.written['/x/proof.log'] ?? '').toContain('skill superpowers:executing-plans: the build phase, no verdict, high stays')
  })

  test('a level named for the turn, or a skill that sets its own effort, wins: no judge at the load', async ($, on) => {
    const r = rig($, on, undefined, undefined, ['high', 'medium'])
    r.files['probe-own'] = { name: 'probe-own', effort: 'high' }
    await r.typed('Use low effort. Implement the plan.')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    await r.done('t1')
    await r.typed('now the next task')
    await r.at('t2', 0)
    await r.skill('probe-own')
    await r.at('t2', 1, 'high')
    expect(r.sent).toEqual(['low', 'low', 'high', 'high'])
    expect(r.asked.length).toBe(1)
  })

  test('a typed judge-row skill is judged once, at the turn start, with its description', async ($, on) => {
    const r = rig($, on)
    await r.typed('/brainstorming the settings page')
    await $.skill.prompt({ skill: 'superpowers:brainstorming', text: 'the skill', frontmatter: {}, source: 'plugin' } as never)
    await r.at('t1', 0)
    expect(r.asked.length).toBe(1)
  })

  test('a skill a subagent loads, or a forked skill, asks no judge', async ($, on) => {
    const r = rig($, on, undefined, undefined, ['high', 'low'])
    r.forked.add('superpowers:subagent-driven-development')
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await $.tool.call({ tool: 'Skill', skill: 'superpowers:executing-plans', agentId: 'a1' } as never)
    await r.skill('superpowers:subagent-driven-development')
    await r.at('t1', 1)
    expect(r.asked.length).toBe(1)
    expect(r.sent).toEqual(['high', 'high'])
  })

  test('on a Haiku chat a skill load asks no judge', async ($, on) => {
    const r = rig($, on, 'claude-haiku-5-5')
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    expect(r.asked.filter(p => p.includes('Mid-task')).length).toBe(0)
  })

  test('with Auto off a skill load asks no judge', async ($, on) => {
    const r = rig($, on)
    await $.command.run({ command: 'effortless', args: 'auto' })
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    expect(r.asked.filter(p => p.includes('Mid-task')).length).toBe(0)
  })

  test('two judge-row skills in one turn: two judgments, the later one goes out', async ($, on) => {
    const r = rig($, on, undefined, undefined, ['high', 'xhigh', 'medium'])
    await r.typed('plan and build the export')
    await r.at('t1', 0)
    await r.skill('superpowers:brainstorming')
    await r.skill('superpowers:writing-plans')
    await r.at('t1', 1)
    expect(r.asked.length).toBe(3)
    expect(r.sent).toEqual(['high', 'medium'])
  })

  test('Max holds at a skill load: a max answer goes out as high under a Max of high', { options: { effortCeiling: 'high' } } as never, async ($, on) => {
    const r = rig($, on, undefined, undefined, ['medium', 'max'])
    await r.typed('implement the plan in docs/plan.md')
    await r.at('t1', 0)
    await r.skill('superpowers:executing-plans')
    await r.at('t1', 1)
    expect(r.sent).toEqual(['medium', 'high'])
  })

  test('a table skill mid-turn switches at once; the phase holds the next turns with no judge until another table skill', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('a level named for the turn wins over a table skill loaded in it; the phase takes the next message', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('the skill loaded last decides: one without its own effort after one with lets the pick go out again', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('on Fable a ToolSearch right after a skill leaves the skill as the break: its phase goes out', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('a turn nobody typed (a subagent\'s notice) runs at the phase, not at a level named the turn before', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('a typed table skill starts its phase with no judge; a skill a subagent loads changes nothing', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('the phase a typed table skill starts is logged as Auto\'s decision, and so is the phase of the next message', { options: { phases: FIXED_PHASES } } as never, async ($, on) => {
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

  test('run from a folder (--plugin-dir), the update check keeps its git cache in the temp folder, not in that folder', DESK, async ($, on) => {
    const w = world(on, { installed: '1.0.1', latest: '1.0.1', git: JSON.stringify([{ version: '1.0.2', note: 'From git.' }]), env: { TMPDIR: '/tmp/fx' } })
    await start($)
    await settle()
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const panel = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await pastSetup(panel)
    await $.command.run({ command: 'effortless', args: 'settings' } as never)
    const again = await $.ui.mount({ plugin: 'effortless', surface: 'desktop', ...BAND })
    await again.press({ key: 'settings-check-update' })
    await settle()
    const gitDirs = w.ran.filter(r => r.startsWith('git ')).map(r => r.split(' ').find(p => p.includes('effortless-release-check')))
    expect(gitDirs.length).toBeGreaterThan(0)
    expect(gitDirs.every(d => d === '/tmp/fx/effortless-release-check')).toBe(true)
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
