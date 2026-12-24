# LUCILLE

Plateforme d'apprentissage adaptatif. Première version : droit et science politique, 18 ans et plus.

## Démarrage

1. Créer un projet Supabase.
2. Exécuter `supabase/migrations/0001_init.sql` dans l'éditeur SQL.
3. Copier `.env.example` en `.env` et remplir l'URL et la clé publique (anon).
4. `npm install` puis `npm run dev`.

## État

- Fait : thèmes, inscription et connexion, profil, conversations enregistrées, Worker IA (à configurer), tables avec RLS.
- À faire : quotas par utilisateur, documents (RAG), streaming.

La case « 18 ans et plus » est une simple déclaration, contrôlée côté navigateur uniquement.

## Brancher l'IA

1. Dans `wrangler.toml`, remplacer `ACCOUNT_ID`, remplir les valeurs Supabase et `ALLOWED_ORIGIN`.
2. `npx wrangler secret put CLOUDFLARE_KEY` (jeton API avec la permission Workers AI), puis `npx wrangler deploy`.
3. Mettre l'adresse du Worker dans `VITE_API_URL`.
4. Secours Groq : ne définir `GROQ_KEY` qu'après avoir vérifié que ses conditions autorisent votre application.

Il n'y a pas encore de quota par utilisateur : ne pas ouvrir au public avant de l'avoir ajouté.
