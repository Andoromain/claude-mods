import type { ElementTable } from 'claude-code'

import type { Automate, Brouillon, Creation, Etat, Message } from '../types'
import { AIDE, DERNIERS_MESSAGES, ECHANGES_MAX, EXTRAIT_MAX, MESSAGES_AFFICHES, TYPES } from './config'
import { aTraiter, decisionDe, estAbandonne, estLocal, estPourSession, quand, quiFaitQuoi } from './regles'

export type Actions = {
  envoyer: (cle: string) => void
  supprimer: (cle: string) => void
  transmettre: (message: Message) => void
  reprendre: (message: Message) => void
  ignorer: (messages: readonly Message[]) => void
  creer: (id: string) => void
  annulerCreation: (id: string) => void
  relever: () => void
  deplier: (id: number) => void
  choisirMode: (estAutomatique: boolean) => void
}

type Donnees = { etat: Etat; creation: Creation | null; deplies: readonly number[]; automate: Automate; session: string; brouillons: readonly Brouillon[]; maintenant: number }

function titreSection({ Text }: ElementTable, texte: string, couleur: string | undefined) {
  return (
    <Text size="footnote" weight="semibold" {...(couleur === undefined ? { dimColor: true } : { color: couleur })}>
      {texte}
    </Text>
  )
}

/** Branche et fichiers, en entier : la personne voit tout ce qui part ou arrive. */
function details({ Box, Text }: ElementTable, { branche, fichiers }: Pick<Message, 'branche' | 'fichiers'>) {
  if (branche === null && fichiers.length === 0) return null

  return (
    <Box flexDirection="column">
      {branche !== null && <Text size="footnote" dimColor>{`Branche : ${branche}`}</Text>}
      {fichiers.length > 0 && <Text size="footnote" dimColor>{`Fichiers : ${fichiers.join(', ')}`}</Text>}
    </Box>
  )
}

function carteBrouillon(table: ElementTable, brouillon: Brouillon, actions: Actions) {
  const { Box, Text, Button } = table
  const { cle, statut, erreur, cible, nom } = brouillon

  return (
    <Box flexDirection="column">
      <Text weight="semibold">{TYPES[brouillon.type]}</Text>
      <Text size="caption" dimColor>{`sous le nom « ${nom} », vers ${cible.depot}#${cible.numero}`}</Text>
      <Text>{brouillon.texte}</Text>
      {details(table, brouillon)}
      {brouillon.raisons.length > 0 && <Text color="yellow">{`À vérifier : ${brouillon.raisons.join(' ; ')}`}</Text>}
      {erreur !== null && <Text color="error">{`Envoi non confirmé : ${erreur}`}</Text>}
      {statut === 'envoi' ? (
        <Text dimColor>Envoi en cours…</Text>
      ) : (
        <Box flexDirection="row" gap={1}>
          <Button key={`envoyer-${cle}`} onPress={() => actions.envoyer(cle)}>
            {statut === 'a_verifier' ? 'Vérifier et renvoyer' : 'Envoyer'}
          </Button>
          <Button key={`supprimer-${cle}`} dimColor onPress={() => actions.supprimer(cle)}>
            Supprimer
          </Button>
        </Box>
      )}
    </Box>
  )
}

function carteMessage(table: ElementTable, message: Message, { etat, maintenant }: Donnees, actions: Actions) {
  const { Box, Text, Button } = table
  const decision = decisionDe(message, etat.traites)
  const estEnCours = decision?.suite === 'en_transmission'

  return (
    <Box flexDirection="column">
      <Text weight="semibold">{`${message.compte} · ${TYPES[message.type]}`}</Text>
      <Text size="caption" dimColor>{`nom déclaré : ${message.de} · ${quand(message.creeA, maintenant)}`}</Text>
      <Text>{message.texte}</Text>
      {message.estCoupe && <Text color="yellow">Message coupé : la fin est seulement sur GitHub et ne sera pas transmise.</Text>}
      {details(table, message)}
      {estEnCours && <Text dimColor>Transmission en cours : Claude le lira dès qu’il sera libre.</Text>}
      {estAbandonne(decision, maintenant) && (
        <Box flexDirection="row">
          <Button key={`reprendre-${message.id}`} dimColor onPress={() => actions.reprendre(message)}>
            Remettre à lire
          </Button>
        </Box>
      )}
      {!estEnCours && (
        <Box flexDirection="row" gap={1}>
          <Button key={`transmettre-${message.id}`} onPress={() => actions.transmettre(message)}>
            Transmettre à Claude
          </Button>
          <Button key={`ignorer-${message.id}`} dimColor onPress={() => actions.ignorer([message])}>
            Ignorer
          </Button>
        </Box>
      )}
    </Box>
  )
}

