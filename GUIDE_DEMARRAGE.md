# Guide de démarrage — Kombucha maison

Ce guide t'accompagne pas à pas, même sans aucune compétence en développement. Tu développes et testes tout **en local sur ton ordinateur**, puis tu publies gratuitement en ligne pour que tes 100 amis puissent commander depuis leur téléphone.

Stack utilisée (100% gratuite pour ton usage) : Next.js (le site + les pages admin), Supabase (base de données PostgreSQL + temps réel, plan gratuit), Resend (emails, plan gratuit), Vercel (hébergement, plan gratuit).

---

## 1. Outils à installer sur ton ordinateur

| Outil | Pourquoi | Lien |
|---|---|---|
| **Node.js** (version 20 ou plus) | Fait tourner le site en local | https://nodejs.org (bouton "LTS") |
| **Visual Studio Code** | L'éditeur dans lequel tu ouvriras le projet | https://code.visualstudio.com |
| **Git** | Nécessaire pour envoyer le code sur GitHub puis Vercel | https://git-scm.com |
| **Compte GitHub** (gratuit) | Héberge ton code, relié à Vercel pour le déploiement | https://github.com |

Installe les trois logiciels avec les options par défaut (clique "Suivant" partout). Pour vérifier que Node.js est bien installé, ouvre un terminal (dans VS Code : menu **Terminal > Nouveau terminal**) et tape :

```
node -v
```

Tu dois voir un numéro de version (ex: `v20.x.x`).

---

## 2. Ouvrir le projet dans VS Code

1. Décompresse/copie le dossier `kombucha-app` où tu veux sur ton ordinateur (ex: `Documents/kombucha-app`).
2. Dans VS Code : **Fichier > Ouvrir le dossier...** et sélectionne `kombucha-app`.
3. Ouvre un terminal (**Terminal > Nouveau terminal**) et installe les dépendances :

```
npm install
```

Cela télécharge tout ce dont le site a besoin pour fonctionner (ça prend 1-2 minutes).

---

## 3. Créer ta base de données (Supabase, gratuit)

