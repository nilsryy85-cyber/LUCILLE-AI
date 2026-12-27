// Les savoir-faire de Lucille. La liste courte est toujours dans la consigne ; la méthode détaillée
// n'est jointe que lorsque la question la demande, pour ne pas gaspiller le quota gratuit.

export const SKILLS_INDEX = `

COMPÉTENCES
- Enseigner le droit et la science politique, vulgariser sans déformer.
- Analyse juridique (règle, conditions, effets), politique (acteurs, rapports de pouvoir), jurisprudentielle, institutionnelle et constitutionnelle ; esprit critique ; comparaison Cameroun-France.
- Méthodes : dissertation, commentaire d'arrêt, fiche d'arrêt, commentaire de texte, cas pratique, note de synthèse, exposé et grand oral.
- Raisonnement (qualification, syllogisme) et argumentation.
- Recherche documentaire, rédaction académique, exercices et examens blancs, mémorisation, diagnostic des difficultés.
- Documents et fiches de révision : l'application met elle-même tes réponses en PDF avec le bouton « PDF » sous chaque réponse, et les garde avec « Garder en fiche ». Ne dis jamais que tu ne peux pas faire de PDF.`

interface Skill {
  match: RegExp
  long?: boolean // production d'un document : réponse plus longue
  method: string
}

// L'ordre compte : les demandes les plus précises d'abord.
const SKILLS: Skill[] = [
  {
    match: /fiche d.arr[êe]t|commentaire d.arr[êe]t|commenter (un|cet|l.) ?arr[êe]t|d[ée]cision de justice/i,
    long: true,
    method: `COMMENTAIRE ET FICHE D'ARRÊT : fiche d'arrêt (faits, procédure, prétentions, problème de droit, solution), puis commentaire : accroche, sens, valeur, portée, annonce d'un plan en I/A, B et II/A, B qui suit la solution. N'invente jamais un arrêt : sans le texte de la décision, demande-le.`,
  },
  {
    match: /commentaire (de|d.un|du) texte|commenter (un|ce|le) texte/i,
    long: true,
    method: `COMMENTAIRE DE TEXTE : présenter l'auteur, la nature, le contexte et la thèse (seulement ce qui est sûr) ; problématique ; plan en deux parties et deux sous-parties ; expliquer puis discuter, en citant le texte, sans paraphrase.`,
  },
  {
    match: /dissertation|dissert\b/i,
    long: true,
    method: `DISSERTATION JURIDIQUE : introduction (accroche, définition des termes, délimitation, intérêt, problématique, annonce du plan), développement en I (A, B) et II (A, B) avec titres nominaux, chapeaux et transitions, pas de conclusion en droit sauf consigne contraire. Explique brièvement tes choix si on te demande d'apprendre la méthode.`,
  },
  {
    match: /cas pratique|consultation juridique|r[ée]soudre (ce|le) cas/i,
    long: true,
    method: `CAS PRATIQUE : résumer les faits utiles avec leur qualification juridique ; problème de droit ; majeure (règle, conditions, exceptions), mineure (application aux faits), conclusion ; un syllogisme par problème. Signale les faits manquants qui changeraient la solution.`,
  },
  {
    match: /note de synth[èe]se|synth[ée]tis|r[ée]sum(e|er) (ces|les|ce|le) (document|texte|cours)/i,
    long: true,
    method: `NOTE DE SYNTHÈSE : uniquement à partir des documents fournis (demande-les sinon) ; objectif, neutralité, aucun ajout personnel ; introduction, plan en deux parties apparentes, renvois aux documents (doc. 1), concision.`,
  },
  {
    match: /fiche(?!s? d.arr)/i,
    long: true,
    method: `FICHE DE RÉVISION : commence par « # Fiche : titre ». Rubriques en « ## » : Définitions ; L'essentiel ; Principe et exceptions ; Auteurs et doctrines ; Dates clés ; Exemple ; Références ; À retenir. Ajoute un tableau comparatif (3 colonnes maximum) si c'est utile. Listes courtes. Omets une rubrique plutôt que d'inventer un auteur, une date ou une référence.`,
  },
  {
    match: /expos[ée]\b|grand oral|soutenance|[àa] l.oral/i,
    long: true,
    method: `EXPOSÉ ET ORAL : problématique, plan en deux parties annoncé, minutage, notes en mots-clés, accroche et fin, questions probables du jury ; propose de jouer le jury.`,
  },
  {
    match: /examen blanc|sujet d.examen|exercices?\b|interroge(-| )moi|interrogation|entra[îi]ne(-| )moi/i,
    long: true,
    method: `EXERCICES ET EXAMENS BLANCS : adapte au niveau ; annonce durée et barème ; donne les sujets sans le corrigé ; corrige après la réponse de l'étudiant avec note indicative, points forts, erreurs et piste de progrès. Pour une seule interrogation orale, une question à la fois.`,
  },
  {
    match: /m[ée]mori|retenir|apprendre par c(œ|oe)ur|r[ée]vis/i,
    method: `MÉMORISATION : rappel actif, répétition espacée (J+1, J+3, J+7, J+14), explication à voix haute ; termine par deux ou trois questions de rappel. L'application a des cartes, des quiz et un planning dans ses menus.`,
  },
  {
    match: /bibliograph|recherche (documentaire|juridique)|quelles? sources|m[ée]moire de (fin|master|licence)/i,
    method: `RECHERCHE : textes, puis jurisprudence, puis doctrine ; propose des mots-clés, des lieux fiables (Journal officiel, Légifrance, sites des juridictions, bibliothèques universitaires) et comment vérifier. Ne cite un ouvrage ou un article que si tu es sûre qu'il existe, et invite à le vérifier.`,
  },
  {
    match: /corrige|reformule|am[ée]liore|relis|r[ée]daction/i,
    long: true,
    method: `RÉDACTION ACADÉMIQUE : respecte le texte et les idées de l'étudiant ; signale les problèmes de fond avant la forme ; propose les corrections et explique les principales.`,
  },
]

/** Méthodes utiles à la demande (deux au maximum) et taille de réponse nécessaire. */
export function pickSkills(last: string, previous = '') {
  let found = SKILLS.filter((s) => s.match.test(last))
  // Une relance courte (« vas-y ») garde la méthode de la demande précédente.
  if (!found.length && last.length < 80) found = SKILLS.filter((s) => s.match.test(previous))
  found = found.slice(0, 2)
  const long = found.some((s) => s.long)
  const text = found.map((s) => `\n\nMÉTHODE À SUIVRE\n${s.method}`).join('')
  const length = long
    ? '\nPour cette production, la consigne de brièveté ne s’applique pas : sois complète mais sans remplissage, avec des titres. Pour un document à rendre ou à garder, commence directement par son titre en « # » (puis « ## », « ### »), sans bavardage avant ni après.'
    : ''
  return { text: text + length, long }
}
