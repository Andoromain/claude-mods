import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Brouillon, Canal, Creation, Decision, Etat, Message, Traites } from '../types'
import { annoncerLecture, lireAutomate, oublierLecture, rendreEnvoi, reserverEnvoi } from './garde'
import { ECHANGES_MAX, LIMITES, PANNEAU, RELEVE_MS, TITRE } from './config'
import { creerTicket, lireDepot, lireTicketGithub, messageErreur, publier, releverMessages } from './github'
import { aLaMain, changerTraites, lireCanal, lireChoixMode, lireMode, lirePublies, lireTraites, memeCanal, noterPublie, poserModeParDefaut, prendreLaMain, reserverNotifications, retenirCanal, retenirMode } from './memoire'
import { notifier } from './notification'
import { raisonsDeRetenir, repere } from './prudence'
import { aLireSeul, aTraiter, decisionDe, derniereMaj, enlever, estAbandonne, estPourSession, fusionner, lireDemande, lireTicket, poser, pourTransmettre } from './regles'
import { empreinteDe, ligne, nomSur, rediger } from './texte'

export type Reglages = { nom: string; depot: string }

const VIDE: Etat = { estAutomatique: false, aChoisiMode: false, canal: null, nom: '', messages: [], traites: {}, publies: {}, erreur: null }
const AUCUN: Brouillon[] = []
const SANS_CREATION: Creation | null = null
const AUCUN_DEPLIE: number[] = []

// Changer l'étiquette quand la forme change : elle écarte ce qu'une version d'avant a gardé.
const etat = atom({ plugin: 'binome', key: 'etat' } as const, VIDE, { shape: 'etat-4' })
const brouillons = atom({ plugin: 'binome', key: 'brouillons' } as const, AUCUN, { shape: 'brouillons-3' })
const creation = atom({ plugin: 'binome', key: 'creation' } as const, SANS_CREATION, { shape: 'creation-1' })
const estFerme = atom({ plugin: 'binome', key: 'estFerme' } as const, false)
const deplies = atom({ plugin: 'binome', key: 'deplies' } as const, AUCUN_DEPLIE)

let minuteur: { cancel: () => void } | null = null
let releveEnCours: Promise<Etat> | null = null
/** Une lecture sans clic à la fois. */
let lectureEnCours = false
/** Les messages que cette session est en train de transmettre, par jeton. */
const transmissions = new Map<string, Message>()

export async function lireEtat($: EngineInterface): Promise<Etat> {
  return read($, etat)
}

export async function lireBrouillons($: EngineInterface): Promise<Brouillon[]> {
  return read($, brouillons)
}

export async function lireCreation($: EngineInterface): Promise<Creation | null> {
  return read($, creation)
}

export async function lireDeplies($: EngineInterface): Promise<number[]> {
  return read($, deplies)
}

/** Montre un long message en entier dans le panneau, ou le réduit. */
export async function deplier($: EngineInterface, id: number): Promise<void> {
  await update($, deplies, liste => (liste.includes(id) ? liste.filter(un => un !== id) : [...liste, id]))
}

/** La personne a fermé le panneau : un nouveau message ne le rouvre plus. */
export async function noterFermeture($: EngineInterface): Promise<void> {
  await update($, estFerme, () => true)
}

export async function ouvrir($: EngineInterface): Promise<boolean> {
  await update($, estFerme, () => false)

  return (await $.ui.open({ id: PANNEAU, title: TITRE })).isPlaced
}

function afficherStatut($: EngineInterface, actuel: Etat): void {
  const attente = aTraiter(actuel).length
  $.ui.status(attente === 0 ? undefined : `Binôme : ${attente} à lire`)
}

const cleDe = ({ id, empreinte }: Message): string => `${id}:${empreinte}`

async function notifierNouveaux($: EngineInterface, canal: Canal, nouveaux: readonly Message[]): Promise<void> {
  const nombre = await reserverNotifications($, canal, nouveaux.map(cleDe))
  if (nombre > 0) await notifier($, nombre > 1 ? `${nombre} nouveaux messages` : `Nouveau message de ${nouveaux.at(-1)?.de}`)
}

