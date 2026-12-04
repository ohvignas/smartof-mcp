// Réglages enregistrés sur la machine : ~/.smartof-mcp/ (dossier 700, fichiers 600).
import { mkdirSync, readFileSync, writeFileSync, existsSync, chmodSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function dossier(env = process.env) {
  return env.SMARTOF_MCP_HOME || join(homedir(), ".smartof-mcp");
}

const fichier = (nom, env) => join(dossier(env), nom);

function lire(nom, env) {
  const p = fichier(nom, env);
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; }
}

function ecrire(nom, donnees, env) {
  const d = dossier(env);
  mkdirSync(d, { recursive: true, mode: 0o700 });
  chmodSync(d, 0o700);
  const p = fichier(nom, env);
  writeFileSync(p, JSON.stringify(donnees, null, 2) + "\n", { mode: 0o600 });
  chmodSync(p, 0o600);
}

/** { baseUrl, apiKey, token, port, allowWrite } ou null */
export const lireReglages = (env) => lire("config.json", env);
export const ecrireReglages = (r, env) => ecrire("config.json", r, env);

/** { serverPid, tunnelPid, url } ou null */
export const lireEtat = (env) => lire("state.json", env);
export const ecrireEtat = (e, env) => ecrire("state.json", e, env);
export const effacerEtat = (env) => rmSync(fichier("state.json", env), { force: true });
export const effacerReglages = (env) => rmSync(fichier("config.json", env), { force: true });
export const cheminLog = (nom, env) => fichier(nom, env);

/** Variables d'environnement équivalentes aux réglages (l'environnement réel reste prioritaire). */
export function reglagesEnEnv(r) {
  if (!r) return {};
  const e = {};
  if (r.baseUrl) e.SMARTOF_BASE_URL = r.baseUrl;
  if (r.apiKey) e.SMARTOF_API_KEY = r.apiKey;
  if (r.token) e.SMARTOF_MCP_TOKEN = r.token;
  if (r.port) e.PORT = String(r.port);
  if (r.allowWrite) e.SMARTOF_ALLOW_WRITE = "true";
  return e;
}

/** Affichage sûr d'une clé : jamais en clair. */
export const masquer = (cle) => (cle ? `${cle.slice(0, 4)}…${cle.slice(-4)}` : "(aucune)");
