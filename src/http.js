// Mode web : expose le serveur MCP sur https://<hôte>/<code-secret>/mcp (transport Streamable HTTP, sans session).
import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const MAX_BODY = 1_000_000;

function egal(a, b) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function lireCorps(req) {
  return new Promise((resolve, reject) => {
    let taille = 0;
    const morceaux = [];
    req.on("data", (c) => {
      taille += c.length;
      if (taille > MAX_BODY) { reject(new Error("corps trop volumineux")); req.destroy(); return; }
      morceaux.push(c);
    });
    req.on("end", () => {
      const texte = Buffer.concat(morceaux).toString("utf8");
      try { resolve(texte ? JSON.parse(texte) : undefined); } catch { reject(new Error("JSON invalide")); }
    });
    req.on("error", reject);
  });
}

function repondre(res, status, corps) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(corps));
}

/**
 * Démarre le serveur web. `buildServer()` doit renvoyer un McpServer neuf (un par requête).
 * Renvoie le http.Server (déjà en écoute).
 */
export function startHttp({ buildServer, token, port = 3000, host = "0.0.0.0" }) {
  const chemin = `/${token}/mcp`;
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    let corps;
    res.on("finish", () => {
      if (url.pathname === "/health") return;
      const p = url.pathname.split(token).join("<code>");
      const m = Array.isArray(corps) ? corps.map((x) => x?.method).join(",") : corps?.method;
      console.error(`${new Date().toISOString()} ${req.method} ${p} ${m || ""} → ${res.statusCode} (${req.headers["user-agent"] || "?"}, accept=${req.headers.accept || "-"}, proto=${req.headers["mcp-protocol-version"] || "-"})`);
    });
    if (url.pathname === "/health") { res.writeHead(200); res.end("ok"); return; }
    if (!egal(url.pathname, chemin)) { repondre(res, 404, { error: "introuvable" }); return; }
    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST" });
      res.end();
      return;
    }
    try { corps = await lireCorps(req); } catch (e) { repondre(res, 400, { error: e.message }); return; }
    const server = buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: false });
    res.on("close", () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, corps);
    } catch {
      if (!res.headersSent) repondre(res, 500, { error: "erreur interne" });
    }
  });
  srv.listen(port, host);
  return srv;
}