async function annoncerNouveaux($: EngineInterface, canal: Canal, avant: Etat, apres: Etat): Promise<void> {
  const connus = new Set(avant.messages.map(cleDe))
  const nouveaux = aTraiter(apres).filter(message => !connus.has(cleDe(message)))
  afficherStatut($, apres)
  if (nouveaux.length === 0) return
  $.ui.toast(`Binôme : ${nouveaux.length > 1 ? `${nouveaux.length} nouveaux messages` : `nouveau message de ${nouveaux[0]?.de}`}`)
  enFond($, 'notification', notifierNouveaux($, canal, nouveaux))
  if (!(await update($, estFerme, un => un))) await $.ui.open({ id: PANNEAU, title: TITRE })
}

const nomTicket = ({ depot, numero }: Canal): string => `${depot}#${numero}`

function arreter(): void {
  minuteur?.cancel()
  minuteur = null
}

/**
 * Un brouillon dont la clé, tirée au hasard, est sur GitHub est arrivé : il ne repart pas, même si le
 * commentaire a été modifié depuis. Il n'est reconnu comme « d'ici » que si son contenu est intact.
 */
async function retirerArrives($: EngineInterface, canal: Canal, recus: readonly Message[]): Promise<void> {
  for (const brouillon of await update($, brouillons, liste => liste)) {
    const message = recus.find(({ cle }) => cle === brouillon.cle)
    if (message === undefined || !memeCanal(brouillon.cible, canal)) continue
    if (message.empreinte === (await empreinteDe(brouillon))) await noterPublie($, canal, message.id, message.empreinte)
    await update($, brouillons, liste => liste.filter(({ cle }) => cle !== brouillon.cle))
  }
}

/** Dit aux autres sessions que les transmissions de celle-ci attendent toujours. */
async function entretenir($: EngineInterface, canal: Canal): Promise<void> {
  const vuA = await $.clock.now()
  for (const [jeton, message] of transmissions) {
    await changerTraites($, canal, avant =>
      decisionDe(message, avant)?.jeton === jeton ? poser(avant, [message], { suite: 'en_transmission', jeton, vuA }) : null,
    )
  }
}

/**
 * Dans une même action, « read » rend toujours la valeur du début : après une attente, l'état à jour
 * est celui que rend « update ».
 */
async function releverUneFois($: EngineInterface): Promise<Etat> {
  const avant = await update($, etat, un => un)
  const { canal } = avant
  if (canal === null) return avant
  // Une autre session a quitté ce ticket ou en suit un autre : celle-ci s'arrête aussi.
  if (!memeCanal(await lireCanal($), canal)) {
    arreter()
    $.ui.status(undefined)

    return update($, etat, () => VIDE)
  }
  // Le canal a pu changer pendant la relève : ne pas mélanger deux tickets.
  const changerSiMeme = (valeurs: (un: Etat) => Partial<Etat>) =>
    (un: Etat): Etat => (memeCanal(un.canal, canal) ? { ...un, ...valeurs(un) } : un)
  try {
    // Avant GitHub : une panne de réseau ne fait pas croire que cette session a disparu.
    await entretenir($, canal)
    const recus = await releverMessages($, canal, derniereMaj(avant.messages))
    await retirerArrives($, canal, recus)
    const [traites, publies, choix] = [await lireTraites($, canal), await lirePublies($, canal), await lireChoixMode($)]
    const mode = { estAutomatique: choix === true, aChoisiMode: choix !== null }
    const apres = await update($, etat, changerSiMeme(un => ({ ...mode, messages: fusionner(un.messages, recus), traites, publies, erreur: null })))
    await annoncerNouveaux($, canal, avant, apres)
    enFond($, 'lecture', lireSeul($, apres))

    return apres
  } catch (erreur) {
    const traites = await lireTraites($, canal)

    return update($, etat, changerSiMeme(() => ({ traites, erreur: messageErreur(erreur) })))
  }
}

/** Une relève à la fois. En mode manuel, elle n'écrit que dans le panneau, jamais dans la conversation. */
export function relever($: EngineInterface): Promise<Etat> {
  releveEnCours ??= releverUneFois($).finally(() => {
    releveEnCours = null
  })

  return releveEnCours
}

/** Une relève commencée maintenant : celle déjà lancée a pu lire GitHub trop tôt. */
async function releverApres($: EngineInterface): Promise<Etat> {
  await releveEnCours?.catch(() => undefined)

  return relever($)
}

function enFond($: EngineInterface, quoi: string, travail: Promise<unknown>): void {
  void travail.catch(erreur => $.ui.log(`Binôme, ${quoi} : ${messageErreur(erreur)}`))
}

