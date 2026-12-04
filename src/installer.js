// Branche (ou débranche) le connecteur dans Claude Desktop et Claude Code, sans éditer de fichier à la main.
// La clé n'est jamais écrite dans la configuration de Claude : le connecteur la lit dans ~/.smartof-mcp.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, renameSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, delimiter } from "node:path";
import { dossier } from "./store.js";

export const NOM = "smartof";
const WIN = process.platform === "win32";

/** Paquet à lancer, figé sur la version installée (reproductible ; relancer install pour mettre à jour). */
export function paquet(version) {
  return `github:ohvignas/smartof-mcp${version ? `#v${version}` : ""}`;
}

/**
 * Dossier du npx à utiliser : celui trouvé dans le PATH (chemin stable, ex. /opt/homebrew/opt/node@22/bin),
 * sinon celui du Node courant (dont le chemin peut contenir un numéro de version).
 */
export function dossierNpx(env = process.env) {
  const nom = WIN ? "npx.cmd" : "npx";
  for (const d of String(env.PATH || "").split(delimiter)) {
    if (d && existsSync(join(d, nom)) && existsSync(join(d, WIN ? "node.exe" : "node"))) return d;
  }
  return dirname(process.execPath);
}

/** Commande de lancement : npx absolu, avec un PATH minimal et un cache npm dédié. */
export function commandeLancement(version, env = process.env) {
  const binNode = dossierNpx(env);
  const npx = join(binNode, WIN ? "npx.cmd" : "npx");
  const PATH = [binNode, ...(WIN ? [env.SYSTEMROOT ? join(env.SYSTEMROOT, "System32") : ""] : ["/usr/bin", "/bin"])]
    .filter(Boolean).join(delimiter);
  return {
    command: existsSync(npx) ? npx : "npx",
    args: ["-y", paquet(version)],
    env: { PATH, npm_config_cache: join(dossier(env), "npm-cache") },
  };
}

/** Fichier de configuration de Claude Desktop selon le système. */
export function configDesktop(env = process.env) {
  if (env.SMARTOF_CLAUDE_DESKTOP_CONFIG) return env.SMARTOF_CLAUDE_DESKTOP_CONFIG;
  if (process.platform === "darwin") return join(homedir(), "Library", "Application Support", "Claude", "claude_desktop_config.json");
  if (WIN) return join(env.APPDATA || join(homedir(), "AppData", "Roaming"), "Claude", "claude_desktop_config.json");
  return join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "Claude", "claude_desktop_config.json");
}

function lireJson(p) {
  if (!existsSync(p)) return {};
  const t = readFileSync(p, "utf8").trim();
  if (!t) return {};
  return JSON.parse(t); // erreur volontaire si le fichier est corrompu : on ne l'écrase pas
}

function ecrireJson(p, d) {
  const tmp = `${p}.smartof-tmp`;
  writeFileSync(tmp, JSON.stringify(d, null, 2) + "\n");
  renameSync(tmp, p);
}

/** Ajoute ou met à jour l'entrée smartof dans Claude Desktop. Renvoie un message, ou null si Claude Desktop est absent. */
export function brancherDesktop(version, env = process.env) {
  const p = configDesktop(env);
  if (!existsSync(dirname(p))) return null; // Claude Desktop n'est pas installé
  const d = lireJson(p);
  if (existsSync(p)) copyFileSync(p, `${p}.bak`);
  d.mcpServers = { ...(d.mcpServers || {}), [NOM]: commandeLancement(version, env) };
  mkdirSync(dirname(p), { recursive: true });
  ecrireJson(p, d);
  return p;
}

export function debrancherDesktop(env = process.env) {
  const p = configDesktop(env);
  if (!existsSync(p)) return false;
  const d = lireJson(p);
  if (!d.mcpServers?.[NOM]) return false;
  copyFileSync(p, `${p}.bak`);
  delete d.mcpServers[NOM];
  ecrireJson(p, d);
  return true;
}

const claudeDispo = () => spawnSync(WIN ? "claude.cmd" : "claude", ["--version"], { stdio: "ignore", shell: WIN }).status === 0;
const claude = (args) => spawnSync(WIN ? "claude.cmd" : "claude", args, { encoding: "utf8", shell: WIN });

/** Enregistre le connecteur dans Claude Code (portée utilisateur). Renvoie null si Claude Code est absent. */
export function brancherCode(version, env = process.env) {
  if (!claudeDispo()) return null;
  const c = commandeLancement(version, env);
  claude(["mcp", "remove", NOM, "-s", "user"]);
  const r = claude(["mcp", "add", NOM, "-s", "user",
    ...Object.entries(c.env).flatMap(([k, v]) => ["-e", `${k}=${v}`]), "--", c.command, ...c.args]);
  if (r.status !== 0) throw new Error(`Claude Code : ${(r.stderr || r.stdout || "échec").trim().slice(0, 300)}`);
  return true;
}

export function debrancherCode() {
  if (!claudeDispo()) return false;
  return claude(["mcp", "remove", NOM, "-s", "user"]).status === 0;
}
