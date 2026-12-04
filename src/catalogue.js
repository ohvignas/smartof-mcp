// Catalogue de tous les endpoints de l'API SmartOF v2 (généré par scripts/generer-catalogue.py).
import { readFileSync } from "node:fs";

const { endpoints } = JSON.parse(readFileSync(new URL("./catalogue.json", import.meta.url), "utf8"));
export const ENDPOINTS = endpoints;

const ECHAP = /[.*+?^${}()|[\]\\]/g;
const motif = (chemin) => new RegExp(
  "^" + chemin.split("/").map((s) => (s.startsWith(":") ? "([^/]+)" : s.replace(ECHAP, "\\$&"))).join("/") + "$",
);
const MOTIFS = ENDPOINTS.map((e) => ({ e, re: motif(e.chemin) }));

/** Ajoute /v2 si absent et retire la requête éventuelle. */
export function normaliser(chemin) {
  let c = String(chemin).trim().split("?")[0];
  if (!c.startsWith("/")) c = "/" + c;
  if (!c.startsWith("/v2/")) c = "/v2" + c;
  return c.replace(/\/+$/, "");
}

/**
 * Trouve l'endpoint documenté correspondant à (méthode, chemin concret ou modèle).
 * Renvoie { endpoint, chemin } (chemin prêt à appeler, segments encodés) ou lève une erreur explicite.
 */
export function resoudre(methode, chemin) {
  const m = String(methode).toUpperCase();
  const c = normaliser(chemin);
  const exact = ENDPOINTS.find((e) => e.methode === m && e.chemin === c);
  if (exact && !c.includes(":")) return { endpoint: exact, chemin: c };
  for (const { e, re } of MOTIFS) {
    if (e.methode !== m) continue;
    const r = c.match(re);
    if (!r) continue;
    const valeurs = r.slice(1).map(decodeURIComponent);
    if (valeurs.some((v) => !v || v === "." || v === ".." || v.startsWith(":"))) {
      throw new Error(`Identifiant manquant ou invalide dans ${c} (remplacez les :paramètres par de vraies valeurs).`);
    }
    let i = 0;
    const pret = e.chemin.split("/").map((s) => (s.startsWith(":") ? encodeURIComponent(valeurs[i++]) : s)).join("/");
    return { endpoint: e, chemin: pret };
  }
  const memes = ENDPOINTS.filter((e) => motif(e.chemin).test(c)).map((e) => e.methode);
  throw new Error(memes.length
    ? `${m} n'est pas autorisé sur ${c}. Méthodes documentées : ${memes.join(", ")}.`
    : `Endpoint inconnu : ${m} ${c}. Utilisez lister_endpoints pour voir les chemins disponibles.`);
}

/** Champ identifiant d'une collection (ex. apprenants -> apprenantUid), pour filtrer par uid. */
export function champUid(collection) {
  return ENDPOINTS.find((e) => e.methode === "GET" && e.chemin === `/v2/${collection}`)?.champUid ?? null;
}