function demarrer($: EngineInterface): void {
  arreter()
  // Une relève de fond qui échoue ici est tentée de nouveau à la minute suivante.
  minuteur = $.clock.every(RELEVE_MS, () => enFond($, 'relève', relever($)))
  enFond($, 'relève', relever($))
}

async function lireNom($: EngineInterface, choisi: string): Promise<string> {
  const { stdout } = choisi === '' ? await $.process.run(['git', 'config', 'user.name'], { cwd: await $.session.root() }) : { stdout: choisi }

  return nomSur(stdout) ?? 'collègue'
}

async function suivre($: EngineInterface, canal: Canal, reglages: Reglages): Promise<void> {
  const nom = await lireNom($, reglages.nom)
  const [traites, publies, choix] = [await lireTraites($, canal), await lirePublies($, canal), await lireChoixMode($)]
  await update($, etat, avant => ({ canal, nom, estAutomatique: choix === true, aChoisiMode: choix !== null, traites, publies, erreur: null, messages: memeCanal(avant.canal, canal) ? avant.messages : [] }))
  demarrer($)
}

/** Au démarrage seulement : un envoi ou une création coupés par un rechargement ne sont plus en cours. */
export async function recuperer($: EngineInterface): Promise<void> {
  await update($, brouillons, liste => liste.map(un => (un.statut === 'envoi' ? { ...un, statut: 'a_verifier' as const, jeton: null } : un)))
  await update($, creation, un =>
    un === null || un.jeton === null ? un : { ...un, jeton: null, erreur: "création interrompue. Vérifie sur GitHub qu'il n'existe pas déjà." },
  )
}

/** Suit le ticket de ce projet ; sans ticket, rien n'est lancé. */
export async function charger($: EngineInterface, reglages: Reglages): Promise<void> {
  const canal = await lireCanal($)
  if (canal !== null) return suivre($, canal, reglages)
  arreter()
  await update($, etat, () => VIDE)
}

const direMode = (estAutomatique: boolean): string =>
  estAutomatique
    ? 'Mode automatique : Claude lit les messages et répond sans clic. Les cas douteux attendent dans le panneau. Pour un clic à chaque message : /binome manuel'
    : 'Mode manuel : un clic pour chaque message.'

async function retenir($: EngineInterface, canal: Canal, reglages: Reglages): Promise<string> {
  await retenirCanal($, canal)
  // Suivre un ticket est un geste de la personne : sans choix de sa part, c'est l'automatique, et on le lui dit.
  if (await poserModeParDefaut($)) await prendreLaMain($)
  await suivre($, canal, reglages)
  await ouvrir($)

  // Sans le titre : Claude lit la réponse d'une commande, et le collègue peut écrire le titre.
  return `Ce projet suit le ticket https://github.com/${canal.depot}/issues/${canal.numero}\n${direMode(await lireMode($))}`
}

export async function commandeSuivre($: EngineInterface, args: string, reglages: Reglages): Promise<string> {
  const ticket = lireTicket(args)
  if (ticket === null) return 'Donne le numéro ou l’adresse du ticket : /binome suivre 12'
  const depot = await lireDepot($, ticket.depot ?? (reglages.depot || null))

  return retenir($, await lireTicketGithub($, depot, ticket.numero), reglages)
}

/** Vrai si le moteur reconnaît une clé ou un mot de passe dans ce texte. */
async function contientSecret($: EngineInterface, texte: string): Promise<boolean> {
  return (await $.session.redact(texte)) !== texte
}

/** La commande ne crée rien : le ticket attend le clic « Créer le ticket ». */
export async function commandeCreer($: EngineInterface, args: string, reglages: Reglages): Promise<string> {
  const [, choisi = '', suite = args] = /^([\w.-]+\/[\w.-]+)\s+(.*)$/s.exec(args) ?? []
  const titre = ligne(suite, LIMITES.titre)
  if (titre === null) return 'Donne le titre du chantier : /binome creer Gestion des contacts'
  if (await contientSecret($, titre)) return 'Le titre semble contenir une clé ou un mot de passe. Enlève-le.'
  const depot = await lireDepot($, choisi || reglages.depot || null)
  const id = crypto.randomUUID()
  const prevue = await update($, creation, un => (un?.jeton == null ? { id, titre: `Binôme : ${titre}`, depot, jeton: null, erreur: null } : un))
  if (prevue?.id !== id) return 'Un ticket est déjà en cours de création.'
  const estPlace = await ouvrir($)

  return estPlace ? `Clique « Créer le ticket » dans le panneau pour le créer dans ${depot}.` : 'Le panneau n’est pas affiché : tape /binome, puis clique « Créer le ticket ».'
}

