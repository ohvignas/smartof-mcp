import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, statSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SERVEUR = fileURLToPath(new URL("../server.js", import.meta.url));
const HOME = mkdtempSync(join(tmpdir(), "smartof-cli-"));
const CLE = "smk_" + "Z".repeat(43);
const PORT = String(30000 + Math.floor(Math.random() * 20000));
const env = { ...process.env, SMARTOF_MCP_HOME: HOME, PATH: "/usr/bin:/bin", SMARTOF_SKIP_CHECK: "1" };
delete env.SMARTOF_API_KEY; delete env.SMARTOF_BASE_URL;

const lancer = (args, input = "") =>
  spawnSync(process.execPath, [SERVEUR, ...args], { env, input, encoding: "utf8", timeout: 30000 });

after(() => { lancer(["stop"]); rmSync(HOME, { recursive: true, force: true }); });

test("setup enregistre les réglages en privé sans afficher la clé", () => {
  const r = lancer(["setup"], `https://exemple.invalid/api\n${CLE}\n\n`);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(!r.stdout.includes(CLE), "la clé ne doit pas être affichée");
  assert.match(r.stdout, /Réglages enregistrés/);
  const conf = JSON.parse(readFileSync(join(HOME, "config.json"), "utf8"));
  assert.equal(conf.apiKey, CLE);
  assert.match(conf.token, /^[0-9a-f]{48}$/);
  assert.equal(statSync(join(HOME, "config.json")).mode & 0o777, 0o600);
  assert.equal(statSync(HOME).mode & 0o777, 0o700);
});

test("setup refuse une clé invalide sans l'afficher", () => {
  const h = mkdtempSync(join(tmpdir(), "smartof-cli-"));
  const r = spawnSync(process.execPath, [SERVEUR, "setup"], {
    env: { ...env, SMARTOF_MCP_HOME: h }, input: "https://exemple.invalid/api\nsecret-pas-bon\n\n", encoding: "utf8",
  });
  assert.ok(!r.stdout.includes("secret-pas-bon"));
  assert.match(r.stdout, /format invalide/);
  rmSync(h, { recursive: true, force: true });
});

test("start --local, status puis stop", async () => {
  const conf = JSON.parse(readFileSync(join(HOME, "config.json"), "utf8"));
  conf.port = Number(PORT);
  (await import("node:fs")).writeFileSync(join(HOME, "config.json"), JSON.stringify(conf));
  const s = lancer(["start", "--local"]);
  assert.equal(s.status, 0, s.stdout + s.stderr);
  assert.match(s.stdout, new RegExp(`http://localhost:${PORT}/${conf.token}/mcp`));
  assert.ok(!s.stdout.includes(CLE));
  const h = await fetch(`http://127.0.0.1:${PORT}/health`);
  assert.equal(h.status, 200);
  const st = lancer(["status"]);
  assert.match(st.stdout, /Serveur  : en marche/);
  assert.ok(!st.stdout.includes(CLE));
  const stp = lancer(["stop"]);
  assert.match(stp.stdout, /arrêté/);
});

test("setup refuse l'URL de l'interface SmartOF", () => {
  const h = mkdtempSync(join(tmpdir(), "smartof-cli-"));
  const r = spawnSync(process.execPath, [SERVEUR, "setup"], {
    env: { ...env, SMARTOF_MCP_HOME: h }, input: `https://illith.smartof.app\n${CLE}\n\n`, encoding: "utf8",
  });
  assert.match(r.stdout, /interface SmartOF, pas de l'API/);
  assert.ok(!existsSync(join(h, "config.json")));
  rmSync(h, { recursive: true, force: true });
});

test("setup n'enregistre rien si l'accès échoue", () => {
  const h = mkdtempSync(join(tmpdir(), "smartof-cli-"));
  const e = { ...env, SMARTOF_MCP_HOME: h }; delete e.SMARTOF_SKIP_CHECK;
  const r = spawnSync(process.execPath, [SERVEUR, "setup"], { env: e, input: `https://exemple.invalid/api\n${CLE}\n\n`, encoding: "utf8", timeout: 30000 });
  assert.match(r.stdout, /Rien n'a été enregistré/);
  assert.ok(!r.stdout.includes(CLE));
  assert.ok(!existsSync(join(h, "config.json")));
  rmSync(h, { recursive: true, force: true });
});
