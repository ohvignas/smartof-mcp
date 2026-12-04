#!/usr/bin/env node
// Connecteur MCP SmartOF (API REST v2). Transport stdio : lancé par Claude sur ta machine.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = (process.env.SMARTOF_BASE_URL || "").replace(/\/+$/, "");
const API_KEY = process.env.SMARTOF_API_KEY || "";
const ALLOW_WRITE = process.env.SMARTOF_ALLOW_WRITE === "true";

if (!BASE_URL || !API_KEY) {
  console.error("SMARTOF_BASE_URL et SMARTOF_API_KEY sont obligatoires.");
  process.exit(1);
}

const ERREURS = {
  400: "Requête invalide (en-tête ou paramètres mal formés).",
  401: "Clé SmartOF invalide, inconnue ou révoquée : crée une nouvelle clé dans Paramètres de l'OF → Intégrations.",
  403: "Accès refusé : rôle « api » manquant ou fonctionnalité désactivée.",
  404: "Ressource introuvable.",
  429: "Trop de requêtes : réessaie dans un instant.",
};

async function api(path, { method = "GET", query, body } = {}) {
  const url = new URL(BASE_URL + path);
  for (const [k, v] of Object.entries(query || {})) {
    if (v === undefined || v === null || v === "") continue;
    url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const detail = typeof data === "string" ? data : JSON.stringify(data);
    throw new Error(`SmartOF ${res.status} : ${ERREURS[res.status] || "erreur"} ${detail?.slice(0, 500) || ""}`);
  }
  return data;
}

const ok = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });
const ko = (e) => ({ isError: true, content: [{ type: "text", text: String(e.message || e) }] });
const wrap = (fn) => async (args) => { try { return ok(await fn(args)); } catch (e) { return ko(e); } };

const collection = z.string().regex(/^[a-z0-9_]+$/, "nom de collection en minuscules, ex. apprenants")
  .describe("Collection SmartOF, ex. apprenants, sessions, emargements, factures");
const listeParams = {
  limit: z.number().int().min(1).max(100).default(20).describe("Nombre d'éléments (max 100)"),
  cursor: z.string().optional().describe("Curseur pageInfo.nextCursor de la page précédente"),
  filtres: z.record(z.string()).optional()
    .describe("Filtres passés en paramètres de requête, ex. {\"archived\":\"false\"}"),
  sort: z.string().optional().describe("Tri, selon la syntaxe de la doc SmartOF"),
  fields: z.string().optional().describe("Projection : champs à renvoyer, séparés par des virgules"),
};
const lister = (col, { limit, cursor, filtres, sort, fields }) =>
  api(`/v2/${col}`, { query: { limit, cursor, sort, fields, ...(filtres || {}) } });

const server = new McpServer({ name: "smartof", version: "0.1.0" });

// --- Lecture ---
server.tool("lister_apprenants", "Liste les apprenants (paginé : renvoie data + pageInfo.nextCursor).",
  listeParams, wrap((a) => lister("apprenants", a)));

server.tool("lire_collection",
  "Lit n'importe quelle collection SmartOF v2 (GET /v2/{collection}) avec pagination, filtres, tri et projection.",
  { collection, ...listeParams }, wrap(({ collection, ...a }) => lister(collection, a)));

server.tool("lire_element", "Lit un élément par son identifiant (GET /v2/{collection}/{id}).",
  { collection, id: z.string().describe("Identifiant, ex. l'apprenantUid") },
  wrap(({ collection, id }) => api(`/v2/${collection}/${encodeURIComponent(id)}`)));

server.tool("lister_sessions_ouvertes", "Sessions de formation ouvertes à l'inscription (non paginé).",
  {}, wrap(() => api("/v2/sessions_ouvertes")));

server.tool("lister_demandes_inscription", "Demandes d'inscription en cours (non paginé).",
  {}, wrap(() => api("/v2/demandes_inscription")));

// --- Écriture (désactivée par défaut) ---
if (ALLOW_WRITE) {
  server.tool("creer_element", "Crée un élément (POST /v2/{collection}).",
    { collection, donnees: z.record(z.any()).describe("Corps JSON de l'élément") },
    wrap(({ collection, donnees }) => api(`/v2/${collection}`, { method: "POST", body: donnees })));

  server.tool("modifier_element", "Modifie partiellement un élément (PATCH /v2/{collection}/{id}).",
    { collection, id: z.string(), donnees: z.record(z.any()).describe("Champs à modifier") },
    wrap(({ collection, id, donnees }) =>
      api(`/v2/${collection}/${encodeURIComponent(id)}`, { method: "PATCH", body: donnees })));

  server.tool("supprimer_element", "Supprime un élément (DELETE /v2/{collection}/{id}). Irréversible.",
    { collection, id: z.string() },
    wrap(({ collection, id }) =>
      api(`/v2/${collection}/${encodeURIComponent(id)}`, { method: "DELETE" })));
}

await server.connect(new StdioServerTransport());
console.error(`SmartOF MCP prêt (${ALLOW_WRITE ? "lecture + écriture" : "lecture seule"}).`);
