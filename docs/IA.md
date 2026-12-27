# Moteur IA de Lucille

`worker/router.ts` choisit le fournisseur ; `worker/providers.ts` contient un adaptateur par API (REST, sans SDK).

## Installation
1. Appliquer `supabase/migrations/0008_moteur_ia.sql`.
2. Créer le secret du serveur : `openssl rand -hex 32`, puis `wrangler secret put LUCILLE_SECRET`.
3. Enregistrer son empreinte : `insert into private.worker_secret values (encode(sha256(convert_to('<secret>','utf8')),'hex'));`
4. `wrangler deploy`.

## Clés API (Paramètres > Moteur IA, administrateur seulement)
| Fournisseur | Où créer la clé | Coût |
|---|---|---|
| Gemini | aistudio.google.com | offre gratuite ; les données envoyées peuvent servir à Google |
| Groq | console.groq.com | offre gratuite |
| OpenAI | platform.openai.com | payant |
| Anthropic | platform.claude.com | payant |

Un fournisseur payant n'est appelé que si un plafond mensuel supérieur à 0 est fixé. Les prix enregistrés sont indicatifs.

## Règles
- Ordre : priorité, puis coût estimé. Modèle « économique » ou « fort » selon la tâche.
- Bascule sur quota, panne, clé refusée, délai. Jamais sur refus ou requête invalide, ni après un délai chez un fournisseur payant.
- Disjoncteur : quota (durée annoncée), clé refusée (10 min), trois pannes (2 min).

## Limites
- Les quotas restants ne sont connus que par les en-têtes et les refus des fournisseurs.
- Le plafond est vérifié avant l'appel : des appels simultanés peuvent le dépasser légèrement.
- Pas d'envoi d'alerte : elle s'affiche dans l'écran d'administration.
- Pas de regroupement d'appels.

## Tests
`npm test` (réponses simulées, aucun appel facturé).
