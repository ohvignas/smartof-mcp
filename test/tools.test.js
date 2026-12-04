import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { registerTools, MAX_CHARS } from "../src/tools.js";
import { SmartofError } from "../src/client.js";

async function setup(apiImpl, opts = { allowWrite: false }) {
  const calls = [];
  const api = async (path, o) => { calls.push({ path, ...o }); return apiImpl(path, o); };
  const server = new McpServer({ name: "smartof-test", version: "0.0.0" });
  registerTools(server, api, opts);
  const client = new Client({ name: "test", version: "0.0.0" });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  return { client, calls };
}

const LECTURE = ["lister_apprenants", "lire_collection", "lire_element",
  "lister_sessions_ouvertes", "lister_demandes_inscription"];

test("lecture seule par défaut", async () => {
  const { client } = await setup(async () => ({}));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [...LECTURE].sort());
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
});

test("écriture activée : 8 outils, suppression destructive", async () => {
  const { client } = await setup(async () => ({}), { allowWrite: true });
  const { tools } = await client.listTools();
  assert.equal(tools.length, 8);
  const noms = tools.map((t) => t.name);
  for (const n of ["creer_element", "modifier_element", "supprimer_element"]) assert.ok(noms.includes(n));
  assert.equal(tools.find((t) => t.name === "supprimer_element").annotations.destructiveHint, true);
});

test("pagination : limit et cursor transmis, nextCursor renvoyé", async () => {
  const { client, calls } = await setup(async () => ({ data: [], pageInfo: { nextCursor: "c2" } }));
  const r = await client.callTool({ name: "lister_apprenants", arguments: { limit: 5, cursor: "c1" } });
  assert.equal(calls[0].path, "/v2/apprenants");
  assert.deepEqual(calls[0].query, { limit: 5, cursor: "c1" });
  assert.match(r.content[0].text, /nextCursor/);
});

test("collection invalide refusée sans appeler l'API", async () => {
  const { client, calls } = await setup(async () => ({}));
  let r;
  try { r = await client.callTool({ name: "lire_collection", arguments: { collection: "../admin" } }); }
  catch { r = { isError: true }; }
  assert.equal(r.isError, true);
  assert.equal(calls.length, 0);
});

test("id encodé", async () => {
  const { client, calls } = await setup(async () => ({ id: 1 }));
  await client.callTool({ name: "lire_element", arguments: { collection: "apprenants", id: "a/b" } });
  assert.equal(calls[0].path, "/v2/apprenants/a%2Fb");
});

test("erreur API : isError avec le message", async () => {
  const { client } = await setup(async () => { throw new SmartofError(401, "SmartOF 401 : clé invalide"); });
  const r = await client.callTool({ name: "lister_apprenants", arguments: {} });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /401/);
});

test("réponse tronquée", async () => {
  const { client } = await setup(async () => "x".repeat(200000));
  const r = await client.callTool({ name: "lister_sessions_ouvertes", arguments: {} });
  const t = r.content[0].text;
  assert.ok(t.length <= MAX_CHARS + 200);
  assert.ok(t.endsWith("[réponse tronquée : réduire limit ou utiliser fields]"));
});

test("id vide, « . » ou « .. » refusés sans appeler l'API (lecture, modification, suppression)", async () => {
  const { client, calls } = await setup(async () => ({}), { allowWrite: true });
  for (const id of ["", ".", ".."]) {
    for (const [name, extra] of [["lire_element", {}], ["modifier_element", { donnees: { a: 1 } }], ["supprimer_element", {}]]) {
      let r;
      try { r = await client.callTool({ name, arguments: { collection: "apprenants", id, ...extra } }); }
      catch { r = { isError: true }; }
      assert.equal(r.isError, true, `${name} avec id « ${id} »`);
    }
  }
  assert.equal(calls.length, 0);
});

test("les filtres ne peuvent pas écraser limit, cursor, sort ni fields", async () => {
  const { client, calls } = await setup(async () => ({ data: [] }));
  await client.callTool({ name: "lister_apprenants", arguments: {
    limit: 5, cursor: "c1", sort: "nom", fields: "nom",
    filtres: { limit: "1000", cursor: "x", sort: "y", fields: "z", archived: "false" },
  } });
  assert.deepEqual(calls[0].query, { limit: 5, cursor: "c1", sort: "nom", fields: "nom", archived: "false" });
});
