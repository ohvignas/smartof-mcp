// Outils MCP SmartOF. Lecture seule par défaut ; écriture si allowWrite.
import { z } from "zod";

export const MAX_CHARS = 50000;
const MARQUE_TRONQUE = "\n[réponse tronquée : réduire limit ou utiliser fields]";

const ok = (data) => {
  let text = JSON.stringify(data, null, 2) ?? "null";
  if (text.length > MAX_CHARS) text = text.slice(0, MAX_CHARS) + MARQUE_TRONQUE;
  return { content: [{ type: "text", text }] };
};
const ko = (e) => ({ isError: true, content: [{ type: "text", text: String(e?.message || e) }] });
const wrap = (fn) => async (args) => { try { return ok(await fn(args)); } catch (e) { return ko(e); } };

const collection = z.string().regex(/^[a-z0-9_]+$/, "nom de collection en minuscules, ex. apprenants")
  .describe("Collection SmartOF, ex. apprenants, sessions, emargements, factures");
const idSchema = z.string().min(1, "identifiant obligatoire (non vide)")
  .refine((v) => v !== "." && v !== "..", "identifiant invalide : « . » et « .. » sont interdits")
  .describe("Identifiant, ex. l'apprenantUid");
const listeParams = {
  limit: z.number().int().min(1).max(100).default(20).describe("Nombre d'éléments (max 100)"),
  cursor: z.string().optional().describe("Curseur pageInfo.nextCursor de la page précédente"),
  filtres: z.record(z.string()).optional()
    .describe("Filtres passés en paramètres de requête, ex. {\"archived\":\"false\"}"),
  sort: z.string().optional().describe("Tri, selon la syntaxe de la doc SmartOF"),
  fields: z.string().optional().describe("Projection : champs à renvoyer, séparés par des virgules"),
};

export function registerTools(server, api, { allowWrite = false } = {}) {
  const lister = (col, { limit, cursor, filtres, sort, fields }) =>
    api(`/v2/${col}`, {
      query: Object.fromEntries(Object.entries({ ...(filtres || {}), limit, cursor, sort, fields })
        .filter(([, v]) => v !== undefined)),
    });
  const chemin = (col, id) => `/v2/${col}/${encodeURIComponent(id)}`;
  const lecture = { readOnlyHint: true };

  const def = (name, description, inputSchema, annotations, fn) =>
    server.registerTool(name, { description, inputSchema, annotations }, wrap(fn));

  // --- Lecture ---
  def("lister_apprenants", "Liste les apprenants (paginé : renvoie data + pageInfo.nextCursor).",
    listeParams, lecture, (a) => lister("apprenants", a));

  def("lire_collection",
    "Lit n'importe quelle collection SmartOF v2 (GET /v2/{collection}) avec pagination, filtres, tri et projection.",
    { collection, ...listeParams }, lecture, ({ collection, ...a }) => lister(collection, a));

  def("lire_element", "Lit un élément par son identifiant (GET /v2/{collection}/{id}).",
    { collection, id: idSchema }, lecture,
    ({ collection, id }) => api(chemin(collection, id)));

  def("lister_sessions_ouvertes", "Sessions de formation ouvertes à l'inscription (non paginé).",
    {}, lecture, () => api("/v2/sessions_ouvertes"));

  def("lister_demandes_inscription", "Demandes d'inscription en cours (non paginé).",
    {}, lecture, () => api("/v2/demandes_inscription"));

  // --- Écriture (désactivée par défaut) ---
  if (!allowWrite) return;

  def("creer_element", "Crée un élément (POST /v2/{collection}).",
    { collection, donnees: z.record(z.any()).describe("Corps JSON de l'élément") },
    { readOnlyHint: false, destructiveHint: false },
    ({ collection, donnees }) => api(`/v2/${collection}`, { method: "POST", body: donnees }));

  def("modifier_element", "Modifie partiellement un élément (PATCH /v2/{collection}/{id}).",
    { collection, id: idSchema, donnees: z.record(z.any()).describe("Champs à modifier") },
    { readOnlyHint: false, destructiveHint: false },
    ({ collection, id, donnees }) => api(chemin(collection, id), { method: "PATCH", body: donnees }));

  def("supprimer_element", "Supprime un élément (DELETE /v2/{collection}/{id}). Irréversible.",
    { collection, id: idSchema },
    { readOnlyHint: false, destructiveHint: true },
    ({ collection, id }) => api(chemin(collection, id), { method: "DELETE" }));
}