/** Le bouton « Créer le ticket », pour la proposition affichée et aucune autre. */
export async function creer($: EngineInterface, id: string, reglages: Reglages): Promise<void> {
  const jeton = crypto.randomUUID()
  const voulu = await update($, creation, un => (un?.id === id && un.jeton === null ? { ...un, jeton, erreur: null } : un))
  if (voulu?.jeton !== jeton) return
  try {
    const canal = await creerTicket($, voulu.depot, voulu.titre)
    await update($, creation, un => (un?.jeton === jeton ? null : un))
    await retenir($, canal, reglages)
  } catch (erreur) {
    await update($, creation, un => (un?.jeton === jeton ? { ...un, jeton: null, erreur: `${messageErreur(erreur)} Vérifie sur GitHub qu'il n'existe pas déjà avant de réessayer.` } : un))
  }
}

export async function annulerCreation($: EngineInterface, id: string): Promise<void> {
  await update($, creation, un => (un?.id === id && un.jeton === null ? null : un))
}

export async function commandeQuitter($: EngineInterface): Promise<string> {
  arreter()
  await retenirCanal($, null)
  await update($, etat, () => VIDE)
  $.ui.status(undefined)

  return 'Ce projet ne suit plus de ticket. Le ticket GitHub et ses messages restent en place.'
}

/** Le choix de la personne pour ce projet. En automatique, la session où elle le fait prend la main. */
export async function choisirMode($: EngineInterface, estAutomatique: boolean): Promise<string> {
  if ((await read($, etat)).canal === null) return 'Aucun ticket suivi pour ce projet : commence par /binome creer ou /binome suivre.'
  await retenirMode($, estAutomatique)
  if (estAutomatique) await prendreLaMain($)
  await update($, etat, un => ({ ...un, estAutomatique, aChoisiMode: true }))
  enFond($, 'relève', relever($))

  return direMode(estAutomatique)
}

/** L'outil de Claude. En mode manuel, ou au moindre doute, un brouillon que seul un clic envoie. */
export async function preparer($: EngineInterface, entree: unknown): Promise<{ texte: string } | { erreur: string }> {
  const { canal, nom } = await read($, etat)
  if (canal === null) {
    return { erreur: "aucun ticket suivi pour ce projet. L'utilisateur doit taper /binome creer <titre> ou /binome suivre <numéro>." }
  }
  const lue = lireDemande(entree)
  if ('erreur' in lue) return lue
  const { remplace, aVerifier, ...contenu } = lue.demande
  // Relu ici : « Passer en manuel » dans une autre session vaut tout de suite.
  const estAutomatique = await lireMode($)
  const doutes = estAutomatique ? raisonsDeRetenir({ ...contenu, nom }, { aVerifier, automate: await lireAutomate($), ticket: nomTicket(canal) }) : []
  const nouveau: Brouillon = { ...contenu, raisons: doutes, nom, cible: canal, cle: crypto.randomUUID(), statut: 'pret', jeton: null, erreur: null }
  if (await contientSecret($, [nom, contenu.texte, contenu.branche ?? '', ...contenu.fichiers].join('\n'))) {
    return { erreur: 'le message semble contenir une clé ou un mot de passe. Enlève-le.' }
  }
  const estSeul = estAutomatique && doutes.length === 0 && (await reserverEnvoi($))
  const raisons = estAutomatique && doutes.length === 0 && !estSeul ? [`déjà ${ECHANGES_MAX} envois automatiques depuis ton dernier message`] : doutes
  // Tout est vérifié dans la même écriture : deux appels simultanés ne se marchent pas dessus.
  const apres = await update($, brouillons, liste => {
    const estPermis = remplace === null ? liste.length < LIMITES.brouillons : liste.some(({ cle, statut }) => cle === remplace && statut === 'pret')

    return estPermis ? [...liste.filter(({ cle }) => cle !== remplace), { ...nouveau, raisons }] : liste
  })
  if (!apres.some(({ cle }) => cle === nouveau.cle)) {
    if (estSeul) await rendreEnvoi($)

    return { erreur: remplace === null ? 'trop de brouillons attendent déjà.' : `le brouillon ${remplace} n'existe plus ou son envoi a commencé.` }
  }
  if (estSeul && !(await lireMode($))) {
    await rendreEnvoi($)
    await ouvrir($)

    return { texte: `Brouillon ${nouveau.cle} prêt, PAS envoyé : l'utilisateur vient de passer en manuel. Il l'envoie dans le panneau.` }
  }
  if (estSeul) {
    const estParti = await envoyer($, nouveau.cle, true)

    return { texte: estParti ? `Message ${nouveau.cle} envoyé au collègue, sans clic.` : `Message ${nouveau.cle} PAS confirmé : il attend dans le panneau. Dis-le à l'utilisateur.` }
  }
  const retenu = raisons.length === 0 ? '' : ` Retenu : ${raisons.join(' ; ')}.`
  const suite = (await ouvrir($))
    ? "L'utilisateur l'envoie ou le supprime dans le panneau « Binôme »."
    : "Le panneau n'est pas affiché : dis à l'utilisateur de taper /binome."

  return { texte: `Brouillon ${nouveau.cle} prêt, PAS envoyé.${retenu} ${suite}` }
}

