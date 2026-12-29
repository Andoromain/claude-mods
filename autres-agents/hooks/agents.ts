import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Fils, NomAgent } from '../types'
import { CONSIGNE, DELAI_MS, INSTALLATION, TITRES } from './config'
import {
  argvAntigravity,
  argvCodex,
  derniereLigne,
  estFilPerdu,
  lireAntigravity,
  lireCodex,
  lireConfigCodex,
  questionTropLongue,
} from './regles'
import type { Demande, ReglagesCodex, Reponse } from './regles'

export type Modeles = Record<NomAgent, string>

export type Avis = { agent: NomAgent; texte: string; estErreur: boolean }

/** L'agent a démarré mais n'a pas fini à temps. */
class DelaiDepasse extends Error {}

type Sortie = { stdout: string; stderr: string; code: number | null }

const fils = atom({ plugin: 'autres-agents', key: 'fils' } as const, { codex: null, antigravity: null } as Fils, {
  shape: 'fils-1',
})

/** Une question à la fois par agent : deux tours simultanés abîmeraient la même conversation. */
const files = new Map<NomAgent, Promise<unknown>>()
const enCours = new Set<NomAgent>()

function afficherStatut($: EngineInterface): void {
  const noms = [...enCours].map(agent => TITRES[agent])
  $.ui.status(noms.length === 0 ? undefined : `${noms.join(' et ')} : réponse en cours…`)
}

async function executer($: EngineInterface, argv: string[], input?: string): Promise<Sortie> {
  const flux = $.process.spawn(input === undefined ? { argv } : { argv, input })
  let expirer = (): void => {}
  const limite = new Promise<'expire'>(resolve => {
    expirer = () => resolve('expire')
  })
  const minuteur = $.clock.after(DELAI_MS, () => expirer())
  let stdout = ''
  let stderr = ''
  try {
    for (;;) {
      const tour = await Promise.race([flux.next(), limite])
      if (tour === 'expire') {
        void flux.return({ code: null, signal: 'SIGTERM' })
        throw new DelaiDepasse(`pas de réponse après ${DELAI_MS / 60_000} minutes, arrêté.`)
      }
      if (tour.done) return { stdout, stderr, code: tour.value.code }
      if (tour.value.stream === 'stdout') stdout += tour.value.text
      else stderr += tour.value.text
    }
  } finally {
    minuteur.cancel()
  }
}

/** Codex tourne sans config.toml (ses serveurs MCP) : on y reprend seulement le modèle et l'effort. */
async function reglagesCodex($: EngineInterface, modele: string): Promise<ReglagesCodex> {
  const { stdout } = await $.process.run(['sh', '-c', 'cat "${CODEX_HOME:-$HOME/.codex}/config.toml" 2>/dev/null'])
  const config = lireConfigCodex(stdout)

  return modele === '' ? config : { ...config, modele }
}

async function appeler(
  $: EngineInterface,
  agent: NomAgent,
  question: string,
  fil: string | null,
  modele: string,
): Promise<Reponse> {
  const texte = fil === null ? `${CONSIGNE}\n\n${question}` : question
  const sortie =
    agent === 'codex'
      ? await executer($, argvCodex(fil, await reglagesCodex($, modele)), texte)
      : await executer($, argvAntigravity(texte, fil, modele))
  const reponse = agent === 'codex' ? lireCodex(sortie.stdout) : lireAntigravity(sortie.stdout)
  if (reponse.erreur !== null || reponse.texte !== null) return reponse

  return { ...reponse, erreur: derniereLigne(sortie.stderr) || `aucune réponse (code ${sortie.code}).` }
}

async function consulter($: EngineInterface, agent: NomAgent, demande: Demande, modele: string): Promise<Avis> {
  const fil = demande.nouveau ? null : (await read($, fils))[agent]
  const premiere = await appeler($, agent, demande.question, fil, modele)
  const estPerdu = fil !== null && premiere.erreur !== null && estFilPerdu(premiere.erreur)
  const reponse = estPerdu ? await appeler($, agent, demande.question, null, modele) : premiere

  if (reponse.erreur !== null) {
    return { agent, texte: reponse.erreur, estErreur: true }
  }
  await update($, fils, (avant): Fils => ({ ...avant, [agent]: reponse.fil }))
  const note = estPerdu ? '(Ancienne conversation introuvable : nouvelle conversation.)\n\n' : ''

  return { agent, texte: `${note}${reponse.texte ?? ''}`, estErreur: false }
}

export async function demander(
  $: EngineInterface,
  agent: NomAgent,
  demande: Demande,
  modeles: Modeles,
): Promise<Avis> {
  if (demande.question === '') return { agent, texte: 'La question est vide.', estErreur: true }
  if (questionTropLongue(demande.question)) {
    return { agent, texte: 'La question est trop longue (100 Ko au plus).', estErreur: true }
  }

  const tour = (files.get(agent) ?? Promise.resolve()).then(async (): Promise<Avis> => {
    enCours.add(agent)
    afficherStatut($)
    try {
      return await consulter($, agent, demande, modeles[agent])
    } catch (erreur) {
      const cause = erreur instanceof Error ? erreur.message : String(erreur)
      const aide = erreur instanceof DelaiDepasse ? '' : `\n${INSTALLATION[agent]}`

      return { agent, texte: `${cause}${aide}`, estErreur: true }
    } finally {
      enCours.delete(agent)
      afficherStatut($)
    }
  })
  files.set(agent, tour)

  return tour
}
