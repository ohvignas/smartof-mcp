<div align="center">

# SmartOF MCP

**Connectez Claude à votre organisme de formation SmartOF.**

Serveur [Model Context Protocol](https://modelcontextprotocol.io) pour l'API REST v2 de [SmartOF](https://www.smartof.fr) :
apprenants, sessions, inscriptions, émargements, questionnaires, devis, factures…

[![CI](https://github.com/ohvignas/smartof-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/ohvignas/smartof-mcp/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ohvignas/smartof-mcp)](https://github.com/ohvignas/smartof-mcp/releases)
[![Licence MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
![Node.js ≥ 20](https://img.shields.io/badge/node-%E2%89%A5%2020-339933?logo=node.js&logoColor=white)
![API SmartOF v2 : 87 endpoints](https://img.shields.io/badge/API%20SmartOF%20v2-87%20endpoints-6f42c1)

</div>

> Projet indépendant, non affilié à SmartOF.

```bash
npx -y github:ohvignas/smartof-mcp install
```

Une commande, trois questions, et Claude a accès à votre SmartOF.

---

## Sommaire

- [Exemples](#exemples)
- [Installation](#installation)
- [Outils MCP](#outils-mcp)
- [Sécurité](#sécurité)
- [Mode web (claude.ai)](#mode-web-claudeai)
- [Configuration de référence](#configuration-de-référence)
- [Dépannage](#dépannage)
- [Développement](#développement)

## Exemples

Une fois installé, parlez simplement à Claude :

- « Quels apprenants se sont inscrits depuis le 1er novembre ? »
- « Liste les sessions ouvertes à l'inscription en janvier, avec les places restantes. »
- « Quelles factures sont émises mais pas encore payées ? »
- « Prépare un brouillon de facture pour Dupont SA sur la session Excel avancé : 2 jours à 650 € HT. »
- « Duplique la session « Management » du 12 mars pour le 9 avril. »
- « Résume les questionnaires de satisfaction de la dernière session. »

## Installation

### Ce qu'il vous faut

| | Où le trouver |
|---|---|
| **Claude Desktop** ou **Claude Code** | [claude.ai/download](https://claude.ai/download) |
| **Node.js 20 ou plus** | [nodejs.org](https://nodejs.org) (version « LTS ») |
| **Une clé d'API SmartOF** (`smk_…`) | SmartOF : *Paramètres de l'OF → Intégrations → API REST v2* |
| **L'URL d'API de votre instance** | fournie par SmartOF, de la forme `https://europe-west3-<instance>.cloudfunctions.net/external/api`. Attention : ce n'est **pas** l'adresse de l'interface (`https://<vous>.smartof.app`). |

### Installer

Ouvrez un terminal (Mac : application *Terminal* ; Windows : *PowerShell*) et lancez :

```bash
npx -y github:ohvignas/smartof-mcp install
```

L'assistant :

1. demande l'URL d'API, la clé (**saisie masquée** par des `*`) et si Claude peut modifier les données ;
2. **vérifie l'accès** à SmartOF avant d'enregistrer quoi que ce soit ;
3. enregistre les réglages dans `~/.smartof-mcp/`, lisible par vous seul ;
4. **branche automatiquement** Claude Desktop et Claude Code (la configuration existante est sauvegardée en `.bak`).

Quittez ensuite complètement Claude Desktop (Mac : ⌘Q) et rouvrez-le. Demandez : *« Liste mes 5 derniers apprenants SmartOF »*.

> La clé n'est jamais écrite dans la configuration de Claude : le connecteur la lit dans `~/.smartof-mcp/config.json`.

### Gérer le connecteur

| Commande | Effet |
|---|---|
| `npx -y github:ohvignas/smartof-mcp install` | installe, ou met à jour vers la dernière version |
| `npx -y github:ohvignas/smartof-mcp setup` | change l'URL, la clé ou l'autorisation d'écriture |
| `npx -y github:ohvignas/smartof-mcp status` | affiche l'état (clé masquée : `smk_…a1b2`) |
| `npx -y github:ohvignas/smartof-mcp uninstall` | retire le connecteur de Claude et efface la clé |

<details>
<summary><b>Installation manuelle</b></summary>

Après `npx -y github:ohvignas/smartof-mcp setup` :

**Claude Code**

```bash
claude mcp add smartof -s user -- npx -y github:ohvignas/smartof-mcp
```

**Claude Desktop** (*Paramètres → Développeur → Modifier la configuration*)

```json
{
  "mcpServers": {
    "smartof": { "command": "npx", "args": ["-y", "github:ohvignas/smartof-mcp"] }
  }
}
```

Si Claude Desktop ne trouve pas `npx` (Node installé via nvm, Homebrew…), mettez le chemin complet donné par `which npx` dans `command`.

**Sans `setup`**, les variables d'environnement `SMARTOF_BASE_URL` et `SMARTOF_API_KEY` sont aussi acceptées (voir [Configuration de référence](#configuration-de-référence)). La clé est alors stockée en clair dans la configuration de Claude : préférez `setup`.
</details>

## Outils MCP

### Lecture (toujours disponibles)

| Outil | Rôle |
|---|---|
| `lister_apprenants` | Liste les apprenants, page par page. |
| `lire_collection` | Lit une collection : `apprenants`, `session_formations`, `factures`, `emargements`, `entreprises`… |
| `lire_element` | Lit un élément par son identifiant (`apprenantUid`, `factureUid`…). |
| `lister_sessions_ouvertes` | Sessions ouvertes à l'inscription. |
| `lister_demandes_inscription` | Demandes d'inscription en attente. |
| `lister_endpoints` | Liste les 87 endpoints de l'API, avec recherche par mot-clé. |
| `decrire_endpoint` | Documentation d'un endpoint : champs filtrables, triables, projetables, schéma exact du corps. |
| `appel_api_lecture` | Appelle n'importe quel endpoint `GET` documenté (réglages, workflow d'une session, questionnaires…). |

### Écriture (seulement si autorisée à l'installation)

| Outil | Rôle |
|---|---|
| `creer_element` | Crée un élément (`POST /v2/{collection}`). |
| `modifier_element` | Modifie partiellement un élément (`PATCH`). |
| `supprimer_element` | Supprime un élément. **Irréversible.** |
| `appel_api_ecriture` | Appelle n'importe quel endpoint d'écriture documenté : brouillons de factures, duplication de session, rattachement d'apprenants, inscriptions, questionnaires… |

### Bon à savoir

- **Pagination** : chaque page renvoie `pageInfo.nextCursor`, que Claude passe en `cursor` pour la suite.
- **Filtres** : `filter[champ][opérateur]`, combinés par ET. Opérateurs `eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `any` (liste séparée par des virgules), `in` (champs tableau `*Uids`), `contains` (texte, insensible à la casse) :
  ```json
  { "filter[createdAt][gte]": "2026-01-01T00:00:00.000Z", "filter[meta.nom][contains]": "dupont" }
  ```
- **Taille** : 100 éléments au plus par page ; `fields=meta.nom,email` allège les réponses ; au-delà de 50 000 caractères, la réponse est tronquée.
- **Factures** : dans l'API SmartOF, les factures sont en **lecture seule**. Claude prépare des **brouillons** (`/v2/factures_brouillons`), que vous relisez puis émettez dans SmartOF.

## Sécurité

| Risque | Protection |
|---|---|
| Fuite de la clé d'API | Saisie masquée ; fichier `~/.smartof-mcp/config.json` en `600` (dossier `700`), écrit de façon atomique ; jamais dans la configuration de Claude, les arguments de processus, les journaux ni les erreurs ; affichage masqué (`smk_…a1b2`). |
| Modification involontaire | Lecture seule par défaut ; les outils d'écriture n'existent pas tant que l'écriture n'est pas autorisée ; suppression signalée comme destructive, le client demande confirmation. |
| Appel détourné (injection de prompt) | **Chaque** appel, quel que soit l'outil, est vérifié contre le catalogue officiel (méthode + chemin) ; collections en `[a-z0-9_]` ; identifiants encodés ; `.` et `..` refusés. |
| Réponses démesurées | 100 éléments par page au plus ; réponse SmartOF lue jusqu'à 5 Mo, puis refusée. |
| Accès non autorisé (mode web) | Code secret de 48 caractères dans l'adresse, comparé en temps constant ; écoute locale par défaut ; toute autre adresse répond `404`. |
| Saturation (mode web) | Corps limité à 1 Mo ; 50 sessions au plus, fermées après 30 min d'inactivité ; délais contre les connexions lentes. |
| Chaîne d'approvisionnement | Deux dépendances, versions figées (`npm-shrinkwrap.json`) ; `install` épingle la version publiée (`#vX.Y.Z`) ; `npm audit` sans vulnérabilité connue ; le tunnel ne reçoit ni la clé ni le code secret. |

Bonnes pratiques :

- Créez une **clé dédiée** au connecteur, pour la révoquer sans toucher à vos autres intégrations.
- N'autorisez l'**écriture** que si nécessaire, et relisez ce que Claude s'apprête à créer, modifier ou supprimer.
- Les données d'apprenants sont des **données personnelles (RGPD)** : utilisez un compte Claude conforme à votre politique de traitement.
- Clé exposée : révoquez-la dans SmartOF (*Paramètres de l'OF → Intégrations*), puis relancez `setup`.

Signaler une faille : [SECURITY.md](SECURITY.md).

## Mode web (claude.ai)

Les connecteurs distants de claude.ai demandent une adresse `https://` publique. Le serveur peut l'exposer via un tunnel Cloudflare ([`cloudflared`](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) requis) :

```bash
npx -y github:ohvignas/smartof-mcp start          # serveur + tunnel, affiche le lien
npx -y github:ohvignas/smartof-mcp start --local  # serveur seul : http://localhost:3000/<code>/mcp
npx -y github:ohvignas/smartof-mcp stop
```

Le lien `https://<…>.trycloudflare.com/<code-secret>/mcp` change à chaque démarrage et ne fonctionne que tant que l'ordinateur est allumé.

> **Le lien est un mot de passe** : quiconque le possède accède à vos données SmartOF. Ne le partagez pas ; `uninstall` puis `install` génère un nouveau code secret.

> **Limite connue (décembre 2026)** : claude.ai interrompt actuellement la connexion juste après l'échange `initialize` avec les serveurs sans OAuth, même conformes à la spécification ([anthropics/claude-ai-mcp#1241](https://github.com/anthropics/claude-ai-mcp/issues/1241), [#1385](https://github.com/anthropics/claude-ai-mcp/issues/1385)). Le serveur fonctionne avec les clients MCP officiels (SDK TypeScript et Python, MCP Inspector). En attendant un correctif, utilisez Claude Desktop ou Claude Code.

<details>
<summary><b>Hébergement permanent (Render)</b></summary>

1. Forkez ce dépôt, puis sur [render.com](https://render.com) : **New → Blueprint** et choisissez votre fork (`render.yaml` configure tout).
2. Renseignez `SMARTOF_BASE_URL` et `SMARTOF_API_KEY`. `SMARTOF_MCP_TOKEN` est généré automatiquement : copiez-le depuis l'onglet **Environment**.
3. Adresse du connecteur : `https://<votre-service>.onrender.com/<SMARTOF_MCP_TOKEN>/mcp`.

L'offre gratuite met le service en veille après 15 min d'inactivité : le premier appel peut prendre une trentaine de secondes.
</details>

## Configuration de référence

Les variables d'environnement ont priorité sur les réglages enregistrés.

| Variable | Défaut | Description |
|---|---|---|
| `SMARTOF_BASE_URL` | — | URL d'API de l'instance. `https://` obligatoire, sans identifiants. |
| `SMARTOF_API_KEY` | — | Clé `smk_` + 43 caractères. Un jeton JWT Firebase est accepté mais expire au bout d'une heure : déconseillé. |
| `SMARTOF_ALLOW_WRITE` | `false` | `true` active les outils d'écriture. |
| `SMARTOF_TRANSPORT` | `stdio` | `http` pour le mode web. |
| `SMARTOF_MCP_TOKEN` | — | Mode web : code secret de l'adresse (24 caractères min., `openssl rand -hex 24`). |
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Mode web : port et interface d'écoute (`0.0.0.0` pour un hébergement). |
| `SMARTOF_MCP_HOME` | `~/.smartof-mcp` | Dossier des réglages. |

## Dépannage

| Symptôme | Cause probable | Solution |
|---|---|---|
| `npx : command not found` | Node.js absent. | Installez Node.js LTS depuis [nodejs.org](https://nodejs.org), puis rouvrez le terminal. |
| « adresse de l'interface SmartOF » | URL `…smartof.app` saisie. | Demandez à SmartOF l'URL d'API (`…cloudfunctions.net/external/api`). |
| `401` | Clé invalide ou révoquée. | Nouvelle clé dans SmartOF, puis `setup`. |
| `403` | API REST v2 non activée, ou clé sans rôle `api`. | Vérifiez *Paramètres de l'OF → Intégrations*. |
| `404` | Collection, identifiant ou référence `*Uid` inconnus. | Demandez à Claude de vérifier avec `lister_endpoints` ou `lire_collection`. |
| `400` | Corps non conforme (clé inconnue, format de date…). | `decrire_endpoint` donne le schéma exact ; dates en ISO 8601 avec fuseau. |
| `409` | Suppression bloquée : l'élément est encore référencé. | Traitez les références listées, ou archivez (`archived: true`). |
| `429` | Trop de requêtes. | Patientez quelques secondes. |
| Outils absents dans Claude | Claude ouvert avant l'installation. | Redémarrage complet de Claude Desktop, ou nouvelle session Claude Code. |

## Développement

```bash
git clone https://github.com/ohvignas/smartof-mcp.git && cd smartof-mcp
npm ci
npm test
```

```
server.js                    point d'entrée : commandes, mode stdio ou web
src/client.js                client HTTP SmartOF (auth, délai 30 s, limite 5 Mo, erreurs en français, clé masquée)
src/config.js                validation de la configuration
src/tools.js                 outils MCP
src/catalogue.js / .json     catalogue des 87 endpoints, généré depuis la documentation officielle
src/http.js                  transport Streamable HTTP (sessions, code secret, limites)
src/cli.js, store.js         commandes et stockage des réglages
src/installer.js             branchement automatique dans Claude Desktop et Claude Code
scripts/generer-catalogue.py régénère le catalogue quand l'API évolue
```

Mettre à jour le catalogue après une évolution de l'API :

```bash
python3 scripts/generer-catalogue.py https://docs-illith.web.app && npm test
```

Inspecter le serveur avec l'[MCP Inspector](https://github.com/modelcontextprotocol/inspector) :

```bash
npx @modelcontextprotocol/inspector npx -y github:ohvignas/smartof-mcp
```

## Licence

[MIT](LICENSE) © 2026 Antoine Vigneau