async function changer($: EngineInterface, cle: string, jeton: string, valeurs: Partial<Brouillon>): Promise<void> {
  await update($, brouillons, liste => liste.map(un => (un.cle === cle && un.jeton === jeton ? { ...un, ...valeurs } : un)))
}

async function prevenirClaude($: EngineInterface, text: string): Promise<void> {
  await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: `[Panneau Binôme] ${text}` }] } })
}

/** Le seul chemin qui écrit un message sur GitHub : le bouton « Envoyer », ou le mode automatique. Rend vrai si le message est arrivé. */
export async function envoyer($: EngineInterface, cle: string, estSeul = false): Promise<boolean> {
  const jeton = crypto.randomUUID()
  let doitVerifier = false
  const reserves = await update($, brouillons, liste =>
    liste.map(un => {
      if (un.cle !== cle || un.statut === 'envoi') return un
      doitVerifier = un.statut === 'a_verifier'

      return { ...un, statut: 'envoi' as const, jeton, erreur: null }
    }),
  )
  const brouillon = reserves.find(un => un.cle === cle && un.jeton === jeton)
  if (brouillon === undefined) return false
  const { cible } = brouillon
  const estArrive = async (): Promise<boolean> => {
    const { erreur } = await releverApres($)
    if (erreur !== null) throw new Error(`impossible de vérifier s'il est déjà arrivé (${erreur})`)

    return !(await update($, brouillons, liste => liste)).some(un => un.cle === cle)
  }
  try {
    if (!memeCanal(await lireCanal($), cible)) throw new Error(`écrit pour ${cible.depot}#${cible.numero}, qui n'est plus le ticket suivi.`)
    if (!doitVerifier || !(await estArrive())) {
      const id = await publier($, cible, rediger(brouillon), estSeul)
      const publies = await noterPublie($, cible, id, await empreinteDe(brouillon))
      await update($, etat, un => (memeCanal(un.canal, cible) ? { ...un, publies } : un))
      await update($, brouillons, liste => liste.filter(un => un.cle !== cle))
      await releverApres($)
    }
  } catch (erreur) {
    // La réponse a pu se perdre après l'arrivée du message : on regarde avant de dire « non envoyé ».
    if (doitVerifier || !(await estArrive().catch(() => false))) {
      await changer($, cle, jeton, { statut: 'a_verifier', jeton: null, erreur: messageErreur(erreur) })

      return false
    }
  }
  if (!estSeul) await prevenirClaude($, `L'utilisateur a envoyé le brouillon ${cle} au collègue.`)

  return true
}

export async function supprimer($: EngineInterface, cle: string): Promise<void> {
  const reste = await update($, brouillons, liste => liste.filter(un => un.cle !== cle || un.statut === 'envoi'))
  if (!reste.some(un => un.cle === cle)) await prevenirClaude($, `L'utilisateur a supprimé le brouillon ${cle} du panneau.`)
}

/** Prend une décision et met le panneau à jour ; rend faux si une autre session l'a déjà prise. */
async function decider($: EngineInterface, canal: Canal, changement: (avant: Traites) => Traites | null): Promise<boolean> {
  const { traites, estFait } = await changerTraites($, canal, changement)
  afficherStatut($, await update($, etat, un => (memeCanal(un.canal, canal) ? { ...un, traites } : un)))

  return estFait
}