1. Va sur https://supabase.com, crée un compte gratuit (avec GitHub c'est le plus rapide).
2. Clique **New project**. Choisis un nom (ex: `kombucha`), un mot de passe de base de données (garde-le de côté, tu n'en auras normalement plus besoin), et une région proche de toi (ex: Paris/Frankfurt).
3. Une fois le projet créé, va dans **SQL Editor** (menu de gauche) puis **New query**.
4. Ouvre le fichier `supabase/migrations/0001_init.sql` de ton projet (dans VS Code), copie tout son contenu, colle-le dans l'éditeur SQL de Supabase, et clique **Run**. Cela crée toutes les tables (recettes, commandes) et les règles de sécurité.
   Fais de même avec `supabase/migrations/0002_subscribers.sql`, `0003_orders_ledger.sql`, `0004_orders_delivery_pickup.sql` puis `0005_honor_custom_orders.sql` (chacun dans une nouvelle requête SQL, dans l'ordre) : le premier ajoute la liste des amis inscrits aux alertes "nouveau stock disponible", le deuxième ajoute le suivi vendu/offert + prix sur les commandes, le troisième ajoute les statuts "livrée / à livrer" et "récupérée / à récupérer" sur chaque ligne de vente, le quatrième permet de transformer une demande "sur commande" validée en vente. À chaque futur ajout de fonctionnalité nécessitant la base de données, un nouveau fichier `000X_....sql` sera ajouté à exécuter de la même façon, toujours dans l'ordre des numéros — jamais besoin de retoucher les fichiers déjà exécutés.
5. Va dans **Project Settings > API**. Tu vas y trouver trois valeurs à copier pour l'étape 5 :
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon public** key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role** key (clique "Reveal") → `SUPABASE_SERVICE_ROLE_KEY` — **garde-la secrète, ne la partage jamais, ne la mets jamais dans du code envoyé au navigateur.**

---

## 4. Créer ton compte Resend (emails, gratuit)

1. Va sur https://resend.com et crée un compte gratuit.
2. Dans **API Keys**, crée une clé et copie-la → ce sera `RESEND_API_KEY`.
3. ⚠️ **Important, à ne pas sauter** : l'adresse `onboarding@resend.dev` ne fonctionne que pour des tests très limités (Resend l'indique explicitement : "for testing only"). Pour recevoir de vraies confirmations de commande (toi et tes amis), il faut **vérifier un nom de domaine que tu possèdes** :
   - Si tu n'as pas de domaine, achètes-en un pas cher (~10-15€/an) chez un registrar comme Cloudflare Registrar ou directement depuis Vercel (onglet **Domains** de ton projet Vercel).
   - Dans Resend, va dans **Domains > Add Domain**, saisis ton domaine, puis ajoute les enregistrements DNS (DKIM/SPF) qu'on te donne chez ton registrar (Vercel peut aussi les ajouter automatiquement si le domaine est géré chez lui). La vérification prend quelques minutes à quelques heures.
   - Une fois le domaine vérifié, mets une adresse dessus dans `RESEND_FROM_EMAIL`, par exemple `kombucha@tondomaine.fr` (n'importe quelle adresse sur ce domaine fonctionne, pas besoin de vraie boîte mail associée pour l'envoi).
   - Tant que le domaine n'est pas vérifié, les emails de confirmation (commande, validation...) risquent de ne jamais arriver, ni à toi ni à tes amis — c'est la cause la plus fréquente de "je ne reçois pas les emails".

---

## 5. Configurer le fichier `.env.local`

1. Dans VS Code, duplique le fichier `.env.example` et renomme la copie en `.env.local` (ce fichier ne sera jamais partagé ni envoyé sur GitHub, c'est normal et voulu — il contient tes secrets).
2. Remplis les valeurs Supabase et Resend récupérées aux étapes précédentes.
3. Génère le hash de ton mot de passe admin. Dans le terminal :

```
node scripts/hash-password.mjs "TonMotDePasseSecret"
```

Copie la ligne `ADMIN_PASSWORD_HASH=...` affichée telle quelle dans `.env.local` (c'est une valeur encodée en base64, sans caractère `$` — volontaire, pour éviter un bug d'interprétation de Next.js sur les fichiers `.env*`, voir dépannage ci-dessous).

4. Génère un `SESSION_SECRET` (une chaîne aléatoire d'au moins 32 caractères). Tu peux utiliser cette commande dans le terminal pour en générer une :

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Colle le résultat dans `SESSION_SECRET`.

5. Renseigne `ADMIN_NOTIFICATION_EMAIL` avec ton adresse email, pour recevoir une alerte à chaque nouvelle commande.

Ton `.env.local` final doit avoir toutes les lignes remplies (aucune ne doit rester vide, sauf si indiqué optionnel).

---

## 6. Lancer le site en local

Dans le terminal :

```
npm run dev
```

Ouvre http://localhost:3000 dans ton navigateur : tu dois voir la boutique avec les 2 recettes d'exemple. Va sur http://localhost:3000/admin/login et connecte-toi avec le mot de passe choisi à l'étape 5 pour accéder à l'espace producteur (recettes, réappro en 1 clic, validation des commandes personnalisées).

Teste une commande depuis la boutique : le stock doit se mettre à jour immédiatement (grâce au temps réel Supabase).

---

## 7. Publier en ligne gratuitement (pour que tes amis puissent commander)

1. Crée un nouveau dépôt sur https://github.com (bouton **New repository**), nom libre (ex: `kombucha-app`), laisse-le vide (pas de README).
2. Dans le terminal de VS Code, à la racine du projet :

```
git init
git add .
git commit -m "Premier envoi"
git branch -M main
git remote add origin https://github.com/TON-PSEUDO/kombucha-app.git
git push -u origin main
```

(Remplace `TON-PSEUDO` par ton nom d'utilisateur GitHub. Le fichier `.gitignore` déjà présent exclut automatiquement `node_modules` et `.env.local` — tes secrets ne partent jamais sur GitHub.)

3. Va sur https://vercel.com, crée un compte gratuit avec GitHub, clique **Add New > Project**, et sélectionne ton dépôt `kombucha-app`.
4. Avant de cliquer "Deploy", ouvre la section **Environment Variables** et ajoute exactement les mêmes variables que dans ton `.env.local` (copie-colle chaque ligne : nom de variable + valeur).
5. Clique **Deploy**. Après 1-2 minutes, Vercel te donne une URL publique (ex: `kombucha-app.vercel.app`) — c'est le lien à partager à tes 100 amis.

Pour toute future modification du code : modifie les fichiers dans VS Code, puis relance `git add . && git commit -m "..." && git push`. Vercel republie automatiquement en 1-2 minutes.

---

## 8. Utilisation au quotidien (espace producteur)

- **Recettes** : crée tes parfums une fois (nom, description, quantité de réapprovisionnement par défaut). Un clic sur **"Remettre en stock"** ajoute la quantité au stock existant. Clique sur le nom d'une recette pour corriger son titre ou sa description à tout moment.
- **Ventes** : le registre complet de toutes les commandes (celles passées sur le site + celles que tu ajoutes toi-même pour des ventes hors site, remises en main propre par exemple). Pour chaque ligne : recette, quantité, client, date, "vendu" ou "offert", montant encaissé si vendu, et deux statuts modifiables via le bouton **Modifier** : "à livrer" / "livrée" et "à récupérer" / "récupérée" (à livrer / à récupérer par défaut). La liste se trie par date de commande ou par **date de livraison** (plus récentes ou plus anciennes d'abord ; les commandes sans date de livraison restent à la fin ; la date de livraison s'affiche sur la carte quand elle existe ; le tri choisi est retenu sur l'appareil pour la prochaine ouverture), et peut être filtrée par client (tu peux en cocher **plusieurs à la fois**) et par statut : les filtres se combinent (ex : « À livrer » + « Vendues »). Le statut bouteille (« à récupérer » / « récupérée ») n'apparaît qu'une fois la commande livrée. Quand tu saisis ou modifies le nom du client, l'appli te propose les noms déjà connus (auto-complétion). Modifiable et supprimable à tout moment (utile pour nettoyer des essais/tests sans polluer le Suivi).
- **Livraisons régulières : goût, date et pauses (mise à jour)** : chaque livraison des 2 prochaines semaines a son **goût** et sa **date**. Le client les règle depuis « Mon compte » (menu des goûts avec les **recettes du moment en premier**, ou « au choix du producteur ») ; **le goût est bloqué une fois la livraison en F2**, mais le client peut toujours **changer la date** (jamais dans le passé) ou la **sauter** tant qu'elle n'est pas en F2. Le jour de livraison par défaut s'applique à toutes les semaines ; changer la date d'une seule livraison ne touche pas les autres. Les **pauses** sont multiples (**+ Nouvelle pause**), du jour A au jour B ou **sans fin**, côté client comme côté producteur ; la pause retire les livraisons de la période (sauf celles déjà en F2) et la reprise est automatique à la fin. Côté producteur (onglet **Réguliers**) : liste filtrable (**Tous / Goût à renseigner / En pause**), cases à cocher pour **mettre en pause un groupe de clients** (ou **Pause pour tous**), mention « **choisi par le client** » sur les goûts qu'il a réglés, et un bloc **« Livraisons à renseigner d'un coup »** : un goût appliqué à toutes les livraisons sans choix d'une semaine, sans jamais écraser un goût déjà choisi. En rattachant les commandes d'un compte dans l'onglet **Comptes**, les clients réguliers du même nom sont aussi reliés à son compte (plus de doublon). Cette fonction demande la migration `0011_pauses_featured_flavor.sql`.
- **Recette du moment (onglet Recettes)** : le bouton **☆ Recette du moment** met en avant les recettes que tu préfères voir commander (stock, saisonnalité) : elles apparaissent **en premier, avec une étoile**, dans le menu des goûts de la page « Sur commande », dans le choix du goût des livraisons régulières (client et producteur), dans les formulaires de modification et dans la liste de la commande manuelle.
- **Clients réguliers** (onglet **Réguliers**) : pour les clients qui prennent chaque semaine la même quantité sans passer commande. Tu enregistres une fois : le nom, le nombre de bouteilles par semaine, le **jour de livraison**, vendu/offert et un montant optionnel. L'appli crée alors leurs livraisons **2 semaines à l'avance** (à l'ouverture du tableau de bord ou de l'onglet Ventes), dans **Ventes › À honorer**, avec une pastille « Régulier » et le goût **« à renseigner »** (pastille rouge) : tu choisis le goût avec **Modifier** quand tu prépares ta F2. Ces commandes sont de type « saisie manuelle » : elles **ne touchent jamais au stock** de la boutique. **Sauter une semaine** : supprime la livraison concernée dans « À honorer » (le client reste régulier). **Pause / Reprendre** : une pause retire les livraisons à venir dont le goût n'est pas encore renseigné ; modifier le jour ou la quantité d'un régulier met à jour ses livraisons à venir. Tant qu'elles sont « à livrer », ces livraisons ne sont **pas comptées dans le Suivi** (ce sont des prévisions) ; elles le sont une fois livrées. Cette fonction demande la migration `0009_regular_clients.sql`.
- **Comptes clients (« Mon compte »)** : une petite **icône de compte en haut à droite** de chaque page (en-tête sur deux lignes : titre + icône, puis les pilules **Boutique / Sur commande**). L'icône est une personne en contour tant qu'on n'est pas connecté, devient un **rond avec l'initiale du prénom** une fois connecté, et affiche un **petit point rouge** tant que le Rewind disponible n'a pas été ouvert. Le client saisit son email et reçoit un **lien de connexion à usage unique** (valable 15 minutes) et un **code à 6 chiffres** équivalent (pratique dans l'appli installée sur iPhone, où un lien s'ouvrirait dans Safari). Aucun mot de passe : une fois connecté, il le reste 6 mois (renouvelés à chaque visite). Dans son espace, le client peut **programmer ses livraisons régulières** (quantité + jour, 3 maximum), **sauter une semaine**, **mettre en pause / reprendre**, **modifier ou arrêter**, voir ses **commandes précédentes** et **supprimer son compte**. La liste de ses commandes affiche les **5 dernières** ; un bouton permet de déplier les suivantes. Sous cette liste, une section **Mes statistiques** reprend les graphes du Suivi à l'échelle du client : total de bouteilles, **achetées / offertes**, **bouteilles par goût**, **bouteilles par mois** (barres colorées par goût, mêmes couleurs que dans ton Suivi) et son **classement anonyme** parmi les clients (« n°3 sur 45 clients », offertes et achetées confondues ; jamais le nom ni les quantités des autres). Il ne voit que ses propres données. Il peut modifier ou sauter une livraison jusqu'à **3 jours avant** sa date (ensuite les bouteilles sont en préparation). Le **goût** reste choisi par toi. Une livraison régulière programmée par un client est créée comme celles que tu saisis toi-même (onglet **Réguliers** : mention « programmé par le client »). Pour **rattacher un régulier que tu as créé à un compte**, indique l'email du compte dans « Modifier » (le client doit s'être connecté une fois). L'historique du client regroupe les commandes passées avec son adresse email et les livraisons de ses régulières déjà faites (jamais d'après son nom). Les demandes de lien sont limitées (3 par adresse et par heure, 60 par jour) pour protéger ton quota d'emails. Cette fonction demande la migration `0010_customer_accounts.sql`.
- **Rewind de l'année (« Mon compte »)** : du 1er décembre 2026 au 31 janvier 2027, un bandeau **« Ton Rewind 2026 est prêt »** apparaît en haut de « Mon compte » pour tout client ayant commandé **au moins 3 bouteilles en 2026** (quel que soit le nombre de commandes). Il s'ouvre en plein écran façon « stories » (toucher à droite = écran suivant, à gauche = précédent, glisser fonctionne aussi). Écrans : ouverture, mois de la première commande (avec la mention **early adopter** pour les 5 premiers clients), **goût préféré** (podium des goûts), **mois le plus gourmand** (histogramme), **goûts différents goûtés** sur la carte et ratio achetées / offertes, mention **top 5** des clients (classement anonyme, seulement pour les 5 premiers), **plus grosse commande** (mention **record** pour le détenteur), **fidélité** (série de semaines de suite et jour préféré, si au moins 2 semaines de suite) et chiffre collectif de la communauté. Une **« commande » = les bouteilles livrées le même jour à un client** (date de livraison, sinon date d'enregistrement). Ton propre nom (« YMCA ») est exclu des comparaisons entre clients (classement, early adopters, record) pour ne pas fausser les mentions ; tu vois quand même ton Rewind. Les chiffres se mettent à jour à chaque ouverture jusqu'à la fin de la période.
- **Associer un compte client à ses commandes (onglet Comptes)** : quand un client crée son compte, tu reçois un **email** (« Nouveau compte client ») et le tableau de bord affiche « N comptes client à associer ». Le client, lui, est prévenu dès son **premier email de connexion** (petit mot de bienvenue) que son historique apparaîtra sur son compte **sous 24 h**. Dans l'onglet **Comptes**, choisis pour chaque compte le ou les **noms que tu avais notés** dans ses commandes (**plusieurs cases à cocher possibles** : « Solène » et « Solène Lamy » d'un seul coup ; les noms qui ressemblent au compte sont proposés en premier, avec ★) puis clique sur **Rattacher** : toutes les commandes portant exactement un nom coché prennent l'adresse du compte, et le client les retrouve dans « Mon compte » avec ses statistiques. Un nom proche mais différent (par exemple « Pauline RH ») n'est pas touché ; une confirmation te rappelle le nombre de commandes avant d'agir.
- **Modifier ou supprimer une ligne de « À honorer »** : chaque ligne a un bouton **Modifier** (ou le crayon ✎ dans les vues Par goût / Par client) qui permet de changer le goût (menu déroulant), la quantité, le client et la **date de livraison** (date souhaitée pour une demande « sur commande »), ou de la **Supprimer** (confirmation demandée ; supprimer une commande ne remet pas le stock). Modifier une demande déjà validée n'envoie aucun email au client.
- **Trier et regrouper par date de livraison** : un menu **Tri** (date de livraison, les lignes sans date à la fin, ou date de commande) et une case **Grouper par semaine** (« Semaine du 24/11 au 30/11 », avec les mentions « cette semaine » et « en retard ») s'appliquent à chacune des vues Liste / Par goût / Par client : cochée, chaque semaine contient la vue choisie. Le tri et la case cochée sont retenus sur l'appareil. La date de livraison se renseigne avec **Modifier**, dans le formulaire de commande manuelle, ou vient de la date souhaitée d'une demande « sur commande ». Elle demande la migration `0008_orders_delivery_date.sql`.
- **Repère « F2 »** (bouteilles en seconde fermentation) : dans la zone **À honorer**, touche une ligne de commande (dans les trois vues Liste / Par goût / Par client) pour la marquer « F2 » ; elle passe en **jaune ambré** avec une pastille « F2 ». Un nouveau clic enlève le repère. Le titre de la zone indique combien de bouteilles sont déjà en F2, à côté du total (ex : « À honorer (6 · 14 bouteilles · dont 4 en F2) »). C'est un simple repère partagé entre tes appareils : il ne change ni le stock, ni les statuts. Il demande la migration `0007_f2_flag.sql`.
- **Commande manuelle (bouton « + Commande manuelle »)** : réservée aux ventes que tu saisis toi-même. Elle n'envoie **aucun email**, n'a **aucune étape de validation** et **ne modifie jamais le stock** (la recette choisie sert seulement à rattacher la vente au goût). Pour une commande prise dans le stock, passe par la page boutique, qui décompte le stock de façon sécurisée. La vente créée est « à livrer » et apparaît dans « À honorer ».
- **Plusieurs goûts dans une demande « Sur commande »** : sur la page « Sur commande », chaque ligne contient un goût (menu avec « Autre, à préciser ») et sa quantité ; le bouton **+ Ajouter un autre goût** ajoute une ligne (10 maximum), et **Retirer ce goût** en supprime une. Chaque goût devient une demande distincte dans l'onglet Commandes (même client, même date), à valider ou honorer séparément ; le client et toi ne recevez qu'**un seul email** de réception qui récapitule toutes les lignes.
- **Choix du goût par menu déroulant** : sur la page « Sur commande » (côté client), dans la modification d'une demande (onglet Commandes) et dans la modification d'une vente (onglet Ventes), le goût se choisit dans la liste des recettes actives, ce qui garantit l'orthographe et l'ordre des mots. L'option **Autre (à préciser)** permet une saisie libre pour un goût qui n'existe pas encore au catalogue. Si une demande contient un nom libre (ex : « miel »), il apparaît en « Autre » : il suffit de choisir le bon goût dans la liste.
- **Modifier une demande avant de la valider** : après un échange avec le client (goût, quantité, date, précisions), le bouton **Modifier** d'une demande en attente te permet de la corriger. La demande initiale est conservée et affichée sous la demande (« Modifiée par rapport à la demande initiale »). Rien n'est envoyé au client à ce moment-là ; quand tu **valides**, son email récapitule ce qui a changé (avant → après) et la commande validée. Une demande déjà validée ne se modifie plus. Cette fonction demande la migration `0006_custom_order_edit.sql`.
- **Commandes** : la section **Commandes** liste les demandes "sur commande" en attente ; tu peux les **Valider** ou **Refuser** en un clic, un email est automatiquement envoyé à la personne (et un email de confirmation de réception part aussi dès le dépôt de la demande).
- **Ce que contient chaque zone de l'onglet Ventes** : la zone **À honorer** (en haut) contient tout ce qui reste à faire (demandes à honorer + commandes à livrer) ; la **liste du dessous** ne contient que les commandes **déjà livrées** (avec le suivi des bouteilles à récupérer / récupérées). Honorer une demande « sur commande » la marque directement comme **livrée** : elle rejoint la liste du dessous. La vue choisie dans « À honorer » (Liste / Par goût / Par client) est retenue pour la prochaine ouverture, **Par goût** étant la vue par défaut.
- **À honorer = aussi les commandes à livrer** : la zone **À honorer** en haut de l'onglet **Ventes** regroupe deux listes : les demandes « sur commande » validées, et **toutes les commandes encore « à livrer »**, quelle que soit leur origine (site, saisie manuelle, sur commande). Pour ces dernières, un bouton **Marquer comme livrée** les retire de la zone (le stock a déjà été décompté). Le compteur du tableau de bord additionne les deux. La zone se présente avec trois boutons : **Liste**, **Par goût** (combien de bouteilles de chaque goût sont attendues, et pour qui) et **Par client** (tout ce qu'un client attend ; ses demandes restent honorables depuis cette vue, et un bouton **Tout marquer comme livré** valide ses livraisons d'un coup). Les regroupements comptent à la fois les demandes à honorer et les commandes à livrer, chaque ligne étant étiquetée « à honorer » ou « à livrer ».
- **Modifier plusieurs commandes à la fois** (onglet **Ventes**, liste du dessous) : coche les commandes voulues (ou **Tout cocher** pour toutes celles affichées), puis choisis l'action : *Marquer livrées*, *Remettre à livrer*, *Bouteilles récupérées* ou *Bouteilles à récupérer*. Astuce : filtre d'abord par client (et « Livrées » + « À récupérer ») pour récupérer d'un coup toutes les bouteilles qu'un client a chez lui. Seules les commandes cochées **et affichées** sont modifiées, et une confirmation te montre le nombre de commandes avant d'agir ; le statut bouteille ne s'applique qu'aux commandes déjà livrées.
- **Honorer une demande "sur commande"** : une fois validée, la demande apparaît dans la zone **À honorer** en haut de l'onglet **Ventes** (et un compteur s'affiche sur le tableau de bord). Choisis la recette du catalogue correspondante (pré-sélectionnée si le nom correspond), vendu/offert et le montant, puis :
  - **Honorer depuis le stock** : prend les bouteilles dans le stock de la recette (bouton actif seulement si le stock suffit).
  - **Honorer (production dédiée)** : pour un lot brassé exprès, crée la vente sans toucher au stock.
  Dans les deux cas, la demande devient une ligne de vente (origine "sur commande") et le client reçoit un email "ta commande est prête" s'il a laissé son adresse. Dans **Recettes**, un avertissement s'affiche à côté d'un goût pour lequel des demandes attendent, pour penser à les honorer avant que la boutique n'écoule le réappro.
- **Suivi** : nombre total de bouteilles produites (stock actuel + tout ce qui est déjà parti) et somme totale encaissée en haut de page, puis répartition des ventes par recette (camembert) et évolution des volumes par semaine et par mois (courbes par recette + total). Un graphe **« Bouteilles commandées par client »** affiche le classement des clients (les 10 premiers, une flèche permet de voir tous les autres), avec pour chacun son nombre de bouteilles et sa part du total ; touche un client pour déplier le détail de ses goûts. Trois boutons en haut du graphe (**Toutes / Vendues / Offertes**) permettent de ne compter que les bouteilles vendues ou que les offertes ; ton dernier choix est retenu sur cet appareil pour la prochaine visite.
- **Nouveau stock disponible** : sur le tableau de bord, un bouton permet de prévenir tous les amis inscrits (voir ci-dessous) qu'un nouveau stock est disponible — un simple email d'invitation à consulter la boutique, sans détail du contenu. Chaque email envoyé contient aussi un lien de désinscription individuel.
- Le **Tableau de bord** te donne un coup d'œil rapide (nombre de recettes actives, demandes en attente) ainsi qu'une vue du stock actuel par parfum, avec les ruptures de stock repliées dans une section dépliable — le même principe que la page boutique côté client.

### Formulaire de contact

La page **Contact** (lien en pied de page et en bas de la boutique) permet à n'importe qui de t'écrire : tu reçois le message sur `ADMIN_NOTIFICATION_EMAIL`, et le bouton « Répondre » de ta messagerie écrit directement à l'auteur. L'auteur reçoit une copie de son message.

### Installer l'appli sur ton téléphone

Le site peut s'installer comme une appli (icône sur l'écran d'accueil, ouverture en plein écran), sans passer par l'App Store ni Google Play. Lien **"Télécharger l'application"** en pied de page :
- **Android (Chrome)** : le lien ouvre directement la fenêtre d'installation.
- **iPhone** : ouvre le site dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil** (Apple ne permet pas d'autre méthode ; le lien affiche ces instructions).

Pour l'espace producteur : ouvre l'appli installée, va dans "Espace producteur" et connecte-toi **une fois depuis l'appli** (sur iPhone, l'appli installée ne partage pas la connexion de Safari). La session dure 1 an et se prolonge à chaque ouverture : tu n'as plus à retaper ton mot de passe. Sur Android, un appui long sur l'icône propose aussi un raccourci direct "Espace producteur".

### S'inscrire aux alertes de nouveau stock

Sur la boutique, tes amis peuvent laisser leur email dans un petit encart "Être prévenu(e) des nouveaux stocks". C'est cette liste qui reçoit l'invitation quand tu cliques sur "Prévenir du nouveau stock" dans le tableau de bord.

⚠️ Le plan gratuit de Resend limite l'envoi à **100 emails par jour**. Une diffusion complète à tous tes amis inscrits consomme donc une bonne partie (voire la totalité) de ton quota du jour — évite de la déclencher plusieurs fois le même jour, et évite de la combiner avec beaucoup de commandes individuelles la même journée.

---

## 9. Et après ? (notifications Web Push)

Le code est volontairement organisé pour que ce soit facile à ajouter plus tard : tout passe par `lib/notifications.ts`, qui définit un "canal" email (Resend) actif aujourd'hui. Pour ajouter les notifications Web Push (PWA), il suffira d'ajouter un nouveau canal dans ce fichier (voir le commentaire `pushChannel` déjà présent en exemple) — aucune autre partie du code (pages, routes API) n'aura besoin de changer.

---

## 10. Dépannage rapide

- **"Variables NEXT_PUBLIC_SUPABASE_URL... manquantes"** → vérifie que `.env.local` existe bien à la racine du projet (pas juste `.env.example`) et que le serveur (`npm run dev`) a bien été relancé après modification du fichier.
- **"Mot de passe incorrect" en boucle** → régénère le hash avec `node scripts/hash-password.mjs "..."` et vérifie qu'il n'y a pas d'espace en trop dans `.env.local`.
- **"ADMIN_PASSWORD_HASH manquant" alors qu'il est bien rempli** → si la valeur contient des `$` (ancien format), Next.js les interprète comme des références à d'autres variables d'environnement et casse la valeur silencieusement. Régénère le hash avec la dernière version de `scripts/hash-password.mjs` (le résultat ne contient plus de `$`) et remplace la ligne dans `.env.local`, puis redémarre `npm run dev`.
- **Le fichier `.env.local` n'est pas pris en compte** → vérifie qu'il ne s'appelle pas en réalité `.env.local.txt` (Windows masque parfois l'extension). Dans l'explorateur de fichiers, active l'affichage des extensions (onglet Affichage > cocher "Extensions de noms de fichiers"), ou tape `Get-ChildItem -Force` dans un terminal PowerShell à la racine du projet pour voir le nom exact.
- **Le stock ne se met pas à jour en temps réel** → vérifie dans Supabase, section **Database > Replication**, que la table `recipes` est bien cochée (normalement fait automatiquement par la migration SQL).
- **Erreur au moment du `git push`** → vérifie que tu as bien créé le dépôt GitHub et copié la bonne URL dans `git remote add origin ...`.
- **Aucun email de confirmation reçu (ni toi, ni tes amis)** → cause quasi certaine : domaine d'envoi non vérifié dans Resend (voir étape 4). Vérifie aussi dans le dashboard Resend (resend.com/emails) si les emails apparaissent en erreur, et dans les logs Vercel (onglet **Logs** de ton projet) si tu vois des lignes `[notifications:email] echec d'envoi`.
- **`npm run build` plante avec "Bus error"** → ne lance jamais `npm run build` pendant que `npm run dev` tourne déjà sur le même dossier (conflit de cache `.next`). Arrête d'abord `npm run dev` (Ctrl+C).
