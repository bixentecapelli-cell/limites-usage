import { expect, mock, test } from 'claude-code/testing'
import type { On, SessionRateLimit } from 'claude-code'

// Mardi 8 décembre 2026, 21:15 UTC, soit 22:15 à Paris.
const NOW = Date.UTC(2026, 11, 8, 21, 15)
const MIN = 60_000
const HEURE = 60 * MIN

const BAND = {
  plugin: 'limites-usage',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 10 },
    view: {},
  },
} as const

const LIMITES: SessionRateLimit[] = [
  // Dans 2h15 : mercredi 00:30 à Paris.
  { kind: 'five_hour', percentUsed: 23.5, resetsAt: new Date(NOW + 2 * HEURE + 15 * MIN).toISOString() },
  // Samedi 12 décembre 00:15 UTC, soit 01:15 à Paris.
  { kind: 'seven_day', percentUsed: 87, resetsAt: new Date(Date.UTC(2026, 11, 12, 0, 15)).toISOString() },
]

/** Le moteur sous le mod : une session qui démarre et ses mesures d'usage. */
const moteur = (on: On, rateLimits: SessionRateLimit[]) => {
  const clock = mock.clock(on, { now: NOW })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.usage', () => ({
    value: { startedAt: 0, context: { window: 200_000 }, rateLimits },
  }))
  return clock
}

type Trouve = { text: string; props: Record<string, unknown> }
type Ui = {
  find: (q: { type?: string; text?: string | RegExp }) => Promise<Trouve | undefined>
  findAll: (q: { type?: string }) => Promise<Trouve[]>
}

/** La ligne d'une fenêtre au terminal : un seul Text qui commence par son libellé. */
const ligneTerminal = async (ui: Ui, libelle: string) =>
  (await ui.find({ type: 'Text', text: new RegExp(`^${libelle}`) }))?.text

/** La capsule d'une fenêtre dans l'app, par son texte alternatif. */
const capsuleDe = async (ui: Ui, libelle: string) =>
  (await ui.findAll({ type: 'Svg' })).find(s => String(s.props.alt).startsWith(`${libelle} :`))

const GRAPHIQUES = ['desktop', 'vscode', 'mobile'] as const

test('dans l’app, des capsules fines aux couleurs d’Apple, heures de Paris', async ($, on) => {
  moteur(on, LIMITES)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  for (const surface of GRAPHIQUES) {
    const ui = await $.ui.mount({ ...BAND, surface })

    const h5 = await capsuleDe(ui, '5 h')
    expect(h5?.props.alt).toBe('5 h : 24 % utilisés')
    expect(h5?.props.height).toBe(4)
    expect(String(h5?.props.source)).toContain('width="31.7" height="4" rx="2" fill="#34C759"')

    const semaine = await capsuleDe(ui, 'Semaine')
    expect(String(semaine?.props.source)).toContain('fill="#FF3B30"')

    expect((await ui.find({ type: 'Text', text: '24 %' }))?.text).toBe('24 %')
    const rouge = await ui.find({ type: 'Text', text: '87 %' })
    expect(rouge?.props.color).toBe('error')
    expect((await ui.find({ type: 'Text', text: /^↻ demain/ }))?.text).toBe('↻ demain 00:30 · dans 2h15')
    expect((await ui.find({ type: 'Text', text: /^↻ sam/ }))?.text).toBe('↻ sam. 01:15 · dans 3j 3h')
    await ui.unmount()
  }
})

test('au terminal, un trait fin', async ($, on) => {
  moteur(on, LIMITES)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ligneTerminal(ui, '5 h')).toBe('5 h     ━━━━━━━━━━━━━━ 24 %  ↻ demain 00:30 · dans 2h15')
  expect(await ligneTerminal(ui, 'Semaine')).toBe('Semaine ━━━━━━━━━━━━━━ 87 %  ↻ sam. 01:15 · dans 3j 3h')
  expect(await ui.find({ type: 'Svg' })).toBeUndefined()
  await ui.unmount()
})

test('le temps restant avance avec l’horloge', async ($, on) => {
  const clock = moteur(on, LIMITES)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(HEURE)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^↻ demain/ }))?.text).toBe('↻ demain 00:30 · dans 1h15')
  await ui.unmount()
})

test('une fenêtre passée sa remise à zéro repart à 0 %', async ($, on) => {
  const clock = moteur(on, LIMITES)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(3 * HEURE)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const h5 = await capsuleDe(ui, '5 h')
  expect(h5?.props.alt).toBe('5 h : 0 % utilisés')
  expect(String(h5?.props.source)).not.toContain('#34C759')
  expect(await ui.find({ type: 'Text', text: 'remise à zéro faite' })).toBeDefined()
  await ui.unmount()
})

test('sans mesure, la bande le dit', async ($, on) => {
  moteur(on, [])
  await $.session.start({ cwd: '/', surface: 'mobile', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'mobile' })
  const t = await ui.find({ type: 'Text', text: /après la 1re réponse/ })
  expect(t?.text).toBe('Limites 5 h / semaine : affichées après la 1re réponse de Claude')
  await ui.unmount()
})

test('le fuseau se règle', { options: { fuseau: 'America/Montreal' } }, async ($, on) => {
  moteur(on, LIMITES)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  // 21:15 UTC = 16:15 à Montréal ; la remise 5 h tombe à 18:30, le même jour.
  expect((await ui.find({ type: 'Text', text: /^↻ 18/ }))?.text).toBe('↻ 18:30 · dans 2h15')
  await ui.unmount()
})

test('une nouvelle mesure met la bande à jour', async ($, on) => {
  moteur(on, LIMITES)
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  await $.session.measure({
    context: { window: 200_000 },
    rateLimits: [{ ...LIMITES[0]!, percentUsed: 61.2 }, LIMITES[1]!],
    changed: ['rateLimits'],
  })

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  const h5 = await capsuleDe(ui, '5 h')
  expect(h5?.props.alt).toBe('5 h : 61 % utilisés')
  expect(String(h5?.props.source)).toContain('fill="#FF9500"')
  await ui.unmount()
})
