# LUCILLE

Plateforme d'apprentissage adaptatif. Première version : droit et science politique, 18 ans et plus.

## Démarrage

1. Créer un projet Supabase.
2. Exécuter `supabase/migrations/0001_init.sql` dans l'éditeur SQL.
3. Copier `.env.example` en `.env` et remplir l'URL et la clé publique (anon).
4. `npm install` puis `npm run dev`.

## État

- Fait : thèmes, inscription et connexion, profil, interface de conversation (réponses simulées), tables avec RLS.
- À faire : enregistrement des conversations, IA côté serveur, documents (RAG).

La case « 18 ans et plus » est une simple déclaration, contrôlée côté navigateur uniquement.
