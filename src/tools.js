// Outils MCP SmartOF. Lecture seule par défaut ; écriture si allowWrite.
import { z } from "zod";
import { ENDPOINTS, resoudre, champUid } from "./catalogue.js";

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
  filtres: z.record(z.string(), z.string()).optional()
    .describe("Filtres au format SmartOF filter[champ][opérateur], ex. {\"filter[archived][eq]\":\"false\", \"filter[meta.nom][contains]\":\"dupont\"}. Opérateurs : eq, neq, gt, gte, lt, lte, any (liste séparée par virgules), in (champs tableau *Uids), contains. Champs filtrables : voir decrire_endpoint."),
  sort: z.string().optional().describe("Tri, selon la syntaxe de la doc SmartOF"),
  fields: z.string().optional().describe("Projection : champs à renvoyer, séparés par des virgules"),
};

export function registerTools(server, api, { allowWrite = false } = {}) {
  const lister = (col, { limit, cursor, filtres, sort, fields }) =>
    api(resoudre("GET", `/v2/${col}`).chemin, {
      query: Object.fromEntries(Object.entries({ ...(filtres || {}), limit, cursor, sort, fields })
        .filter(([, v]) => v !== undefined)),
    });
  // Chemin d'un élément, vérifié contre le catalogue (méthode + chemin documentés).
  const chemin = (methode, col, id) => resoudre(methode, `/v2/${col}/${encodeURIComponent(id)}`).chemin;
  const plafonner = (query) => {
    if (!query || query.limit === undefined) return query;
    const n = Number(query.limit);
    return { ...query, limit: Number.isFinite(n) ? Math.min(Math.max(Math.trunc(n), 1), 100) : 20 };
  };
  const lecture = { readOnlyHint: true };

  const def = (name, description, inputSchema, annotations, fn) =>
    server.registerTool(name, { description, inputSchema, annotations }, wrap(fn));

  // --- Lecture ---
  def("lister_apprenants", "Liste les apprenants (paginé : renvoie data + pageInfo.nextCursor).",
    listeParams, lecture, (a) => lister("apprenants", a));

  def("lire_collection",
    "Lit n'importe quelle collection SmartOF v2 (GET /v2/{collection}) avec pagination, filtres, tri et projection.",
    { collection, ...listeParams }, lecture, ({ collection, ...a }) => lister(collection, a));

  def("lire_element",
    "Lit un élément par son identifiant (l'API n'a pas de GET par id : filtre eq sur le champ uid de la collection, ex. apprenantUid).",
    { collection, id: idSchema }, lecture,
    async ({ collection, id }) => {
      const champ = champUid(collection);
      if (!champ) throw new Error(`Pas de champ identifiant connu pour « ${collection} ». Utilisez lire_collection avec un filtre.`);
      const r = await api(resoudre("GET", `/v2/${collection}`).chemin, { query: { [`filter[${champ}][eq]`]: id, limit: 1 } });
      const el = r?.data?.[0];
      if (!el) throw new Error(`Aucun élément ${champ} = ${id} dans ${collection}.`);
      return el;
    });

  def("lister_endpoints",
    "Liste tous les endpoints de l'API SmartOF v2 (méthode, chemin, résumé). Filtre optionnel par mot-clé. À utiliser pour trouver le bon chemin avant appel_api_*.",
    { recherche: z.string().optional().describe("Mot-clé (ex. facture, session, questionnaire)") }, lecture,
    ({ recherche }) => {
      const q = recherche?.toLowerCase();
      return ENDPOINTS
        .filter((e) => !q || `${e.chemin} ${e.resume}`.toLowerCase().includes(q))
        .map((e) => ({ methode: e.methode, chemin: e.chemin, resume: e.resume, ecriture: e.methode !== "GET" }));
    });

  def("decrire_endpoint",
    "Documentation complète d'un endpoint : description, champs filtrables/triables/projetables, paramètres et schéma JSON exact du corps à envoyer (POST/PATCH). À lire avant toute création ou modification.",
    { methode: z.enum(["GET", "POST", "PATCH", "PUT", "DELETE"]), chemin: z.string().describe("Chemin, ex. /v2/factures_brouillons ou /v2/session_formations/:uid/dupliquer") },
    lecture, ({ methode, chemin }) => resoudre(methode, chemin).endpoint);

  def("appel_api_lecture",
    "Appelle n'importe quel endpoint GET documenté de l'API SmartOF (ex. /v2/settings/comptabilite, /v2/session_formations/{uid}/questionnaires, /v2/cf_images/{ref}).",
    { chemin: z.string().describe("Chemin concret, ex. /v2/session_formations/<uid>/workflow/apprenants"),
      query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe("Paramètres de requête (limit, cursor, sort, fields, filter[champ][op]…)") },
    lecture, ({ chemin, query }) => api(resoudre("GET", chemin).chemin, { query: plafonner(query) }));

  def("lister_sessions_ouvertes", "Sessions de formation ouvertes à l'inscription (non paginé).",
    {}, lecture, () => api("/v2/sessions_ouvertes"));

  def("lister_demandes_inscription", "Demandes d'inscription en cours (non paginé).",
    {}, lecture, () => api("/v2/demandes_inscription"));

  // --- Écriture (désactivée par défaut) ---
  if (!allowWrite) return;

  def("creer_element", "Crée un élément (POST /v2/{collection}).",
    { collection, donnees: z.record(z.string(), z.any()).describe("Corps JSON de l'élément") },
    { readOnlyHint: false, destructiveHint: false },
    ({ collection, donnees }) => api(resoudre("POST", `/v2/${collection}`).chemin, { method: "POST", body: donnees }));

  def("modifier_element", "Modifie partiellement un élément (PATCH /v2/{collection}/{id}).",
    { collection, id: idSchema, donnees: z.record(z.string(), z.any()).describe("Champs à modifier") },
    { readOnlyHint: false, destructiveHint: false },
    ({ collection, id, donnees }) => api(chemin("PATCH", collection, id), { method: "PATCH", body: donnees }));

  def("appel_api_ecriture",
    "Appelle n'importe quel endpoint d'écriture documenté (POST, PATCH, PUT, DELETE) : créer un brouillon de facture, dupliquer une session, rattacher des apprenants à un commanditaire, inscrire (demandes_inscription/entreprise|particulier), etc. Lire d'abord decrire_endpoint pour le schéma exact. DELETE est irréversible.",
    { methode: z.enum(["POST", "PATCH", "PUT", "DELETE"]),
      chemin: z.string().describe("Chemin concret, ex. /v2/factures_brouillons ou /v2/session_formations/<uid>/dupliquer"),
      corps: z.any().optional().describe("Corps JSON (objet ou tableau) conforme au schéma de decrire_endpoint"),
      query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional() },
    { readOnlyHint: false, destructiveHint: true },
    ({ methode, chemin, corps, query }) => api(resoudre(methode, chemin).chemin, { method: methode, body: corps, query: plafonner(query) }));

  def("supprimer_element", "Supprime un élément (DELETE /v2/{collection}/{id}). Irréversible.",
    { collection, id: idSchema },
    { readOnlyHint: false, destructiveHint: true },
    ({ collection, id }) => api(chemin("DELETE", collection, id), { method: "DELETE" }));
}
