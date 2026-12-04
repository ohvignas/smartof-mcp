import { test } from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../src/config.js";

const CLE = "smk_" + "A".repeat(43);
const URL_OK = "https://exemple.smartof.test";

test("config valide : retire le / final, allowWrite seulement pour 'true'", () => {
  const c = loadConfig({ SMARTOF_BASE_URL: URL_OK + "//", SMARTOF_API_KEY: CLE });
  assert.deepEqual(c, { baseUrl: URL_OK, apiKey: CLE, allowWrite: false });
  assert.equal(loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: CLE, SMARTOF_ALLOW_WRITE: "true" }).allowWrite, true);
  assert.equal(loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: CLE, SMARTOF_ALLOW_WRITE: "1" }).allowWrite, false);
});

test("config valide : accepte un JWT (eyJ)", () => {
  const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig";
  assert.equal(loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: jwt }).apiKey, jwt);
});

test("config invalide : URL absente ou sans https://", () => {
  assert.throws(() => loadConfig({ SMARTOF_API_KEY: CLE }), /SMARTOF_BASE_URL/);
  assert.throws(() => loadConfig({ SMARTOF_BASE_URL: "http://x.test", SMARTOF_API_KEY: CLE }), /SMARTOF_BASE_URL/);
  assert.throws(() => loadConfig({ SMARTOF_BASE_URL: "exemple.test", SMARTOF_API_KEY: CLE }), /SMARTOF_BASE_URL/);
});

test("config invalide : clé absente", () => {
  assert.throws(() => loadConfig({ SMARTOF_BASE_URL: URL_OK }), /SMARTOF_API_KEY/);
});

test("clé non canonique : erreur SMARTOF_API_KEY sans divulguer la valeur", () => {
  const mauvaise = "smk_trop_court_SECRET";
  assert.throws(
    () => loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: mauvaise }),
    (e) => /SMARTOF_API_KEY/.test(e.message) && !e.message.includes(mauvaise),
  );
  assert.throws(() => loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: "abc" }), /SMARTOF_API_KEY/);
});

test("JWT : forme à trois segments exigée", () => {
  assert.throws(() => loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: "eyJabc" }), /SMARTOF_API_KEY/);
  assert.throws(() => loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: "eyJabc.def" }), /SMARTOF_API_KEY/);
  const jwt = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.sig";
  assert.equal(loadConfig({ SMARTOF_BASE_URL: URL_OK, SMARTOF_API_KEY: jwt }).apiKey, jwt);
});

test("URL : hôte vide refusé, identifiants refusés", () => {
  for (const u of ["https://?x", "https://:80", "https://user:pw@exemple.test", "https://user@exemple.test"]) {
    assert.throws(() => loadConfig({ SMARTOF_BASE_URL: u, SMARTOF_API_KEY: CLE }), /SMARTOF_BASE_URL/, u);
  }
});

test("URL manquante : l'exemple du message est l'URL cloudfunctions", () => {
  assert.throws(() => loadConfig({ SMARTOF_API_KEY: CLE }),
    (e) => e.message.includes("https://europe-west3-<votre-instance>.cloudfunctions.net/external/api")
      && !e.message.includes("mon-of.smartof.fr"));
});
