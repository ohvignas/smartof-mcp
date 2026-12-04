// Commandes : setup, start, stop, status, url, reset.
import { spawn, spawnSync } from "node:child_process";
import { openSync, readFileSync, existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { loadConfig } from "./config.js";
import {
  dossier, lireReglages, ecrireReglages, lireEtat, ecrireEtat, effacerEtat,
  effacerReglages, cheminLog, reglagesEnEnv, masquer,
} from "./store.js";

const SERVEUR = fileURLToPath(new URL("../server.js", import.meta.url));
const dire = (t = "") => process.stdout.write(t + "\n");

// Un seul lecteur pour toutes les questions (sinon les lignes déjà lues sont perdues).
let rl = null;
let masque = false;
const lignes = [];
const attentes = [];

function lecteur() {
  if (rl) return rl;
  const tty = !!process.stdin.isTTY;
  rl = createInterface({ input: process.stdin, output: process.stdout, terminal: tty });
  const ecrire = rl._writeToOutput.bind(rl);
  rl._writeToOutput = (s) => {
    if (!masque) return ecrire(s);
    if (s === "\r\n" || s === "\n") return rl.output.write("\n");
    // Réaffichage complet de la ligne : garder la question, masquer la saisie.
    const p = rl.getPrompt();
    const i = s.indexOf(p);
    if (i !== -1 && s.includes(rl.line, i + p.length)) {
      const debut = i + p.length;
      return ecrire(s.slice(0, debut) + "*".repeat(rl.line.length) + s.slice(debut + rl.line.length));
    }
    rl.output.write("*".repeat([...s].length));
  };
  rl.on("line", (l) => { const a = attentes.shift(); a ? a(l) : lignes.push(l); });
  rl.on("close", () => { while (attentes.length) attentes.shift()(""); });
  return rl;
}

function question(texte, { cache = false } = {}) {
  const r = lecteur();
  // setPrompt/prompt : readline réaffiche lui-même la question (sinon elle est effacée et remplacée par « > »).
  r.setPrompt(texte);
  r.prompt();
  masque = cache && !!process.stdin.isTTY;
  return new Promise((resolve) => {
    const fin = (l) => {
      masque = false;
      if (!process.stdin.isTTY) process.stdout.write("\n");
      resolve(l.trim());
    };
    lignes.length ? fin(lignes.shift()) : attentes.push(fin);
    r.resume();
  });
}

const fermerLecteur = () => { if (rl) { rl.close(); rl = null; } };

const vivant = (pid) => { if (!pid) return false; try { process.kill(pid, 0); return true; } catch { return false; } };
const lienConnecteur = (url, token) => `${url}/${token}/mcp`;

async function setup() {
  const actuel = lireReglages() || {};
  dire("Configuration du connecteur SmartOF. Les réglages sont enregistrés dans " + dossier() + " (lisibles par vous seul).");
  dire("");
  const baseUrl = (await question(`URL de votre instance SmartOF${actuel.baseUrl ? ` [${actuel.baseUrl}]` : ""} : `)) || actuel.baseUrl || "";
  let apiKey = await question(`Clé API smk_… (la saisie reste masquée)${actuel.apiKey ? ` [actuelle ${masquer(actuel.apiKey)}, Entrée pour la garder]` : ""} : `, { cache: true });
  if (!apiKey) apiKey = actuel.apiKey || "";
  const ecriture = (await question(`Autoriser l'écriture (créer, modifier, supprimer) ? o/N${actuel.allowWrite ? " [oui]" : ""} : `)).toLowerCase();
  const allowWrite = ecriture ? ecriture.startsWith("o") || ecriture.startsWith("y") : !!actuel.allowWrite;
  fermerLecteur();

  const r = { baseUrl, apiKey, allowWrite, token: actuel.token || randomBytes(24).toString("hex"), port: actuel.port || 3000 };
  try {
    loadConfig(reglagesEnEnv(r));
  } catch (e) {
    dire("❌ " + e.message.split(apiKey).join("[clé masquée]"));
    process.exitCode = 1;
    return;
  }
  ecrireReglages(r);
  dire("");
  dire(`✅ Réglages enregistrés (clé ${masquer(apiKey)}, écriture ${allowWrite ? "activée" : "désactivée"}).`);
  dire("Lancez maintenant : npx -y github:ohvignas/smartof-mcp start");
}

function attendreUrlTunnel(log, delaiMs = 45000) {
  const fin = Date.now() + delaiMs;
  return new Promise((resolve) => {
    const tic = () => {
      const texte = existsSync(log) ? readFileSync(log, "utf8") : "";
      const m = texte.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m) return resolve(m[0]);
      if (Date.now() > fin) return resolve(null);
      setTimeout(tic, 500);
    };
    tic();
  });
}