function sectionEnCours(table: ElementTable, { etat, maintenant }: Donnees) {
  const { Box, Text } = table
  const encours = quiFaitQuoi(etat)

  return (
    <Box flexDirection="column">
      {titreSection(table, 'QUI FAIT QUOI', undefined)}
      {encours.length === 0 && <Text dimColor>Aucun travail annoncé.</Text>}
      {encours.map(un => (
        <Box flexDirection="column">
          <Text>{`${estLocal(un, etat.publies) ? 'Toi' : un.compte} : ${un.texte.split('\n')[0]}`}</Text>
          <Text size="footnote" dimColor>
            {[un.branche, un.fichiers.length > 0 ? `${un.fichiers.length} fichier(s)` : null, quand(un.creeA, maintenant)]
              .filter(morceau => morceau !== null)
              .join(' · ')}
          </Text>
        </Box>
      ))}
    </Box>
  )
}

function sectionRecus(table: ElementTable, donnees: Donnees, actions: Actions) {
  const { Box, Text, Button } = table
  const recus = aTraiter(donnees.etat)
  if (recus.length === 0) return <Text dimColor>Aucun message à lire.</Text>
  const caches = recus.length - MESSAGES_AFFICHES

  return (
    <Box flexDirection="column" gap={1}>
      {titreSection(table, `À LIRE · ${recus.length}`, 'yellow')}
      {recus.slice(0, MESSAGES_AFFICHES).map(message => carteMessage(table, message, donnees, actions))}
      {caches > 0 && <Text dimColor>{`et ${caches} de plus, montré(s) ensuite`}</Text>}
      {recus.length > 1 && (
        <Box flexDirection="row">
          <Button key="tout-ignorer" dimColor onPress={() => actions.ignorer(recus.slice(0, MESSAGES_AFFICHES))}>
            Ignorer ceux affichés
          </Button>
        </Box>
      )}
    </Box>
  )
}

/** Les derniers messages déjà traités, des deux côtés : on suit l'échange sans rien cliquer. */
function sectionDerniers(table: ElementTable, { etat, session, maintenant, deplies }: Donnees, actions: Actions) {
  const { Box, Text, Link, Button } = table
  const attente = new Set(aTraiter(etat).map(({ id }) => id))
  const derniers = etat.messages.filter(({ id }) => !attente.has(id)).slice(-DERNIERS_MESSAGES).reverse()
  if (derniers.length === 0 || etat.canal === null) return null
  const { depot, numero } = etat.canal

  return (
    <Box flexDirection="column" gap={1}>
      {titreSection(table, 'DERNIERS MESSAGES', undefined)}
      {derniers.map(un => {
        const estLong = un.texte.length > EXTRAIT_MAX
        const estReduit = estLong && !deplies.includes(un.id)
        const estIci = estLocal(un, etat.publies)
        const estAilleurs = decisionDe(un, etat.traites)?.suite === 'transmis' && !estPourSession(un, etat, session)
        const suite = estIci ? 'envoyé' : decisionDe(un, etat.traites)?.suite === 'transmis' ? (estAilleurs ? 'lu dans une autre session' : 'lu par Claude') : 'ignoré'

        return (
          <Box flexDirection="column">
            <Box flexDirection="row" gap={1}>
              <Text weight="semibold">{estIci ? 'Toi' : un.compte}</Text>
              <Text size="caption" dimColor>{`${suite} · ${quand(un.creeA, maintenant)}`}</Text>
              <Link href={`https://github.com/${depot}/issues/${numero}#issuecomment-${un.id}`} label="Voir" />
            </Box>
            <Text size="footnote">{estReduit ? `${un.texte.slice(0, EXTRAIT_MAX)}…` : un.texte}</Text>
            {estLong && (
              <Box flexDirection="row">
                <Button key={`deplier-${un.id}`} dimColor onPress={() => actions.deplier(un.id)}>
                  {estReduit ? 'Lire en entier' : 'Réduire'}
                </Button>
              </Box>
            )}
            {estAilleurs && (
              <Box flexDirection="row">
                <Button key={`donner-${un.id}`} dimColor onPress={() => actions.transmettre(un)}>
                  Donner à ce Claude
                </Button>
              </Box>
            )}
          </Box>
        )
      })}
    </Box>
  )
}