/** Le mode automatique : le plus ancien message en attente, dans la seule session où la personne écrit. */
async function lireSeul($: EngineInterface, { canal, estAutomatique, ...actuel }: Etat): Promise<void> {
  if (canal === null || !estAutomatique || lectureEnCours || !(await lireMode($))) return
  const [message] = aLireSeul(actuel, await $.clock.now())
  if (message === undefined || !(await aLaMain($))) return
  lectureEnCours = true
  try {
    await donner($, canal, message, true)
  } finally {
    lectureEnCours = false
  }
}

/** Le bouton « Transmettre à Claude ». */
export async function transmettre($: EngineInterface, message: Message): Promise<void> {
  const { canal } = await read($, etat)
  if (canal !== null) await donner($, canal, message, false)
}

/** Le seul chemin d'un texte reçu vers Claude. Sans clic, la garde se pose sur le tour qui le lit. */
async function donner($: EngineInterface, canal: Canal, message: Message, estSeul: boolean): Promise<void> {
  const jeton = crypto.randomUUID()
  // Réservé d'abord : deux sessions ou deux clics ne le transmettent pas deux fois.
  const vuA = await $.clock.now()
  const session = await $.session.id()
  let avantRelecture: Decision | null = null
  const estReserve = await decider($, canal, avant => {
    const decision = decisionDe(message, avant)
    const estRelecture = !estSeul && decision?.suite === 'transmis' && !estPourSession(message, { traites: avant, publies: {} }, session)
    avantRelecture = estRelecture ? decision : null

    return decision === null || estRelecture || (estSeul && estAbandonne(decision, vuA))
      ? poser(avant, [message], { suite: 'en_transmission', jeton, vuA })
      : null
  })
  if (!estReserve) return
  // Le mode est relu au dernier moment : la personne a pu repasser en manuel.
  if (estSeul && !((await annoncerLecture($, jeton, nomTicket(canal))) && (await lireMode($)))) {
    await oublierLecture($, jeton)
    await decider($, canal, avant => (decisionDe(message, avant)?.jeton === jeton ? enlever(avant, message) : null))

    return
  }
  transmissions.set(jeton, message)
  // Sans « consent » ni « asUser » : le clic autorise la lecture, il ne donne pas au collègue la voix de l'utilisateur.
  const refus = await $.prompt.submit({ text: pourTransmettre(message, estSeul ? repere(jeton) : null) }).then(({ drop }) => drop, messageErreur)
  transmissions.delete(jeton)
  // Un clic sur un message neuf vaut pour toutes les sessions ; « Donner à ce Claude » n'ajoute que celle-ci.
  const precedente = avantRelecture as Decision | null
  const lecteurs = estSeul ? [session] : precedente === null ? null : [...(precedente.lecteurs ?? []), session]
  if (estSeul && refus !== undefined) await oublierLecture($, jeton)
  await decider($, canal, avant => {
    if (decisionDe(message, avant)?.jeton !== jeton) return null

    if (refus === undefined) return poser(avant, [message], { suite: 'transmis', jeton: null, vuA, lecteurs, repere: estSeul ? jeton : (precedente?.repere ?? null) })

    return precedente === null ? enlever(avant, message) : poser(avant, [message], precedente)
  })
  if (refus !== undefined) $.ui.toast(`Binôme : message non transmis (${refus})`)
}

/** Une transmission dont la session a disparu redevient à lire ; jamais celle d'une session encore là. */
export async function reprendre($: EngineInterface, message: Message): Promise<void> {
  const { canal } = await read($, etat)
  if (canal === null) return
  const maintenant = await $.clock.now()
  await decider($, canal, avant => (estAbandonne(decisionDe(message, avant), maintenant) ? enlever(avant, message) : null))
}

export async function ignorer($: EngineInterface, messages: readonly Message[]): Promise<void> {
  const { canal } = await read($, etat)
  if (canal === null) return
  const vuA = await $.clock.now()
  await decider($, canal, avant => {
    const libres = messages.filter(message => decisionDe(message, avant) === null)

    return libres.length === 0 ? null : poser(avant, libres, { suite: 'ignore', jeton: null, vuA })
  })
}