function attendreServeur(port, delaiMs = 15000) {
  const fin = Date.now() + delaiMs;
  return new Promise((resolve) => {
    const tic = async () => {
      try { if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return resolve(true); } catch {}
      if (Date.now() > fin) return resolve(false);
      setTimeout(tic, 300);
    };
    tic();
  });
}

async function start({ sansTunnel = false } = {}) {
  const r = lireReglages();
  if (!r) { dire("Aucun réglage. Lancez d'abord : npx -y github:ohvignas/smartof-mcp setup"); process.exitCode = 1; return; }
  const etat = lireEtat() || {};
  if (vivant(etat.serverPid)) {
    dire("Le connecteur tourne déjà.");
    return afficherLien(etat, r);
  }

  const logServeur = openSync(cheminLog("serveur.log"), "a");
  const serveur = spawn(process.execPath, [SERVEUR], {
    detached: true,
    stdio: ["ignore", logServeur, logServeur],
    env: { ...process.env, SMARTOF_TRANSPORT: "http", HOST: "127.0.0.1" },
  });
  serveur.unref();
  if (!(await attendreServeur(r.port))) {
    dire(`❌ Le serveur n'a pas démarré. Détails : ${cheminLog("serveur.log")}`);
    try { process.kill(serveur.pid); } catch {}
    process.exitCode = 1;
    return;
  }

  let tunnelPid = null, url = null;
  if (!sansTunnel) {
    if (spawnSync("cloudflared", ["--version"], { stdio: "ignore" }).status !== 0) {
      dire("⚠️  cloudflared n'est pas installé : le lien public pour claude.ai n'est pas disponible.");
      dire("    Installez-le avec : brew install cloudflared   puis relancez start.");
    } else {
      const logTunnel = cheminLog("tunnel.log");
      const fd = openSync(logTunnel, "w");
      const tunnel = spawn("cloudflared", ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${r.port}`], {
        detached: true, stdio: ["ignore", fd, fd],
      });
      tunnel.unref();
      tunnelPid = tunnel.pid;
      url = await attendreUrlTunnel(logTunnel);
      if (!url) dire(`⚠️  Le tunnel n'a pas donné d'adresse. Détails : ${logTunnel}`);
    }
  }

  const nouvel = { serverPid: serveur.pid, tunnelPid, url };
  ecrireEtat(nouvel);
  dire("✅ Connecteur SmartOF démarré.");
  afficherLien(nouvel, r);
}

function afficherLien(etat, r) {
  dire("");
  if (etat.url) {
    dire("Lien à coller dans claude.ai → Paramètres → Connecteurs → Ajouter un connecteur personnalisé :");
    dire("  " + lienConnecteur(etat.url, r.token));
    dire("");
    dire("Ce lien donne accès à vos données SmartOF : ne le partagez pas. Il change à chaque start.");
  }
  dire("Adresse locale : " + lienConnecteur(`http://localhost:${r.port}`, r.token));
  dire("Pour arrêter : npx -y github:ohvignas/smartof-mcp stop");
}

function stop() {
  const etat = lireEtat();
  let arrete = false;
  for (const pid of [etat?.tunnelPid, etat?.serverPid]) {
    if (vivant(pid)) { try { process.kill(pid); arrete = true; } catch {} }
  }
  effacerEtat();
  dire(arrete ? "✅ Connecteur arrêté." : "Le connecteur n'était pas lancé.");
}

function status() {
  const r = lireReglages();
  const etat = lireEtat() || {};
  dire(`Réglages : ${r ? `${new URL(r.baseUrl).host}, clé ${masquer(r.apiKey)}, écriture ${r.allowWrite ? "activée" : "désactivée"}` : "aucun (lancez setup)"}`);
  dire(`Serveur  : ${vivant(etat.serverPid) ? "en marche" : "arrêté"}`);
  dire(`Tunnel   : ${vivant(etat.tunnelPid) ? "en marche" : "arrêté"}`);
  if (r && vivant(etat.serverPid)) afficherLien(etat, r);
}

function reset() {
  stop();
  effacerReglages();
  dire("✅ Réglages supprimés (clé effacée de cette machine).");
}

const AIDE = `Connecteur MCP SmartOF

  setup    enregistre l'URL et la clé SmartOF (saisie masquée)
  start    démarre le connecteur + le tunnel et affiche le lien pour claude.ai
  stop     arrête le connecteur
  status   affiche l'état et le lien
  reset    arrête et efface les réglages
  (sans commande : mode stdio pour Claude Desktop / Claude Code)`;

export const COMMANDES = ["setup", "start", "stop", "status", "url", "reset", "help", "--help", "-h"];

export async function lancerCommande(cmd, args = []) {
  switch (cmd) {
    case "setup": return setup();
    case "start": return start({ sansTunnel: args.includes("--local") });
    case "stop": return stop();
    case "status": case "url": return status();
    case "reset": return reset();
    default: dire(AIDE);
  }
}
