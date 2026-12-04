#!/usr/bin/env node
// Connecteur MCP SmartOF (API REST v2).
// Par défaut : transport stdio, lancé par Claude sur ta machine.
// SMARTOF_TRANSPORT=http : serveur web sur /<SMARTOF_MCP_TOKEN>/mcp (port PORT, 3000 par défaut).
import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./src/config.js";
import { createClient } from "./src/client.js";
import { registerTools } from "./src/tools.js";
import { startHttp } from "./src/http.js";
import { lireReglages, reglagesEnEnv } from "./src/store.js";
import { COMMANDES, lancerCommande } from "./src/cli.js";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

function echec(e, cle) {
  let message = e instanceof Error ? e.message : String(e);
  if (cle) message = message.split(cle).join("[clé masquée]");
  console.error(message);
  process.exit(1);
}

const commande = process.argv[2];
if (commande && COMMANDES.includes(commande)) {
  await lancerCommande(commande, process.argv.slice(3));
  process.exit(process.exitCode || 0);
}

// Réglages enregistrés par « setup », l'environnement reste prioritaire.
const env = { ...reglagesEnEnv(lireReglages()), ...process.env };

let cle;
try {
  const config = loadConfig(env);
  cle = config.apiKey;
  const api = createClient({ baseUrl: config.baseUrl, apiKey: config.apiKey });
  const buildServer = () => {
    const server = new McpServer({ name: "smartof", version });
    registerTools(server, api, { allowWrite: config.allowWrite });
    return server;
  };
  const mode = `${new URL(config.baseUrl).host}, écriture ${config.allowWrite ? "activée" : "désactivée"}`;
  if (env.SMARTOF_TRANSPORT === "http") {
    const token = env.SMARTOF_MCP_TOKEN || "";
    if (!/^[A-Za-z0-9_-]{24,}$/.test(token)) {
      throw new Error("SMARTOF_MCP_TOKEN est obligatoire en mode http : au moins 24 caractères (lettres, chiffres, - ou _). Exemple : openssl rand -hex 24");
    }
    const port = Number(env.PORT) || 3000;
    startHttp({ buildServer, token, port, host: env.HOST || "127.0.0.1" });
    console.error(`SmartOF MCP (web) démarré sur le port ${port}, chemin /<code-secret>/mcp (${mode}).`);
  } else {
    await buildServer().connect(new StdioServerTransport());
    console.error(`SmartOF MCP démarré (${mode}).`);
  }
} catch (e) {
  echec(e, cle);
}

process.on("unhandledRejection", (e) => echec(e, cle));
