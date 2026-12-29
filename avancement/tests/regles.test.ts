import { describe, expect, test } from 'claude-code/testing'

import type { Plan } from '../types'
import { appliquer, cleDe, cocher, compter, enTexte, lireDemande, phrase, planVide } from '../hooks/regles'

const ecrire = (plan: Plan, entree: Record<string, unknown>): Plan => {
  const lue = lireDemande(entree)
  if ('erreur' in lue) throw new Error(lue.erreur)
  const apres = appliquer(plan, lue.demande, 1000)
  if ('erreur' in apres) throw new Error(apres.erreur)

  return apres.plan
}

const refus = (plan: Plan, entree: Record<string, unknown>): string => {
  const lue = lireDemande(entree)
  if ('erreur' in lue) return lue.erreur
  const apres = appliquer(plan, lue.demande, 1000)

  return 'erreur' in apres ? apres.erreur : ''
}

const BASE = ecrire(planVide('/p', 'Contacts'), {
  points: [
    { id: 'a', titre: 'Export', etat: 'fait' },
    { id: 'b', titre: 'Filtre', etat: 'en_cours', explication: 'Pour trier' },
    { id: 'c', titre: 'Migrations', etat: 'a_toi', commande: 'php artisan migrate' },
    { id: 'd', titre: 'Banques', etat: 'de_cote' },
  ],
})

describe('mise à jour du plan', () => {
  test('seuls les champs donnés changent, les autres points restent', () => {
    const apres = ecrire(BASE, { points: [{ id: 'b', etat: 'fait' }] })
    expect(apres.points.length).toBe(4)
    expect(apres.points[1]?.etat).toBe('fait')
    expect(apres.points[1]?.explication).toBe('Pour trier')
    expect(BASE.points[1]?.etat).toBe('en_cours')
  })

  test('un champ vide efface, un point retiré disparaît', () => {
    const apres = ecrire(BASE, { points: [{ id: 'b', explication: '' }], retirer: ['d'] })
    expect(apres.points.map(point => point.id).join()).toBe('a,b,c')
    expect(apres.points[1]?.explication).toBe(null)
  })

  test('une demande fausse est refusée en entier', () => {
    expect(refus(BASE, { points: [{ id: 'z' }] })).toContain('pas de titre')
    expect(refus(BASE, { points: [{ id: 'b', etat: 'fini' }] })).toContain('état inconnu')
    expect(refus(BASE, { points: [{ id: 'b', commande: 'x'.repeat(601) }] })).toContain('trop longue')
    expect(refus(BASE, { points: 'b' })).toContain('liste')
  })

  test('seule une adresse https devient un lien', () => {
    expect(ecrire(BASE, { lien: 'javascript:alert(1)' }).lien).toBe(null)
    expect(ecrire(BASE, { lien: 'https://exemple.fr/1' }).lien).toBe('https://exemple.fr/1')
  })
})

describe('chiffres et phrases', () => {
  test('ce qui est mis de côté ne compte pas', () => {
    const { faits, total, pourcent } = compter(BASE)
    expect(`${faits}/${total} ${pourcent}`).toBe('1/3 33')
  })

  test('100 % seulement quand tout est fait', () => {
    const points = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, titre: 'x', etat: i === 0 ? 'a_faire' : 'fait' }))
    expect(compter(ecrire(planVide('/p', 'x'), { points })).pourcent).toBe(99)
  })

  test('la ligne montre l’étape en cours, sinon la suivante', () => {
    expect(phrase(BASE)).toBe('En cours : Filtre')
    expect(phrase(ecrire(BASE, { points: [{ id: 'b', etat: 'a_faire' }] }))).toBe('Ensuite : Filtre')
  })

  test('le texte du chat laisse de côté le détail du terminé', () => {
    expect(enTexte(BASE, false)).not.toContain('Export')
    expect(enTexte(BASE, true)).toContain('{a}')
  })
})

test('cocher puis annuler rend l’état d’avant', () => {
  const coche = cocher(BASE, 'c', 2000)
  expect(coche.points[2]?.etat).toBe('fait')
  expect(cocher(coche, 'c', 3000).points[2]?.etat).toBe('a_toi')
})

test('le même titre écrit autrement garde le même plan', () => {
  expect(cleDe('/p', 'Fiche Technique  Été')).toBe(cleDe('/p', 'fiche technique ete'))
})
