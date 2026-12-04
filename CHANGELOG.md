# Changelog

## 0.5.2 — 2026-12-04
- Publié sur npm : installation avec `npx -y smartof-mcp install` (l'installeur épingle `smartof-mcp@<version>`).

## 0.5.1 — 2026-12-04
- `install` enregistre le chemin stable de `npx` (trouvé dans le PATH) au lieu du chemin versionné de Node : le connecteur continue de marcher après une mise à jour de Node (Homebrew, nvm…).

## 0.5.0 — 2026-12-04

### Ajouté
- Commande `install` : accès SmartOF vérifié, puis branchement automatique dans Claude Desktop et Claude Code. Commande `uninstall`.
- `setup` teste la clé par un vrai appel avant d'enregistrer, et détecte l'URL de l'interface saisie à la place de l'URL d'API.
- `SECURITY.md`, `CHANGELOG.md`, README entièrement réécrit.

### Sécurité (audit)
- Tous les outils, y compris `creer_element`, `modifier_element`, `supprimer_element` et `lire_collection`, sont vérifiés contre le catalogue officiel (méthode + chemin).
- Réponses SmartOF limitées à 5 Mo ; `limit` plafonné à 100 sur les appels génériques.
- Mode web : 50 sessions au plus, expiration après 30 min d'inactivité, délais contre les connexions lentes, écoute sur `127.0.0.1` par défaut.
- `stop`/`status` vérifient que le PID enregistré est bien le connecteur avant d'agir.
- `cloudflared` lancé avec un environnement minimal (ni clé ni code secret).
- Réglages écrits de façon atomique en `600` ; journaux en `600`.
- zod 4.6.7 (corrige une vulnérabilité de déni de service), dépendances figées, `npm-shrinkwrap.json`.

## 0.4.0
- Couverture complète de l'API SmartOF v2 (87 endpoints) : `lister_endpoints`, `decrire_endpoint`, `appel_api_lecture`, `appel_api_ecriture`.
- `lire_element` corrigé (l'API n'a pas de lecture directe par identifiant).

## 0.3.x
- Commandes `setup`, `start`, `stop`, `status`, `reset` ; mode web avec tunnel Cloudflare ; sessions MCP.
