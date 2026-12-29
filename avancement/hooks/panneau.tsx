import type { ElementTable } from 'claude-code'

import type { Etat, Plan, Point, Resume, Vue } from '../types'
import { LIBELLES, SIGNES } from './config'
import { apercu, compter, nomDepot, parEtat, phrase, quand } from './regles'

type Repliable = 'detailsOuverts' | 'faitsOuverts' | 'coteOuvert'

export type Actions = {
  cocher: (id: string) => void
  copier: (commande: string) => void
  basculer: (section: Repliable) => void
  choisir: (cle: string) => void
}

export type Donnees = {
  plan: Plan | null
  autres: readonly Resume[]
  vue: Vue
  commits: number
  maintenant: number
}

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? 's' : ''}`

/** Quel chantier, dans quel dépôt, noté quand : de quoi savoir si le plan est à jour. */
function entete({ Box, Text, Link, Progress }: ElementTable, plan: Plan, commits: number, maintenant: number) {
  const { faits, total } = compter(plan)
  const origine = [nomDepot(plan.racine), plan.reference, `noté par Claude ${quand(plan.majA, maintenant)}`]

  return (
    <Box flexDirection="column">
      <Text weight="bold">{plan.titre}</Text>
      <Box flexDirection="row" gap={1}>
        <Text size="caption" dimColor>
          {origine.filter(morceau => morceau !== null).join(' · ')}
        </Text>
        {plan.lien !== null && <Link href={plan.lien} label="Ouvrir le suivi" />}
      </Box>
      {commits > 0 && (
        <Text size="caption" color="yellow">
          {`${pluriel(commits, 'commit')} depuis : le plan est peut-être en retard.`}
        </Text>
      )}
      <Progress
        label="Étapes"
        value={faits}
        max={Math.max(1, total)}
        valueText={`${pluriel(faits, 'faite')} sur ${pluriel(total, 'prévue')}`}
        color={total > 0 && faits === total ? 'success' : 'claude'}
      />
    </Box>
  )
}

/** Un point : son titre, à qui il revient, pourquoi il reste, et la commande s'il y en a une. */
function lignePoint({ Box, Text, Button }: ElementTable, point: Point, etiquette: string | null, actions: Actions) {
  const { signe, couleur } = SIGNES[point.etat]
  const estFini = point.etat === 'fait'
  const { commande } = point

  return (
    <Box flexDirection="column">
      <Box flexDirection="row" flexWrap="nowrap" gap={1} justifyContent="space-between">
        <Box flexDirection="row" flexWrap="nowrap" gap={1} flexShrink={1} minWidth={0}>
          <Text color={couleur}>{signe}</Text>
          <Text weight={point.etat === 'en_cours' || point.etat === 'a_toi' ? 'semibold' : 'regular'} dimColor={estFini}>
            {etiquette !== null && <Text color={couleur}>{`${etiquette} : `}</Text>}
            {point.titre}
          </Text>
        </Box>
        {(point.etat === 'a_toi' || point.cocheDepuis !== null) && (
          <Box flexShrink={0}>
            <Button key={`coche-${point.id}`} dimColor={estFini} onPress={() => actions.cocher(point.id)}>
              {estFini ? 'Annuler' : "C'est fait"}
            </Button>
          </Box>
        )}
      </Box>
      {!estFini && (point.qui !== null || point.explication !== null) && (
        <Box paddingLeft={2}>
          <Text size="footnote" dimColor>
            {[point.qui, point.explication].filter(texte => texte !== null).join(' : ')}
          </Text>
        </Box>
      )}
      {!estFini && commande !== null && (
        <Box flexDirection="row" flexWrap="nowrap" gap={1} paddingLeft={2} justifyContent="space-between">
          <Box flexShrink={1} minWidth={0}>
            <Text size="footnote" mono>
              {commande}
            </Text>
          </Box>
          <Box flexShrink={0}>
            <Button key={`copie-${point.id}`} dimColor onPress={() => actions.copier(commande)}>
              Copier
            </Button>
          </Box>
        </Box>
      )}
    </Box>
  )
}

/** « À toi », ou « À toi (1 sur 3) » quand d'autres points du même état attendent dans le détail. */
const etiquetteDe = (plan: Plan, etat: Etat): string => {
  const combien = parEtat(plan, etat).length
  const nom = etat === 'a_faire' ? 'Ensuite' : LIBELLES[etat]

  return combien > 1 ? `${nom} (1 sur ${combien})` : nom
}

/** L'essentiel, sans défilement : ce qui attend la personne, ce qui avance, ce qui vient après. */
function vueCourte(table: ElementTable, plan: Plan, dernierCoche: string | null, actions: Actions) {
  const { Box, Text } = table
  const points = apercu(plan)
  const coche = plan.points.find(point => point.id === dernierCoche && point.cocheDepuis !== null)

  return (
    <Box flexDirection="column">
      {points.length === 0 && <Text color="success">{phrase(plan)}</Text>}
      {points.map(point => {
        // Le pourquoi n'est utile d'emblée que pour ce que la personne doit faire.
        const montre = point.etat === 'a_toi' ? point : { ...point, explication: null, commande: null }

        return lignePoint(table, montre, etiquetteDe(plan, point.etat), actions)
      })}
      {coche !== undefined && lignePoint(table, coche, 'Coché', actions)}
    </Box>
  )
}

function section(table: ElementTable, plan: Plan, etat: Etat, actions: Actions) {
  const { Box, Text } = table
  const points = parEtat(plan, etat)
  if (points.length === 0) return null

  return (
    <Box flexDirection="column" gap={etat === 'a_toi' || etat === 'en_cours' ? 1 : 0}>
      <Text size="footnote" weight="semibold" color={SIGNES[etat].couleur}>
        {`${LIBELLES[etat].toUpperCase()} · ${points.length}`}
      </Text>
      {points.map(point => lignePoint(table, point, null, actions))}
    </Box>
  )
}

/** Une section repliée par défaut : son nombre suffit, le détail s'ouvre d'un clic. */
function sectionRepliee(
  table: ElementTable,
  plan: Plan,
  etat: Etat,
  estOuverte: boolean,
  basculer: () => void,
  actions: Actions,
) {
  const { Box, Button } = table
  const points = parEtat(plan, etat)
  if (points.length === 0) return null

  return (
    <Box flexDirection="column">
      <Box flexDirection="row">
        <Button key={`section-${etat}`} dimColor onPress={basculer}>
          {`${estOuverte ? '▾' : '▸'} ${LIBELLES[etat]} · ${points.length}`}
        </Button>
      </Box>
      {estOuverte && points.map(point => lignePoint(table, point, null, actions))}
    </Box>
  )
}

function autresChantiers({ Box, Text, Button }: ElementTable, autres: readonly Resume[], actions: Actions) {
  if (autres.length === 0) return null

  return (
    <Box flexDirection="column">
      <Text size="footnote" weight="semibold" dimColor>
        AUTRES CHANTIERS
      </Text>
      {autres.map(autre => (
        <Box flexDirection="row">
          <Button key={`chantier-${autre.cle}`} dimColor onPress={() => actions.choisir(autre.cle)}>
            {`${autre.titre} · ${autre.faits} sur ${autre.total}`}
          </Button>
        </Box>
      ))}
    </Box>
  )
}

function vueDetaillee(table: ElementTable, { plan, autres, vue }: Donnees & { plan: Plan }, actions: Actions) {
  const { Box } = table

  return (
    <Box flexDirection="column" gap={1}>
      {section(table, plan, 'a_toi', actions)}
      {section(table, plan, 'en_cours', actions)}
      {section(table, plan, 'a_faire', actions)}
      {section(table, plan, 'en_attente', actions)}
      {sectionRepliee(table, plan, 'fait', vue.faitsOuverts, () => actions.basculer('faitsOuverts'), actions)}
      {sectionRepliee(table, plan, 'de_cote', vue.coteOuvert, () => actions.basculer('coteOuvert'), actions)}
      {autresChantiers(table, autres, actions)}
    </Box>
  )
}

/** Le panneau : court d'abord, tout le plan d'un clic. */
export function dessiner(table: ElementTable, donnees: Donnees, actions: Actions) {
  const { Box, Text, Button } = table
  const { plan, autres, vue, commits, maintenant } = donnees

  if (plan === null) {
    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        <Text weight="semibold">Aucun plan pour ce projet.</Text>
        <Text dimColor>Il apparaîtra ici dès qu'un travail à plusieurs étapes commencera.</Text>
        {autresChantiers(table, autres, actions)}
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      {entete(table, plan, commits, maintenant)}
      {vue.detailsOuverts
        ? vueDetaillee(table, { ...donnees, plan }, actions)
        : vueCourte(table, plan, vue.dernierCoche, actions)}
      <Box flexDirection="row">
        <Button key="details" dimColor onPress={() => actions.basculer('detailsOuverts')}>
          {vue.detailsOuverts ? '▾ Réduire' : '▸ Tout voir'}
        </Button>
      </Box>
    </Box>
  )
}

/** La ligne au-dessus de la saisie, quand le panneau n'est pas à l'écran. Elle tient sur une rangée. */
export function dessinerBande({ Box, Text, Button }: ElementTable, plan: Plan | null, ouvrir: () => void) {
  if (plan === null) return <Text dimColor>Avancement : aucun plan pour ce projet</Text>

  const etat = apercu(plan)[0]?.etat ?? 'fait'

  return (
    <Box flexDirection="row" flexWrap="nowrap" gap={1} justifyContent="space-between">
      <Box flexShrink={1} minWidth={0}>
        <Text wrap="truncate-end">
          <Text color={SIGNES[etat].couleur}>{`${SIGNES[etat].signe} ${phrase(plan)}`}</Text>
          <Text dimColor>{` · ${plan.titre}`}</Text>
        </Text>
      </Box>
      <Box flexShrink={0}>
        <Button key="voir" onPress={ouvrir}>
          Voir
        </Button>
      </Box>
    </Box>
  )
}
