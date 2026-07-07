# Calendrier de contenus — App-content

Application web pour une agence de communication digitale : créer des contenus
(photo/vidéo + légende) pour Instagram, Facebook et TikTok, les organiser dans
un calendrier éditorial, et les faire valider par chaque client depuis son
propre compte.

- **Agence** : un compte par salarié (rôle administrateur ou salarié),
  visibilité sur tous les clients, création/édition de contenus.
- **Client** : un ou plusieurs comptes par client (marque), accès isolé à son
  seul calendrier, approbation / demande de modification avec commentaire,
  fil de discussion par contenu.

## Stack technique

- [Next.js](https://nextjs.org) (App Router, TypeScript) + Tailwind CSS
- [Supabase](https://supabase.com) : base Postgres, authentification, stockage
  des fichiers médias, Row Level Security pour l'isolation multi-client

## 1. Créer le projet Supabase

1. Créez un projet sur [supabase.com](https://supabase.com).
2. Dans **SQL Editor**, exécutez le contenu de
   [`supabase/migrations/0001_init.sql`](./supabase/migrations/0001_init.sql).
   Cela crée les tables, les policies RLS, la fonction `set_content_status`
   et le bucket de stockage `content-media`.
3. Dans **Project Settings > API**, récupérez :
   - `Project URL`
   - `anon public` key
   - `service_role` key (secrète — jamais exposée au navigateur)

## 2. Configurer l'application

```bash
cp .env.example .env.local
```

Renseignez dans `.env.local` :

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
SUPABASE_SERVICE_ROLE_KEY=...
```

Installez les dépendances :

```bash
npm install
```

## 3. Créer le premier compte administrateur agence

Il n'y a pas d'auto-inscription : le premier compte agence se crée via un
script utilisant la clé `service_role` :

```bash
npm run bootstrap:admin -- --email vous@agence.com --name "Votre nom"
```

Le script affiche un mot de passe temporaire à conserver précieusement (il ne
sera plus jamais affiché). Connectez-vous ensuite sur `/login` avec cet email
et ce mot de passe.

Une fois connecté en tant qu'administrateur, vous pouvez :
- créer les autres comptes salariés de l'agence depuis **Équipe agence**
  (`/team`)
- créer des clients depuis **Clients** (`/clients`) puis ajouter leurs
  contacts (comptes clients) depuis la fiche de chaque client, onglet
  **Équipe client**

Chaque création de compte affiche un mot de passe temporaire une fois, à
transmettre manuellement à la personne concernée (aucun envoi d'email n'est
configuré dans cette première version).

## 4. Lancer l'application

```bash
npm run dev
```

Ouvrez [http://localhost:3000](http://localhost:3000).

## Fonctionnement

- **Créer un contenu** : depuis la fiche d'un client, bouton *Nouveau
  contenu* → upload photo/vidéo, légende, réseaux concernés, date de
  publication. Le contenu est créé en **brouillon** (invisible du client) ou
  envoyé directement **à valider**.
- **Cycle de validation** : `Brouillon → À valider → Validé | Modifications
  demandées → Publié`. Le client ne voit jamais les brouillons. Depuis la
  fiche d'un contenu, le client peut *Approuver* ou *Demander une
  modification* (commentaire obligatoire) ; l'agence peut ensuite modifier le
  contenu et le renvoyer à validation, ou le marquer *Publié* une fois posté
  sur les réseaux.
- **Discussion** : chaque contenu a un fil de commentaires partagé entre
  l'agence et le client.
- **Isolation des données** : chaque client ne voit que son propre calendrier
  (policies Row Level Security en base + policies de stockage sur les
  fichiers médias). L'équipe agence voit l'ensemble des clients.

## Structure du projet

```
app/
  login/                       page de connexion + server actions
  (dashboard)/layout.tsx       coquille commune (sidebar + guard) agence/client
  (dashboard)/clients/         liste + fiche client (agence)
  (dashboard)/team/            gestion des salariés agence (admin)
  (dashboard)/calendar/        calendrier du client connecté
  (dashboard)/content/[id]/    détail d'un contenu (agence + client)
  api/admin/create-user/       création de comptes via clé service_role
lib/supabase/                  clients Supabase (browser / server / admin) + types
components/                    UI (shadcn-style), calendrier, formulaires de contenu
supabase/migrations/0001_init.sql   schéma, RLS, fonctions, bucket de stockage
scripts/create-agency-admin.mjs     bootstrap du premier compte admin
```

## Limites de cette première version

Non inclus pour l'instant, à prévoir dans une itération suivante si besoin :
- notifications email/push lors des changements de statut
- publication automatique réelle sur les réseaux sociaux (l'app gère la
  validation, pas la diffusion)
- export du calendrier, vue drag-and-drop pour replanifier
- l'application suppose une seule agence (pas de gestion multi-agences)

## Déploiement

Déployez le frontend sur [Vercel](https://vercel.com) (ou équivalent) en
renseignant les mêmes variables d'environnement que `.env.local`. Le projet
Supabase reste indépendant de l'hébergement du frontend.
