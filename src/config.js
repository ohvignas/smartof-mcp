// Lecture et validation de la configuration depuis l'environnement.
const CLE_CANONIQUE = /^smk_[A-Za-z0-9_-]{43}$/;

const JWT = /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/;

export function loadConfig(env) {
  const baseUrl = (env.SMARTOF_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!baseUrl) {
    throw new Error("SMARTOF_BASE_URL est obligatoire (ex. https://europe-west3-<votre-instance>.cloudfunctions.net/external/api).");
  }
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:" || !url.hostname) {
    throw new Error("SMARTOF_BASE_URL doit être une URL https:// valide avec un hôte.");
  }
  if (url.username || url.password) {
    throw new Error("SMARTOF_BASE_URL ne doit pas contenir d'identifiants (utilisateur:mot de passe).");
  }

  const apiKey = (env.SMARTOF_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("SMARTOF_API_KEY est obligatoire (clé créée dans Paramètres de l'OF → Intégrations).");
  }
  if (!CLE_CANONIQUE.test(apiKey) && !JWT.test(apiKey)) {
    throw new Error("SMARTOF_API_KEY a un format invalide : attendu « smk_ » suivi de 43 caractères (ou un jeton JWT).");
  }

  return { baseUrl, apiKey, allowWrite: env.SMARTOF_ALLOW_WRITE === "true" };
}
