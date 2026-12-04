import { test, after } from "node:test";
import assert from "node:assert/strict";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { startHttp } from "../src/http.js";
import { registerTools } from "../src/tools.js";

const TOKEN = "a".repeat(32);
const api = async () => ({ data: [{ id: "1" }], pageInfo: { nextCursor: null, hasMore: false, limit: 20 } });
const buildServer = () => { const s = new McpServer({ name: "smartof", version: "test" }); registerTools(s, api, { allowWrite: false }); return s; };
const srv = startHttp({ buildServer, token: TOKEN, port: 0, host: "127.0.0.1" });
await new Promise((r) => srv.once("listening", r));
const base = `http://127.0.0.1:${srv.address().port}`;
after(() => srv.close());

let session;
const rpc = (path, body) => fetch(base + path, {
  method: "POST",
  headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18", ...(session && body.method !== "initialize" ? { "mcp-session-id": session } : {}) },
  body: JSON.stringify(body),
});
const lire = async (r) => {
  const t = await r.text();
  const d = t.split("\n").find((l) => l.startsWith("data:"));
  return JSON.parse(d ? d.slice(5) : t);
};
const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } };

test("health répond ok", async () => {
  const r = await fetch(base + "/health");
  assert.equal(r.status, 200);
});

test("mauvais code secret → 404", async () => {
  assert.equal((await rpc(`/${"b".repeat(32)}/mcp`, init)).status, 404);
  assert.equal((await rpc("/mcp", init)).status, 404);
});

test("initialize et tools/list sur le bon chemin", async () => {
  const r1 = await rpc(`/${TOKEN}/mcp`, init);
  assert.equal(r1.status, 200);
  assert.equal((await lire(r1)).result.serverInfo.name, "smartof");
  session = r1.headers.get("mcp-session-id");
  assert.ok(session, "session attendue");
  await rpc(`/${TOKEN}/mcp`, { jsonrpc: "2.0", method: "notifications/initialized" });
  const r2 = await rpc(`/${TOKEN}/mcp`, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  const noms = (await lire(r2)).result.tools.map((t) => t.name).sort();
  assert.deepEqual(noms, ["appel_api_lecture", "decrire_endpoint", "lire_collection", "lire_element", "lister_apprenants", "lister_demandes_inscription", "lister_endpoints", "lister_sessions_ouvertes"]);
});

test("appel d'outil", async () => {
  const r = await rpc(`/${TOKEN}/mcp`, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "lister_apprenants", arguments: {} } });
  const j = await lire(r);
  assert.match(j.result.content[0].text, /pageInfo/);
});

test("requête sans session refusée (400)", async () => {
  const r = await fetch(`${base}/${TOKEN}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list" }) });
  assert.equal(r.status, 400);
});

test("PUT refusé (405)", async () => {
  assert.equal((await fetch(`${base}/${TOKEN}/mcp`, { method: "PUT" })).status, 405);
});

test("JSON invalide → 400", async () => {
  const r = await fetch(`${base}/${TOKEN}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" });
  assert.equal(r.status, 400);
});

test("sessions plafonnées : la plus ancienne est fermée", async () => {
  const petit = startHttp({ buildServer, token: TOKEN, port: 0, host: "127.0.0.1", maxSessions: 2 });
  await new Promise((r) => petit.once("listening", r));
  const b = `http://127.0.0.1:${petit.address().port}/${TOKEN}/mcp`;
  const h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const r = await fetch(b, { method: "POST", headers: h, body: JSON.stringify(init) });
    ids.push(r.headers.get("mcp-session-id")); await r.text();
  }
  const liste = (id) => fetch(b, { method: "POST", headers: { ...h, "mcp-session-id": id, "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: 5, method: "tools/list" }) });
  assert.equal((await liste(ids[0])).status, 404);
  assert.equal((await liste(ids[2])).status, 200);
  petit.close();
});

test("session expirée après inactivité", async () => {
  const court = startHttp({ buildServer, token: TOKEN, port: 0, host: "127.0.0.1", ttlMs: 50 });
  await new Promise((r) => court.once("listening", r));
  const b = `http://127.0.0.1:${court.address().port}/${TOKEN}/mcp`;
  const h = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  const r = await fetch(b, { method: "POST", headers: h, body: JSON.stringify(init) });
  const id = r.headers.get("mcp-session-id"); await r.text();
  await new Promise((ok) => setTimeout(ok, 150));
  const r2 = await fetch(b, { method: "POST", headers: { ...h, "mcp-session-id": id, "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: 6, method: "tools/list" }) });
  assert.equal(r2.status, 404);
  court.close();
});
