# Politique de sécurité

## Signaler une vulnérabilité

Merci de **ne pas ouvrir d'issue publique** pour une faille de sécurité.

Utilisez le signalement privé de GitHub : onglet **Security → Report a vulnerability** du dépôt
([lien direct](https://github.com/ohvignas/smartof-mcp/security/advisories/new)).

Indiquez la version concernée, les étapes pour reproduire et l'impact estimé. Vous recevrez une
première réponse sous 7 jours.

## Versions maintenues

Seule la dernière version publiée reçoit des correctifs de sécurité.

## Périmètre

Ce projet est un client de l'API SmartOF. Les failles de l'API ou de la plateforme SmartOF
elles-mêmes doivent être signalées directement à SmartOF.

## Si votre clé d'API a fuité

1. Révoquez-la immédiatement dans SmartOF : *Paramètres de l'OF → Intégrations*.
2. Créez-en une nouvelle et relancez `npx -y github:ohvignas/smartof-mcp setup`.
3. En mode web, régénérez aussi le code secret de l'adresse (`reset` puis `setup`).
