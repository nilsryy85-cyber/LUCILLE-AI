# LUCILLE

Plateforme d'apprentissage adaptatif. Première version : droit et science politique, 18 ans et plus.

## Démarrage

1. Créer un projet Supabase.
2. Exécuter dans l'éditeur SQL `supabase/migrations/0001_init.sql`, puis `0002_quota.sql`.
3. Copier `.env.example` en `.env` et remplir l'URL et la clé publique (anon).
4. `npm install` puis `npm run dev`.

## État

- Fait : thèmes, inscription et connexion, profil, conversations enregistrées, Worker IA en ligne, tables avec RLS.
- À faire : documents (RAG), streaming.

La case « 18 ans et plus » est une simple déclaration, contrôlée côté navigateur uniquement.

## Serveur IA

Worker Cloudflare `lucille-api` : https://lucille-api.lucille-edu.workers.dev (liaison Workers AI, aucune clé). Redéploiement : `npx wrangler deploy`. Secours facultatif : secret `GROQ_KEY`, après vérification des conditions de Groq.

Quota : `DAILY_LIMIT` questions par utilisateur et par jour. Pour un groupe fermé, désactiver les nouvelles inscriptions une fois les comptes créés.

La fonction Supabase `lucille-api` n'est plus utilisée.
