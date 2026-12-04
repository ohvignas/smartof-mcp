# SmartOF MCP

Connecteur [MCP](https://modelcontextprotocol.io) pour l'API REST v2 de SmartOF. Il permet à Claude (Claude Desktop, Claude Code…) de consulter, et si vous l'autorisez de modifier, les données de votre organisme de formation : apprenants, sessions, inscriptions, émargements, factures, etc.

> Projet indépendant, non affilié à SmartOF.

Par défaut, le connecteur est en **lecture seule** : Claude peut consulter vos données mais ne peut rien créer, modifier ni supprimer.

## Démarrage rapide : un lien pour claude.ai depuis votre ordinateur

Deux commandes suffisent. Il faut [Node.js](https://nodejs.org) 20 ou plus et, pour le lien public, `cloudflared` (Mac : `brew install cloudflared`, Windows : `winget install Cloudflare.cloudflared`).

**1. Installer et enregistrer vos accès (une seule fois)**

```bash
npx -y github:ohvignas/smartof-mcp setup
```

L'assistant demande l'URL de votre instance et votre clé `smk_…`. **La clé ne s'affiche pas pendant la saisie** (des `*` apparaissent) et n'est jamais réaffichée en clair. Elle est enregistrée dans `~/.smartof-mcp/config.json`, lisible par vous seul.

**2. Allumer le connecteur**

```bash
npx -y github:ohvignas/smartof-mcp start
```

La commande lance le connecteur et un tunnel Cloudflare en arrière-plan, puis affiche le lien à coller dans **claude.ai → Paramètres → Connecteurs → Ajouter un connecteur personnalisé**.

| Commande | Effet |
|---|---|
| `npx -y github:ohvignas/smartof-mcp start` | allume le connecteur et affiche le lien |
| `npx -y github:ohvignas/smartof-mcp stop` | l'éteint |
| `npx -y github:ohvignas/smartof-mcp status` | affiche l'état et le lien |
| `npx -y github:ohvignas/smartof-mcp setup` | modifie l'URL, la clé ou l'écriture |
| `npx -y github:ohvignas/smartof-mcp reset` | éteint et efface la clé de l'ordinateur |

Bon à savoir :
- Le lien ne fonctionne que tant que votre ordinateur est allumé et le connecteur lancé.
- Le lien **change à chaque `start`** : mettez à jour le connecteur dans claude.ai après un redémarrage.
- **Le lien donne accès à vos données SmartOF** : ne le partagez pas. En cas de doute, `stop` puis `start` en génère un nouveau ; `reset` puis `setup` change aussi le code secret.
- Juste après `start`, le lien peut mettre quelques dizaines de secondes à répondre.

Si vous utilisez seulement Claude Desktop ou Claude Code sur ce même ordinateur, aucun lien n'est nécessaire : après `setup`, ajoutez simplement le connecteur sans variables d'environnement (voir ci-dessous), il lit les réglages enregistrés.

## Prérequis

- **Node.js 20 ou plus récent** ([nodejs.org](https://nodejs.org)).
- **Une clé d'API SmartOF** commençant par `smk_`, à créer dans SmartOF : *Paramètres de l'OF → Intégrations → API REST v2*.
- **L'URL de votre instance SmartOF**, fournie par SmartOF. Elle doit commencer par `https://`.

## Installation dans Claude Desktop

Ouvrez le fichier de configuration de Claude Desktop (menu *Paramètres → Développeur → Modifier la configuration*), puis ajoutez le bloc `smartof` :

```json
{
  "mcpServers": {
    "smartof": {
      "command": "npx",
      "args": ["-y", "github:ohvignas/smartof-mcp"],
      "env": {
        "SMARTOF_BASE_URL": "https://europe-west3-votre-instance.cloudfunctions.net/external/api",
        "SMARTOF_API_KEY": "smk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
      }
    }
  }
}
```

Remplacez l'URL et la clé par les vôtres, enregistrez, puis redémarrez Claude Desktop.

## Installation dans Claude Code

```bash
claude mcp add smartof \
  -e SMARTOF_BASE_URL=https://europe-west3-votre-instance.cloudfunctions.net/external/api \
  -e SMARTOF_API_KEY=smk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx \
  -- npx -y github:ohvignas/smartof-mcp
```

## Configuration

| Variable | Obligatoire | Description |
|---|---|---|
| `SMARTOF_BASE_URL` | oui | URL de votre instance. `https://` obligatoire, sans identifiant ni mot de passe dans l'URL. |
| `SMARTOF_API_KEY` | oui | Clé `smk_` suivie de 43 caractères. Un jeton JWT Firebase (3 segments) est aussi accepté, mais il expire au bout d'1 heure : **déconseillé**, préférez toujours une clé `smk_`. |
| `SMARTOF_ALLOW_WRITE` | non | `true` pour activer la création, la modification et la suppression. Toute autre valeur (ou absence) : lecture seule. |

Un exemple de fichier `.env` est fourni dans `.env.example`.

## Outils disponibles

### Lecture (toujours actifs)

| Outil | Rôle | Paramètres |
|---|---|---|
| `lister_apprenants` | Liste les apprenants, page par page. | `limit` (1 à 100, 20 par défaut), `cursor`, `filtres`, `sort`, `fields` |
| `lire_collection` | Lit n'importe quelle collection (apprenants, sessions, emargements, factures…). | `collection`, puis les mêmes paramètres que ci-dessus |
| `lire_element` | Lit un élément précis grâce à son identifiant (filtre sur `apprenantUid`, `factureUid`…, car l'API n'a pas de lecture directe par id). | `collection`, `id` |
| `lister_endpoints` | Liste les 87 endpoints de l'API SmartOF v2, avec recherche par mot-clé. | `recherche` |
| `decrire_endpoint` | Documentation d'un endpoint : champs filtrables, triables, projetables et schéma exact du corps à envoyer. | `methode`, `chemin` |
| `appel_api_lecture` | Appelle n'importe quel endpoint GET documenté (réglages, questionnaires d'une session, workflow, images…). | `chemin`, `query` |
| `lister_sessions_ouvertes` | Sessions ouvertes à l'inscription. | aucun |
| `lister_demandes_inscription` | Demandes d'inscription en cours. | aucun |

Pour parcourir une longue liste, Claude réutilise la valeur `pageInfo.nextCursor` de la page précédente comme `cursor`. Les filtres s'écrivent `filter[champ][opérateur]` (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `any`, `in`, `contains`), par exemple `{"filter[meta.nom][contains]": "dupont"}`. Les réponses très volumineuses sont tronquées : demandez moins d'éléments (`limit`) ou seulement certains champs (`fields`).

### Écriture (uniquement avec `SMARTOF_ALLOW_WRITE=true`)

| Outil | Rôle | Paramètres |
|---|---|---|
| `creer_element` | Crée un élément dans une collection. | `collection`, `donnees` |
| `modifier_element` | Modifie partiellement un élément. | `collection`, `id`, `donnees` |
| `supprimer_element` | Supprime un élément. **Irréversible.** | `collection`, `id` |
| `appel_api_ecriture` | Appelle n'importe quel endpoint d'écriture documenté : brouillons de factures, duplication de session, rattachement d'apprenants à un commanditaire, inscriptions, questionnaires… | `methode`, `chemin`, `corps`, `query` |

Les appels génériques sont vérifiés contre le catalogue de l'API (`src/catalogue.json`) : un chemin ou une méthode non documentés sont refusés sans appeler SmartOF. Pour régénérer ce catalogue après une évolution de l'API : `python3 scripts/generer-catalogue.py`.

> Les factures définitives sont en lecture seule dans l'API : on crée un **brouillon** (`/v2/factures_brouillons`), puis on l'émet dans SmartOF.

## Activer l'écriture

Ajoutez `SMARTOF_ALLOW_WRITE` dans le bloc `env` (Claude Desktop) :

```json
"env": {
  "SMARTOF_BASE_URL": "https://europe-west3-votre-instance.cloudfunctions.net/external/api",
  "SMARTOF_API_KEY": "smk_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
  "SMARTOF_ALLOW_WRITE": "true"
}
```

Ou, avec Claude Code, ajoutez `-e SMARTOF_ALLOW_WRITE=true` à la commande `claude mcp add`. Redémarrez ensuite Claude. N'activez l'écriture que si vous en avez besoin, et relisez ce que Claude s'apprête à modifier ou supprimer.

## Sécurité

- La clé d'API est **personnelle** : ne la partagez pas, ne l'envoyez pas par e-mail ou messagerie.
- Ne la **commitez jamais** dans un dépôt Git ; le fichier `.env` est ignoré par `.gitignore`.
- Le connecteur ne l'affiche jamais dans ses messages d'erreur.
- Si la clé est exposée ou perdue, **révoquez-la** dans SmartOF (*Paramètres de l'OF → Intégrations*) et créez-en une nouvelle.
- Les données de vos apprenants sont personnelles (RGPD) : gardez le mode lecture seule tant que vous n'avez pas besoin d'écrire.

## Dépannage

Les messages d'erreur sont affichés tels quels par Claude.

| Code | Signification | Que faire |
|---|---|---|
| **400** | Requête invalide (paramètres ou en-tête mal formés). | Vérifiez les filtres, le tri et les champs demandés. |
| **401** | Clé invalide, inconnue ou révoquée. | Créez une nouvelle clé dans *Paramètres de l'OF → Intégrations* et mettez à jour la configuration. |
| **403** | Accès refusé : rôle « api » manquant ou fonctionnalité désactivée. | Vérifiez que l'API REST v2 est activée pour votre OF et que la clé a le rôle `api`. |
| **404** | Ressource introuvable. | Vérifiez le nom de la collection (en minuscules, ex. `apprenants`) et l'identifiant. |
| **429** | Trop de requêtes. | Patientez un instant et réessayez. |

Le serveur refuse de démarrer si la configuration est incorrecte : URL non `https://`, URL contenant des identifiants, ou clé au mauvais format. Le message indique alors ce qu'il faut corriger.

## Développement

```bash
npm ci
npm test
```

## Licence

[MIT](LICENSE) © 2026 Antoine Vigneau

## Mode web : un lien `/mcp` pour les connecteurs claude.ai

Les **Connecteurs** de claude.ai (web et mobile) ont besoin d'une adresse `https://` publique. Le serveur peut fonctionner en mode web :

| Variable | Rôle |
|---|---|
| `SMARTOF_TRANSPORT=http` | active le mode web |
| `SMARTOF_MCP_TOKEN` | code secret d'au moins 24 caractères, placé dans l'adresse (`openssl rand -hex 24`) |
| `PORT` | port d'écoute (3000 par défaut) |

L'adresse du connecteur est alors : `https://<votre-hôte>/<SMARTOF_MCP_TOKEN>/mcp`.

> ⚠️ **Le code secret est un mot de passe.** Toute personne qui possède le lien lit les données SmartOF de votre organisme. Ne le partagez pas, laissez l'écriture désactivée, et changez le code (puis redéployez) si le lien a fuité.

### En local

```bash
SMARTOF_TRANSPORT=http SMARTOF_MCP_TOKEN=$(openssl rand -hex 24) \
SMARTOF_BASE_URL=https://europe-west3-<votre-instance>.cloudfunctions.net/external/api \
SMARTOF_API_KEY=smk_... npx -y github:ohvignas/smartof-mcp
```

Adresse : `http://localhost:3000/<code>/mcp`. Elle fonctionne avec les clients MCP de votre machine, **pas avec claude.ai**, qui ne peut pas joindre votre ordinateur.

### Hébergé sur Render (gratuit)

1. Forkez ce dépôt, puis sur [render.com](https://render.com) : **New → Blueprint** et choisissez votre fork (le fichier `render.yaml` configure tout).
2. Renseignez `SMARTOF_BASE_URL` et `SMARTOF_API_KEY`. `SMARTOF_MCP_TOKEN` est généré automatiquement : copiez-le depuis l'onglet **Environment**.
3. Dans claude.ai : **Paramètres → Connecteurs → Ajouter un connecteur personnalisé**, adresse `https://<votre-service>.onrender.com/<SMARTOF_MCP_TOKEN>/mcp`.

L'offre gratuite de Render met le service en veille après 15 minutes d'inactivité : le premier appel peut prendre une trentaine de secondes.
