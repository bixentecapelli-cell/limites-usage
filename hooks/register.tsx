import { atom, read, update } from 'claude-code'
import type { Register, SessionRateLimit } from 'claude-code'

import type { Fenetre } from '../types'

// Les fenêtres 5 h et semaine de la dernière mesure, et un tic d'horloge qui
// redessine la bande pour que le temps restant avance.
const fenetres = atom({ plugin: 'limites-usage', key: 'fenetres' } as const, [] as Fenetre[])
const maintenant = atom({ plugin: 'limites-usage', key: 'maintenant' } as const, 0)

const LIBELLES: Record<string, string> = { five_hour: '5 h', seven_day: 'Semaine' }
const ORDRE = ['five_hour', 'seven_day']
const TIC_MS = 30_000

/** Garde les fenêtres 5 h et semaine, dans cet ordre, en valeurs simples. */
export const garder = (limites: readonly SessionRateLimit[]): Fenetre[] =>
  ORDRE.flatMap(kind => {
    const l = limites.find(x => x.kind === kind)
    return l ? [{ kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt }] : []
  })

/** Les formats d'heure dans le fuseau voulu, Europe/Paris s'il est invalide. */
export const formats = (fuseau: string) => {
  const faire = (timeZone: string) => ({
    heure: new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    jour: new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }),
    nomJour: new Intl.DateTimeFormat('fr-FR', { timeZone, weekday: 'short' }),
  })
  try {
    return faire(fuseau)
  } catch {
    return faire('Europe/Paris')
  }
}

type Formats = ReturnType<typeof formats>

/** « 14:30 » aujourd'hui, « demain 01:15 », sinon « sam. 01:15 ». */
export const quand = (f: Formats, resetMs: number, nowMs: number): string => {
  const heure = f.heure.format(resetMs)
  const jour = f.jour.format(resetMs)
  if (jour === f.jour.format(nowMs)) return heure
  if (jour === f.jour.format(nowMs + 86_400_000)) return `demain ${heure}`
  return `${f.nomJour.format(resetMs)} ${heure}`
}

/** « 3j 4h », « 2h15 », « 12 min ». */
export const restant = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000))
  const j = Math.floor(s / 86_400)
  const h = Math.floor((s % 86_400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (j > 0) return `${j}j ${h}h`
  if (h > 0) return `${h}h${String(m).padStart(2, '0')}`
  return `${m} min`
}

// Couleurs système d'Apple : vert, orange, rouge, et le gris de piste.
const POMME = { vert: '#34C759', orange: '#FF9500', rouge: '#FF3B30' }
const PISTE = '#787880'

/** Vert sous 50 %, orange de 50 à 79 %, rouge à partir de 80 %. */
export const niveau = (pct: number) => (pct >= 80 ? 'rouge' : pct >= 50 ? 'orange' : 'vert') as keyof typeof POMME

/** La même chose en couleur du thème, pour le terminal. */
const THEME = { vert: 'success', orange: 'warning', rouge: 'error' } as const

const LARGEUR = 132
const EPAISSEUR = 4

/** Une capsule fine et arrondie, sa piste grise et son remplissage. */
export const capsule = (pct: number): string => {
  const p = Math.min(100, Math.max(0, pct))
  const r = EPAISSEUR / 2
  const plein = p <= 0 ? 0 : Math.max(EPAISSEUR, (LARGEUR * p) / 100)
  const remplissage = plein
    ? `<rect width="${plein.toFixed(1)}" height="${EPAISSEUR}" rx="${r}" fill="${POMME[niveau(p)]}"/>`
    : ''
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${LARGEUR}" height="${EPAISSEUR}" viewBox="0 0 ${LARGEUR} ${EPAISSEUR}">` +
    `<rect width="${LARGEUR}" height="${EPAISSEUR}" rx="${r}" fill="${PISTE}" fill-opacity="0.24"/>` +
    remplissage +
    '</svg>'
  )
}

/** Au terminal : un trait fin de 14 cellules, la part pleine et la piste. */
export const trait = (pct: number): [string, string] => {
  const n = Math.round((Math.min(100, Math.max(0, pct)) / 100) * 14)
  return ['━'.repeat(n), '━'.repeat(14 - n)]
}

export const register: Register = (on, options) => {
  const fuseau = typeof options.fuseau === 'string' && options.fuseau ? options.fuseau : 'Europe/Paris'
  const f = formats(fuseau)

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    const usage = await $.session.usage()
    await update($, fenetres, () => garder(usage.rateLimits))

    // Le tic redessine la bande, pour que le temps restant reste juste.
    const tic = async () => {
      const t = await $.clock.now()
      await update($, maintenant, () => t)
    }
    await tic()
    $.clock.every(TIC_MS, () => void tic())

    return result
  })

  // Chaque réponse de l'API remet les pourcentages à jour.
  on('session.measure', async ($, e, next) => {
    if (e.changed.includes('rateLimits')) {
      await update($, fenetres, () => garder(e.rateLimits))
    }
    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)

    const liste = await read($, fenetres)
    const tic = await read($, maintenant)
    const now = Math.max(tic, await $.clock.now())
    const { Box, Text } = $.ui.resolve(e)

    if (liste.length === 0) {
      return (
        <Box>
          <Text dimColor>Limites 5 h / semaine : affichées après la 1re réponse de Claude</Text>
        </Box>
      )
    }

    const terminal = e.surface === 'terminal'
    const els = $.ui.resolve(e)

    return (
      <Box flexDirection="column" rowGap={terminal ? 0 : 'xs'}>
        {liste.map(w => {
          const libelle = LIBELLES[w.kind] ?? w.kind
          const resetMs = w.resetsAt ? Date.parse(w.resetsAt) : NaN
          const aReset = Number.isFinite(resetMs)
          // Une fenêtre déjà repartie à zéro est à 0 % jusqu'à la prochaine mesure.
          const passee = aReset && resetMs <= now
          const pct = passee ? 0 : Math.round(w.percentUsed)
          const infos = !aReset
            ? ''
            : passee
              ? 'remise à zéro faite'
              : `↻ ${quand(f, resetMs, now)} · dans ${restant(resetMs - now)}`
          const couleurPct = pct >= 80 ? THEME.rouge : undefined

          if (terminal || !('Svg' in els)) {
            const [plein, vide] = trait(pct)
            return (
              <Box key={w.kind}>
                <Text>
                  <Text weight="semibold">{libelle.padEnd(8)}</Text>
                  <Text color={THEME[niveau(pct)]}>{plein}</Text>
                  <Text dimColor>{vide}</Text>
                  <Text color={couleurPct} weight="semibold" tabular>{` ${pct} %`.padEnd(6)}</Text>
                  <Text dimColor>{infos ? ` ${infos}` : ''}</Text>
                </Text>
              </Box>
            )
          }

          const { Svg } = els
          return (
            <Box key={w.kind} flexDirection="row" alignItems="center" columnGap="sm" flexWrap="wrap">
              <Box width={8}>
                <Text size="footnote" weight="semibold">{libelle}</Text>
              </Box>
              <Svg
                source={capsule(pct)}
                alt={`${libelle} : ${pct} % utilisés`}
                width={LARGEUR}
                height={EPAISSEUR}
              />
              <Box width={5}>
                <Text size="footnote" weight="semibold" tabular color={couleurPct}>{`${pct} %`}</Text>
              </Box>
              <Text size="footnote" dimColor tabular>{infos}</Text>
            </Box>
          )
        })}
      </Box>
    )
  })
}
