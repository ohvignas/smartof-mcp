# Connecteur MCP SmartOF — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Un serveur MCP open source qui expose l'API REST v2 SmartOF à Claude, installable par n'importe quel organisme de formation depuis un dépôt GitHub public `ohvignas/smartof-mcp`.

**Architecture:** Serveur MCP en transport stdio, lancé localement par Claude (Desktop / Code) via `npx github:ohvignas/smartof-mcp`. Chaque utilisateur fournit sa propre URL d'instance et sa clé `smk_…` en variables d'environnement : aucun serveur hébergé, aucune clé partagée. Trois modules : client HTTP, enregistrement des outils, point d'entrée.

**Tech Stack:** Node.js ≥ 20 (ESM, JavaScript sans build), `@modelcontextprotocol/sdk` ^1.17, `zod` ^3.25, tests `node:test`, CI GitHub Actions.

**Spec:** Pas de document séparé. Sources : https://smartof-developers.web.app/ (démarrage rapide, référence v2) et les décisions de la conversation ci-dessous.

## Global Constraints

- Auth : en-tête exact `Authorization: Bearer <clé>` (un espace, pas d'espace final). Clé canonique : `smk_` + 43 caractères base64url.
- URL de base : `https://europe-west3-<instance>.cloudfunctions.net/external/api` ; chemins `/v2/...` relatifs.
- Listes génériques `GET /v2/{collection}` → `{ data, pageInfo: { nextCursor, hasMore, limit } }`. `GET /v2/sessions_ouvertes` et `GET /v2/demandes_inscription` non paginés.
- Variables : `SMARTOF_BASE_URL`, `SMARTOF_API_KEY`, `SMARTOF_ALLOW_WRITE` (`true` pour activer l'écriture ; défaut lecture seule).
- La clé ne doit jamais apparaître dans un message d'erreur, un log ou une réponse d'outil.
- Textes (outils, erreurs, README) en français.
- Licence MIT. Dépôt public `github.com/ohvignas/smartof-mcp`.
- Hors périmètre (YAGNI) : serveur HTTP hébergé, OAuth, parcours JWT Firebase, publication npm.

## Review Focus

1. Clé invalide/révoquée (401) → message clair en français, sans la clé. Test : Task 1 `erreur 401 lisible et sans clé`.
2. Réponse d'erreur non JSON (page HTML 502 de Cloud Functions) → pas de crash de parsing, message tronqué à 500 caractères. Test : Task 1 `corps non JSON`.
3. Nom de collection ou id piégé (`../admin`, `a/b`) → collection refusée par la validation, id encodé. Test : Task 2 `collection invalide refusée`, `id encodé`.
4. Réponse énorme qui sature le contexte de Claude → texte d'outil tronqué à 50 000 caractères avec mention de la troncature. Test : Task 2 `réponse tronquée`.
5. `SMARTOF_BASE_URL` avec `/` final ou sans `https://` → normalisé / refusé au démarrage avec un message clair. Test : Task 3 `config invalide`.

---

## Équipe

| Rôle | Agent | Tâches |
|---|---|---|
| Implémenteur | `agents-rapides:chantier` (un neuf par tâche) | 1 à 4 |
| Relecteur par tâche | `feature-dev:code-reviewer` | après chaque tâche |
| Relecteur final + sécurité | `caveman:cavecrew-reviewer` puis `/security-review` | avant Task 5 |
| Publication | session principale (besoin de l'utilisateur pour `gh auth login`) | 5 |

## File Structure

```
smartof-mcp/
├── src/client.js        # createClient(config) → api(path, opts) ; erreurs ; pas de clé dans les messages
├── src/tools.js         # registerTools(server, api, { allowWrite }) ; schémas zod ; troncature
├── src/config.js        # loadConfig(env) → { baseUrl, apiKey, allowWrite } ; validation
├── server.js            # bin : loadConfig + McpServer + StdioServerTransport
├── test/client.test.js
├── test/tools.test.js
├── test/config.test.js
├── .github/workflows/ci.yml
├── README.md  LICENSE  .gitignore  .env.example  package.json
```

L'actuel `server.js` monolithique (déjà écrit, testé à la main : 5 outils listés) est découpé dans ces trois modules.

---

### Task 1: Client HTTP

**Files:** Create `src/client.js`, `test/client.test.js`. Modify `package.json` (`"test": "node --test"`, `"engines": {"node": ">=20"}`, `"files": ["server.js","src"]`).

**Interfaces:**
- Produces: `createClient({ baseUrl, apiKey, fetchImpl = fetch }) → api(path: string, { method='GET', query?: object, body?: object }) → Promise<any>`. Lève `SmartofError` (`{ status: number, message: string }`).
- Mapping messages : 400, 401, 403, 404, 429 repris du `server.js` actuel ; autres → `"erreur"`.

- [ ] **Step 1: Tests (fetch simulé)**
  - `envoie Bearer et Accept` : l'appel reçoit `Authorization: "Bearer smk_x"`, URL `${baseUrl}/v2/apprenants?limit=2`.
  - `ignore les query vides` : `{limit:2, cursor:undefined, sort:""}` → seul `limit=2`.
  - `erreur 401 lisible et sans clé` : réponse 401 → `SmartofError.status === 401`, message contient `révoquée`, ne contient pas `smk_x`.
  - `corps non JSON` : 502 avec `<html>` de 2 000 caractères → message ≤ 700 caractères, pas d'exception de parsing.
  - `corps JSON en succès` : 200 `{"data":[]}` → renvoie l'objet ; 204 vide → `null`.
- [ ] **Step 2:** `node --test test/client.test.js` → FAIL (module absent).
- [ ] **Step 3:** Implémenter en reprenant `api()` du `server.js` actuel, avec `fetchImpl` injectable et suppression de toute occurrence de la clé dans le message.
- [ ] **Step 4:** `node --test test/client.test.js` → PASS.
- [ ] **Step 5:** `git commit -m "feat: client HTTP SmartOF v2"`

### Task 2: Outils MCP

**Files:** Create `src/tools.js`, `test/tools.test.js`.

**Interfaces:**
- Consumes: `api` de Task 1.
- Produces: `registerTools(server: McpServer, api, { allowWrite: boolean }) → void`. Constante `MAX_CHARS = 50000`.
- Outils lecture : `lister_apprenants`, `lire_collection`, `lire_element`, `lister_sessions_ouvertes`, `lister_demandes_inscription`. Écriture (si `allowWrite`) : `creer_element`, `modifier_element`, `supprimer_element`. Paramètres identiques au `server.js` actuel ; collection `^[a-z0-9_]+$`, `limit` 1–100 défaut 20.
- Annotations MCP : lecture `readOnlyHint: true` ; `supprimer_element` `destructiveHint: true`.

- [ ] **Step 1: Tests** via `Client` + `InMemoryTransport.createLinkedPair()` du SDK, `api` simulé :
  - `lecture seule par défaut` : `tools/list` → exactement les 5 noms de lecture.
  - `écriture activée` : `allowWrite:true` → 8 outils.
  - `pagination` : `lister_apprenants {limit:5, cursor:"c1"}` → `api` appelé avec `/v2/apprenants` et `query` `{limit:5, cursor:"c1"}` ; le texte renvoyé contient `nextCursor`.
  - `collection invalide refusée` : `lire_collection {collection:"../admin"}` → erreur de validation, `api` jamais appelé.
  - `id encodé` : `lire_element {collection:"apprenants", id:"a/b"}` → chemin `/v2/apprenants/a%2Fb`.
  - `erreur API` : `api` lève `SmartofError(401, …)` → résultat `isError: true` avec le message.
  - `réponse tronquée` : `api` renvoie 200 000 caractères → texte ≤ 50 000 + 200, se termine par `[réponse tronquée : réduire limit ou utiliser fields]`.
- [ ] **Step 2:** `node --test test/tools.test.js` → FAIL.
- [ ] **Step 3:** Implémenter en déplaçant les `server.tool(...)` du `server.js` actuel, avec troncature dans `ok()`.
- [ ] **Step 4:** `node --test` → PASS.
- [ ] **Step 5:** `git commit -m "feat: outils MCP lecture et écriture"`

### Task 3: Configuration et point d'entrée

**Files:** Create `src/config.js`, `test/config.test.js`. Modify `server.js` (ne garde que l'assemblage).

**Interfaces:**
- Produces: `loadConfig(env) → { baseUrl: string, apiKey: string, allowWrite: boolean }` ; lève `Error` au message français.

- [ ] **Step 1: Tests**
  - `config valide` : `/` final retiré ; `allowWrite` vrai seulement pour `"true"`.
  - `config invalide` : URL absente, URL sans `https://`, clé absente → erreur nommant la variable.
  - `clé non canonique` : clé qui ne matche pas `^smk_[A-Za-z0-9_-]{43}$` et ne ressemble pas à un JWT (`eyJ`) → erreur `SMARTOF_API_KEY`.
- [ ] **Step 2:** `node --test test/config.test.js` → FAIL.
- [ ] **Step 3:** Implémenter ; `server.js` : `loadConfig(process.env)` (en cas d'erreur : `console.error` + `exit(1)`), `createClient`, `registerTools`, `connect(StdioServerTransport)`.
- [ ] **Step 4:** `node --test` → PASS, puis test fumée : envoi `initialize` + `tools/list` sur stdin avec une fausse config → 5 outils listés.
- [ ] **Step 5:** `git commit -m "feat: configuration validée et point d'entrée"`

### Task 4: Documentation, licence, CI

**Files:** Create `README.md`, `LICENSE` (MIT, « Antoine Vigneau », 2026), `.gitignore` (`node_modules/`, `.env`, `*.log`), `.github/workflows/ci.yml`. Keep `.env.example`.

- [ ] **Step 1: README (français)**, sections : présentation ; prérequis (Node ≥ 20, clé `smk_` créée dans *Paramètres de l'OF → Intégrations → API REST v2*, URL d'instance fournie par SmartOF) ; installation Claude Desktop (bloc `claude_desktop_config.json` avec `"command":"npx","args":["-y","github:ohvignas/smartof-mcp"]` et `env`) ; installation Claude Code (`claude mcp add smartof -e SMARTOF_BASE_URL=… -e SMARTOF_API_KEY=… -- npx -y github:ohvignas/smartof-mcp`) ; tableau des outils ; activer l'écriture ; sécurité (clé personnelle, jamais commitée, révocation) ; dépannage 400/401/403/404 ; mention « projet indépendant, non affilié à SmartOF ».
- [ ] **Step 2: CI** : `on: [push, pull_request]`, matrice Node 20 et 22, `npm ci && npm test`.
- [ ] **Step 3:** Vérifier `npm pack --dry-run` : seuls `server.js`, `src/`, `package.json`, `README.md`, `LICENSE`.
- [ ] **Step 4:** `git commit -m "docs: README, licence MIT et CI"`

### Revue finale (équipe)

- [ ] `feature-dev:code-reviewer` sur toute la branche ; corriger les points bloquants.
- [ ] `/security-review` : aucune fuite de clé, pas d'injection de chemin.
- [ ] Scan de secrets : `git grep -nE 'smk_[A-Za-z0-9_-]{43}|eyJhbGci'` → aucun résultat hors tests factices.

### Task 5: Publication GitHub publique

- [ ] **Step 1 (utilisateur) :** `gh auth login` (le jeton actuel de `ohvignas` est invalide).
- [ ] **Step 2 :** confirmer avec l'utilisateur la publication publique (action visible par tous).
- [ ] **Step 3 :** `gh repo create ohvignas/smartof-mcp --public --source . --push --description "Connecteur MCP pour l'API SmartOF (organismes de formation)"`.
- [ ] **Step 4 :** vérifier la CI verte (`gh run list`) et l'installation : `npx -y github:ohvignas/smartof-mcp` démarre avec une fausse config.
- [ ] **Step 5 :** ajouter les topics `mcp`, `smartof`, `model-context-protocol`, `organisme-de-formation`.
