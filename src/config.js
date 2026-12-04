// Lecture et validation de la configuration depuis l'environnement.
const CLE_CANONIQUE = /^smk_[A-Za-z0-9_-]{43}$/;

export function loadConfig(env) {
  const baseUrl = (env.SMARTOF_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error("SMARTOF_BASE_URL est obligatoire (ex. https://mon-of.smartof.fr).");
  }
  if (!/^https:\/\/[^/\s]+/.test(baseUrl)) {
    throw new Error("SMARTOF_BASE_URL doit commencer par https://.");
  }

  const apiKey = (env.SMARTOF_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("SMARTOF_API_KEY est obligatoire (clé créée dans Paramètres de l'OF → Intégrations).");
  }
  if (!CLE_CANONIQUE.test(apiKey) && !apiKey.startsWith("eyJ")) {
    throw new Error("SMARTOF_API_KEY a un format invalide : attendu « smk_ » suivi de 43 caractères (ou un jeton JWT).");
  }

  return { baseUrl, apiKey, allowWrite: env.SMARTOF_ALLOW_WRITE === "true" };
}
