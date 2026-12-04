// Client HTTP SmartOF (API REST v2). La clé n'apparaît jamais dans les messages d'erreur.

export const ERREURS = {
  400: "Requête invalide (en-tête ou paramètres mal formés).",
  401: "Clé SmartOF invalide, inconnue ou révoquée : crée une nouvelle clé dans Paramètres de l'OF → Intégrations.",
  403: "Accès refusé : rôle « api » manquant ou fonctionnalité désactivée.",
  404: "Ressource introuvable.",
  429: "Trop de requêtes : réessaie dans un instant.",
};

export const MAX_REPONSE = 5_000_000; // octets lus au maximum dans une réponse SmartOF

async function lireTexte(res) {
  if (!res.body?.getReader) return res.text();
  const lecteur = res.body.getReader();
  const morceaux = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    total += value.length;
    if (total > MAX_REPONSE) {
      await lecteur.cancel().catch(() => {});
      throw new SmartofError(0, "Réponse SmartOF trop volumineuse (plus de 5 Mo) : réduisez limit ou utilisez fields.");
    }
    morceaux.push(value);
  }
  return Buffer.concat(morceaux.map((m) => Buffer.from(m))).toString("utf8");
}

export class SmartofError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "SmartofError";
    this.status = status;
  }
}

export function createClient({ baseUrl, apiKey, fetchImpl = fetch, timeoutMs = 30000 }) {
  const base = String(baseUrl || "").replace(/\/+$/, "");
  const masquer = (s) => (apiKey ? String(s).split(apiKey).join("[clé masquée]") : String(s));

  return async function api(path, { method = "GET", query, body } = {}) {
    const url = new URL(base + path);
    for (const [k, v] of Object.entries(query || {})) {
      if (v === undefined || v === null || v === "") continue;
      url.searchParams.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
    }
    let res;
    try {
      res = await fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      if (e?.name === "TimeoutError" || e?.name === "AbortError") {
        throw new SmartofError(0, "SmartOF ne répond pas (délai de 30 s dépassé).");
      }
      throw new SmartofError(0, masquer(`SmartOF injoignable : ${e?.message || e}`).slice(0, 700));
    }
    const text = await lireTexte(res);
    let data;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const detail = data == null ? "" : masquer(typeof data === "string" ? data : JSON.stringify(data)).slice(0, 500);
      const message = `SmartOF ${res.status} : ${ERREURS[res.status] || "erreur"}${detail ? ` ${detail}` : ""}`;
      throw new SmartofError(res.status, message.slice(0, 700));
    }
    return data;
  };
}