/** Le mode, son bouton, et ce qu'il bloque ou attend en ce moment. */
function sectionMode({ Box, Text, Button }: ElementTable, { etat, automate }: Donnees, actions: Actions) {
  const { estAutomatique, aChoisiMode } = etat
  const estEnPause = estAutomatique && automate.lectures >= ECHANGES_MAX

  return (
    <Box flexDirection="column">
      <Box flexDirection="row" gap={1}>
        <Text color={estAutomatique ? 'success' : 'claude'}>{estAutomatique ? 'Mode automatique' : 'Mode manuel'}</Text>
        <Button key="mode" dimColor onPress={() => actions.choisirMode(!estAutomatique)}>
          {estAutomatique ? 'Passer en manuel' : `Passer en automatique${aChoisiMode ? '' : ' (conseillé)'}`}
        </Button>
      </Box>
      {estAutomatique && !automate.estGarde && !estEnPause && (
        <Text size="footnote" dimColor>Claude lit et répond sans clic. Les cas douteux attendent ici.</Text>
      )}
      {automate.estGarde && <Text size="footnote" dimColor>Claude a lu un message sans clic : il peut lire et répondre, pas agir, jusqu’à ton prochain message.</Text>}
      {estEnPause && <Text size="footnote" color="yellow">{`En pause après ${ECHANGES_MAX} lectures automatiques : écris à Claude pour reprendre.`}</Text>}
    </Box>
  )
}

function carteCreation(table: ElementTable, { id, titre, depot, jeton, erreur }: Creation, actions: Actions) {
  const { Box, Text, Button } = table

  return (
    <Box flexDirection="column">
      {titreSection(table, 'TICKET À CRÉER', 'yellow')}
      <Text weight="semibold">{titre}</Text>
      <Text size="caption" dimColor>{`dans ${depot}, dépôt privé`}</Text>
      {erreur !== null && <Text color="error">{`Non créé : ${erreur}`}</Text>}
      {jeton !== null ? (
        <Text dimColor>Création en cours…</Text>
      ) : (
        <Box flexDirection="row" gap={1}>
          <Button key="creer" onPress={() => actions.creer(id)}>
            Créer le ticket
          </Button>
          <Button key="annuler-creation" dimColor onPress={() => actions.annulerCreation(id)}>
            Annuler
          </Button>
        </Box>
      )}
    </Box>
  )
}

export function dessiner(table: ElementTable, donnees: Donnees, actions: Actions) {
  const { Box, Text, Button, Link } = table
  const { etat, brouillons, creation } = donnees
  const { canal, erreur } = etat

  if (canal === null) {
    return (
      <Box flexDirection="column" gap={1} paddingX={1}>
        {creation !== null && carteCreation(table, creation, actions)}
        <Text weight="semibold">Aucun ticket suivi pour ce projet.</Text>
        <Text dimColor>{AIDE}</Text>
      </Box>
    )
  }

  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      <Box flexDirection="column">
        <Text weight="bold">{canal.titre}</Text>
        <Box flexDirection="row" gap={1}>
          <Link href={`https://github.com/${canal.depot}/issues/${canal.numero}`} label={`Ticket #${canal.numero}`} />
          <Button key="relever" dimColor onPress={actions.relever}>
            Relever
          </Button>
        </Box>
        {erreur !== null && <Text color="error">{`Relève impossible : ${erreur}`}</Text>}
        {sectionMode(table, donnees, actions)}
      </Box>
      {creation !== null && carteCreation(table, creation, actions)}
      {brouillons.length > 0 && (
        <Box flexDirection="column" gap={1}>
          {titreSection(table, `À ENVOYER · ${brouillons.length}`, 'yellow')}
          {brouillons.map(un => carteBrouillon(table, un, actions))}
        </Box>
      )}
      {sectionRecus(table, donnees, actions)}
      {sectionEnCours(table, donnees)}
      {sectionDerniers(table, donnees, actions)}
    </Box>
  )
}
