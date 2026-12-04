import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient, SmartofError } from "../src/client.js";

const BASE = "https://exemple.smartof.test";
const KEY = "smk_x";

function fakeFetch(status, body, calls = []) {
  const impl = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response(status === 204 ? null : body, { status });
  };
  return { impl, calls };
}

test("envoie Bearer et Accept", async () => {
  const { impl, calls } = fakeFetch(200, '{"data":[]}');
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: impl });
  await api("/v2/apprenants", { query: { limit: 2 } });
  assert.equal(calls[0].url, `${BASE}/v2/apprenants?limit=2`);
  assert.equal(calls[0].init.headers.Authorization, "Bearer smk_x");
  assert.equal(calls[0].init.headers.Accept, "application/json");
});

test("ignore les query vides", async () => {
  const { impl, calls } = fakeFetch(200, "{}");
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: impl });
  await api("/v2/apprenants", { query: { limit: 2, cursor: undefined, sort: "" } });
  assert.equal(calls[0].url, `${BASE}/v2/apprenants?limit=2`);
});

test("erreur 401 lisible et sans clé", async () => {
  const { impl } = fakeFetch(401, `{"error":"clé smk_x refusée"}`);
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: impl });
  await assert.rejects(api("/v2/apprenants"), (e) => {
    assert.ok(e instanceof SmartofError);
    assert.equal(e.status, 401);
    assert.match(e.message, /révoquée/);
    assert.ok(!e.message.includes("smk_x"));
    return true;
  });
});

test("corps non JSON", async () => {
  const { impl } = fakeFetch(502, "<html>" + "x".repeat(2000) + "</html>");
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: impl });
  await assert.rejects(api("/v2/apprenants"), (e) => {
    assert.ok(e instanceof SmartofError);
    assert.equal(e.status, 502);
    assert.ok(e.message.length <= 700);
    return true;
  });
});

test("corps JSON en succès", async () => {
  const a = fakeFetch(200, '{"data":[]}');
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: a.impl });
  assert.deepEqual(await api("/v2/apprenants"), { data: [] });
  const b = fakeFetch(204, null);
  const api2 = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: b.impl });
  assert.equal(await api2("/v2/apprenants/1", { method: "DELETE" }), null);
});

test("404 sans corps : aucun détail « null » dans le message", async () => {
  const { impl } = fakeFetch(404, "");
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: impl });
  await assert.rejects(api("/v2/apprenants/x"), (e) => {
    assert.equal(e.status, 404);
    assert.ok(!e.message.includes("null"));
    return true;
  });
});

test("délai dépassé : SmartofError de status 0 en français", async () => {
  const impl = (url, init) => new Promise((_, reject) => {
    const garde = setTimeout(() => {}, 5000); // le minuteur d'AbortSignal.timeout n'empêche pas la sortie
    init.signal.addEventListener("abort", () => { clearTimeout(garde); reject(init.signal.reason); });
  });
  const api = createClient({ baseUrl: BASE, apiKey: KEY, fetchImpl: impl, timeoutMs: 50 });
  await assert.rejects(api("/v2/apprenants"), (e) => {
    assert.ok(e instanceof SmartofError);
    assert.equal(e.status, 0);
    assert.equal(e.message, "SmartOF ne répond pas (délai de 30 s dépassé).");
    return true;
  });
});

test("réponse de plus de 5 Mo refusée (audit #3)", async () => {
  const { createClient, MAX_REPONSE } = await import("../src/client.js");
  const gros = new Response(new ReadableStream({
    start(c) { const bloc = new Uint8Array(1_000_000).fill(32); for (let i = 0; i <= MAX_REPONSE / 1_000_000; i++) c.enqueue(bloc); c.close(); },
  }), { status: 200 });
  const api = createClient({ baseUrl: "https://x.invalid", apiKey: "smk_" + "a".repeat(43), fetchImpl: async () => gros });
  await assert.rejects(api("/v2/apprenants"), /trop volumineuse/);
});
