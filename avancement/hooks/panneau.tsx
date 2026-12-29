import type { ElementTable } from 'claude-code'

import type { Etat, Plan, Point, Resume, Vue } from '../types'
import { LIBELLES, SIGNES } from './config'
import { compter, parEtat, phrase, quand } from './regles'

export type Actions = {
  cocher: (id: string) => void
  copier: (commande: string) => void
  basculer: (section: 'faitsOuverts' | 'coteOuvert') => void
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

function entete({ Box, Text, Link, Progress }: ElementTable, plan: Plan) {
  const { faits, total, pourcent } = compter(plan)

  return (
    <Box flexDirection="column">
      <Text size="heading" weight="bold">
        {plan.titre}
      </Text>
      {(plan.reference !== null || plan.lien !== null) && (
        <Box flexDirection="row" gap={1}>
          {plan.reference !== null && (
            <Text size="footnote" dimColor>
              {plan.reference}
            </Text>
          )}
          {plan.lien !== null && <Link href={plan.lien} label="Ouvrir le suivi" />}
        </Box>
      )}
      <Progress
        label="Avancement"
        value={faits}
        max={Math.max(1, total)}
        valueText={`${pourcent} % · ${pluriel(faits, 'fait')} sur ${total}`}
        color={pourcent === 100 ? 'success' : 'claude'}
      />
    </Box>
  )
}

/** Un point : son titre, à qui il revient, pourquoi il reste, et la commande s'il y en a une. */
function lignePoint({ Box, Text, Button }: ElementTable, point: Point, actions: Actions) {
  const { signe, couleur } = SIGNES[point.etat]
  const estFini = point.etat === 'fait'
  const { commande } = point

  return (
    <Box flexDirection="column">
      <Box flexDirection="row" gap={1} justifyContent="space-between">
        <Box flexDirection="row" gap={1} flexShrink={1}>
          <Text color={couleur}>{signe}</Text>
          <Text weight={point.etat === 'en_cours' || point.etat === 'a_toi' ? 'semibold' : 'regular'} dimColor={estFini}>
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
        <Box flexDirection="row" gap={1} paddingLeft={2} justifyContent="space-between">
          <Box flexShrink={1}>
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

function section(table: ElementTable, plan: Plan, etat: Etat, actions: Actions) {
  const { Box, Text } = table
  const points = parEtat(plan, etat)
  if (points.length === 0) return null

  return (
    <Box flexDirection="column" gap={etat === 'a_toi' || etat === 'en_cours' ? 1 : 0}>
      <Text size="footnote" weight="semibold" color={etat === 'a_toi' ? 'warning' : undefined} dimColor={etat !== 'a_toi'}>
        {`${LIBELLES[etat].toUpperCase()} · ${points.length}`}
      </Text>
      {points.map(point => lignePoint(table, point, actions))}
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
      {estOuverte && points.map(point => lignePoint(table, point, actions))}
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
            {`${autre.titre} · ${autre.pourcent} %`}
          </Button>
        </Box>
      ))}
    </Box>
  )
}

/** Dit de quand date le plan, et prévient quand du travail a été enregistré depuis. */
function fraicheur({ Box, Text }: ElementTable, plan: Plan, commits: number, maintenant: number) {
  return (
    <Box flexDirection="column">
      <Text size="caption" dimColor>
        {`Mis à jour ${quand(plan.majA, maintenant)}`}
      </Text>
      {commits > 0 && (
        <Text size="caption" color="warning">
          {`${pluriel(commits, 'commit')} depuis : le plan est peut-être en retard.`}
        </Text>
      )}
    </Box>
  )
}

/** Le panneau entier : ce qui se passe et ce qui attend la personne d'abord, le terminé replié en bas. */
export function dessiner(table: ElementTable, donnees: Donnees, actions: Actions) {
  const { Box, Text } = table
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
      {entete(table, plan)}
      {section(table, plan, 'en_cours', actions)}
      {section(table, plan, 'a_toi', actions)}
      {section(table, plan, 'a_faire', actions)}
      {section(table, plan, 'en_attente', actions)}
      {sectionRepliee(table, plan, 'fait', vue.faitsOuverts, () => actions.basculer('faitsOuverts'), actions)}
      {sectionRepliee(table, plan, 'de_cote', vue.coteOuvert, () => actions.basculer('coteOuvert'), actions)}
      {autresChantiers(table, autres, actions)}
      {fraicheur(table, plan, commits, maintenant)}
    </Box>
  )
}

/** La ligne au-dessus de la saisie. */
export function dessinerBande({ Box, Text, Button }: ElementTable, plan: Plan, ouvrir: () => void) {
  const aToi = parEtat(plan, 'a_toi').length

  return (
    <Box flexDirection="row" gap={1} justifyContent="space-between">
      <Box flexDirection="row" gap={1} flexShrink={1}>
        <Text weight="semibold" tabular color={compter(plan).pourcent === 100 ? 'success' : 'claude'}>
          {`${compter(plan).pourcent} %`}
        </Text>
        <Text dimColor wrap="truncate-end">
          {`${plan.titre} · ${phrase(plan)}`}
        </Text>
      </Box>
      <Box flexDirection="row" gap={1} flexShrink={0}>
        {aToi > 0 && <Text color="warning">{`● ${aToi} à toi`}</Text>}
        <Button key="voir" onPress={ouvrir}>
          Voir
        </Button>
      </Box>
    </Box>
  )
}
