#!/usr/bin/env node
// Connecteur MCP SmartOF (API REST v2). Transport stdio : lancé par Claude sur ta machine.
import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadConfig } from "./src/config.js";
import { createClient } from "./src/client.js";
import { registerTools } from "./src/tools.js";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

function echec(e, cle) {
  let message = e instanceof Error ? e.message : String(e);
  if (cle) message = message.split(cle).join("[clé masquée]");
  console.error(message);
  process.exit(1);
}

let cle;
try {
  const config = loadConfig(process.env);
  cle = config.apiKey;
  const api = createClient({ baseUrl: config.baseUrl, apiKey: config.apiKey });
  const server = new McpServer({ name: "smartof", version });
  registerTools(server, api, { allowWrite: config.allowWrite });
  await server.connect(new StdioServerTransport());
  console.error(`SmartOF MCP démarré (${new URL(config.baseUrl).host}, écriture ${config.allowWrite ? "activée" : "désactivée"}).`);
} catch (e) {
  echec(e, cle);
}

process.on("unhandledRejection", (e) => echec(e, cle));
