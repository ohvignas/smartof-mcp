import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brancherDesktop, debrancherDesktop, commandeLancement, paquet } from "../src/installer.js";

const dossierTest = () => mkdtempSync(join(tmpdir(), "smartof-inst-"));

test("paquet figé sur la version", () => {
  assert.equal(paquet("0.5.0"), "github:ohvignas/smartof-mcp#v0.5.0");
});

test("commande de lancement : npx absolu, PATH minimal, aucune clé", () => {
  const c = commandeLancement("0.5.0", { SMARTOF_API_KEY: "smk_secret", SMARTOF_MCP_HOME: "/tmp/x" });
  assert.deepEqual(c.args, ["-y", "github:ohvignas/smartof-mcp#v0.5.0"]);
  assert.ok(!JSON.stringify(c).includes("smk_"));
  assert.equal(c.env.npm_config_cache, join("/tmp/x", "npm-cache"));
});

test("Claude Desktop : ajout sans toucher aux autres serveurs, sauvegarde, retrait", () => {
  const d = dossierTest();
  const p = join(d, "claude_desktop_config.json");
  writeFileSync(p, JSON.stringify({ mcpServers: { autre: { command: "x" } }, preferences: { a: 1 } }));
  const env = { SMARTOF_CLAUDE_DESKTOP_CONFIG: p, SMARTOF_MCP_HOME: d };
  assert.equal(brancherDesktop("0.5.0", env), p);
  const conf = JSON.parse(readFileSync(p, "utf8"));
  assert.ok(conf.mcpServers.autre && conf.mcpServers.smartof);
  assert.equal(conf.preferences.a, 1);
  assert.ok(existsSync(`${p}.bak`));
  assert.equal(debrancherDesktop(env), true);
  assert.equal(JSON.parse(readFileSync(p, "utf8")).mcpServers.smartof, undefined);
  rmSync(d, { recursive: true, force: true });
});

test("Claude Desktop absent : rien n'est créé", () => {
  const env = { SMARTOF_CLAUDE_DESKTOP_CONFIG: join(tmpdir(), "absent-" + Date.now(), "c.json") };
  assert.equal(brancherDesktop("0.5.0", env), null);
});

test("configuration corrompue : jamais écrasée", () => {
  const d = dossierTest();
  const p = join(d, "claude_desktop_config.json");
  writeFileSync(p, "{ pas du json");
  assert.throws(() => brancherDesktop("0.5.0", { SMARTOF_CLAUDE_DESKTOP_CONFIG: p }));
  assert.equal(readFileSync(p, "utf8"), "{ pas du json");
  rmSync(d, { recursive: true, force: true });
});

test("npx pris dans le PATH (chemin stable) plutôt que le chemin versionné du Node courant", async () => {
  const { dossierNpx } = await import("../src/installer.js");
  const { mkdirSync } = await import("node:fs");
  const d = dossierTest();
  const bin = join(d, "stable", "bin"); mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, process.platform === "win32" ? "npx.cmd" : "npx"), "");
  writeFileSync(join(bin, process.platform === "win32" ? "node.exe" : "node"), "");
  assert.equal(dossierNpx({ PATH: ["/inexistant", bin].join(process.platform === "win32" ? ";" : ":") }), bin);
  rmSync(d, { recursive: true, force: true });
});
