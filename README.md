# LUCILLE

Plateforme d'apprentissage adaptatif. Première version : droit et science politique, 18 ans et plus.

## Démarrage

1. Créer un projet Supabase.
2. Exécuter dans l'éditeur SQL `supabase/migrations/0001_init.sql`, puis `0002_quota.sql`.
3. Copier `.env.example` en `.env` et remplir l'URL et la clé publique (anon).
4. `npm install` puis `npm run dev`.

## État

- Fait : thèmes, inscription et connexion, profil, conversations enregistrées, fonction IA (secrets à ajouter), tables avec RLS.
- À faire : documents (RAG), streaming.

La case « 18 ans et plus » est une simple déclaration, contrôlée côté navigateur uniquement.

## Serveur IA

Fonction Supabase `lucille-api` (`supabase/functions/lucille-api`). Ajouter dans les secrets des Edge Functions : `CLOUDFLARE_ACCOUNT_ID` et `CLOUDFLARE_KEY` (jeton avec la permission Workers AI). `GROQ_KEY` seulement après vérification des conditions de Groq.

Quota : `DAILY_LIMIT` questions par utilisateur et par jour. Pour un groupe fermé, désactiver les nouvelles inscriptions une fois les comptes créés.
