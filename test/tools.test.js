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
  "lister_sessions_ouvertes", "lister_demandes_inscription",
  "lister_endpoints", "decrire_endpoint", "appel_api_lecture"];

test("lecture seule par défaut", async () => {
  const { client } = await setup(async () => ({}));
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [...LECTURE].sort());
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint === true));
});

test("écriture activée : 12 outils, suppression destructive", async () => {
  const { client } = await setup(async () => ({}), { allowWrite: true });
  const { tools } = await client.listTools();
  assert.equal(tools.length, 12);
  const noms = tools.map((t) => t.name);
  for (const n of ["creer_element", "modifier_element", "supprimer_element", "appel_api_ecriture"]) assert.ok(noms.includes(n));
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

test("lire_element filtre sur le champ uid (pas de GET par id dans l'API)", async () => {
  const { client, calls } = await setup(async () => ({ data: [{ apprenantUid: "a/b" }] }));
  const r = await client.callTool({ name: "lire_element", arguments: { collection: "apprenants", id: "a/b" } });
  assert.equal(calls[0].path, "/v2/apprenants");
  assert.deepEqual(calls[0].query, { "filter[apprenantUid][eq]": "a/b", limit: 1 });
  assert.match(r.content[0].text, /apprenantUid/);
});

test("lire_element : élément absent → erreur claire", async () => {
  const { client } = await setup(async () => ({ data: [] }));
  const r = await client.callTool({ name: "lire_element", arguments: { collection: "factures", id: "x" } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /factureUid = x/);
});

test("lister_endpoints couvre toute l'API et filtre par mot-clé", async () => {
  const { client } = await setup(async () => ({}));
  const tous = JSON.parse((await client.callTool({ name: "lister_endpoints", arguments: {} })).content[0].text);
  assert.ok(tous.length >= 85);
  const f = JSON.parse((await client.callTool({ name: "lister_endpoints", arguments: { recherche: "factures_brouillons" } })).content[0].text);
  assert.deepEqual(f.map((e) => e.methode).sort(), ["DELETE", "GET", "PATCH", "POST"]);
});

test("decrire_endpoint donne le schéma du corps", async () => {
  const { client } = await setup(async () => ({}));
  const r = await client.callTool({ name: "decrire_endpoint", arguments: { methode: "POST", chemin: "/v2/factures_brouillons" } });
  const e = JSON.parse(r.content[0].text);
  assert.ok(e.corps.properties.client);
});

test("appel_api_lecture : sous-chemin documenté, uid encodé", async () => {
  const { client, calls } = await setup(async () => ({ ok: 1 }));
  await client.callTool({ name: "appel_api_lecture", arguments: { chemin: "/v2/session_formations/a b/questionnaires" } });
  assert.equal(calls[0].path, "/v2/session_formations/a%20b/questionnaires");
  await client.callTool({ name: "appel_api_lecture", arguments: { chemin: "settings/comptabilite" } });
  assert.equal(calls[1].path, "/v2/settings/comptabilite");
});

test("appel_api_lecture refuse un chemin non documenté ou un ..", async () => {
  const { client, calls } = await setup(async () => ({}));
  for (const chemin of ["/v2/admin/secrets", "/v2/session_formations/../questionnaires", "/v2/factures/x"]) {
    const r = await client.callTool({ name: "appel_api_lecture", arguments: { chemin } });
    assert.equal(r.isError, true, chemin);
  }
  assert.equal(calls.length, 0);
});

test("appel_api_ecriture : absent en lecture seule, méthode vérifiée", async () => {
  const lect = await setup(async () => ({}));
  assert.ok(!(await lect.client.listTools()).tools.some((t) => t.name === "appel_api_ecriture"));
  const { client, calls } = await setup(async () => ({ ok: 1 }), { allowWrite: true });
  await client.callTool({ name: "appel_api_ecriture", arguments: { methode: "POST", chemin: "/v2/session_formations/s1/dupliquer", corps: { a: 1 } } });
  assert.equal(calls[0].path, "/v2/session_formations/s1/dupliquer");
  assert.equal(calls[0].method, "POST");
  const r = await client.callTool({ name: "appel_api_ecriture", arguments: { methode: "POST", chemin: "/v2/factures" } });
  assert.equal(r.isError, true);
  assert.match(r.content[0].text, /Méthodes documentées : GET/);
  assert.equal(calls.length, 1);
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

test("outils simples vérifiés contre le catalogue (audit #1)", async () => {
  const { client, calls } = await setup(async () => ({ ok: 1 }), { allowWrite: true });
  // DELETE non documenté sur les factures : refusé sans appel
  let r = await client.callTool({ name: "supprimer_element", arguments: { collection: "factures", id: "x" } });
  assert.equal(r.isError, true);
  r = await client.callTool({ name: "creer_element", arguments: { collection: "inconnue", donnees: {} } });
  assert.equal(r.isError, true);
  r = await client.callTool({ name: "lire_collection", arguments: { collection: "inconnue" } });
  assert.equal(r.isError, true);
  assert.equal(calls.length, 0);
  // Documenté : autorisé
  await client.callTool({ name: "supprimer_element", arguments: { collection: "factures_brouillons", id: "b1" } });
  assert.deepEqual([calls[0].path, calls[0].method], ["/v2/factures_brouillons/b1", "DELETE"]);
});

test("appel_api_lecture plafonne limit à 100 (audit #3)", async () => {
  const { client, calls } = await setup(async () => ({}));
  await client.callTool({ name: "appel_api_lecture", arguments: { chemin: "/v2/apprenants", query: { limit: 100000 } } });
  assert.equal(calls[0].query.limit, 100);
});
