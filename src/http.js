// Mode web : expose le serveur MCP sur https://<hôte>/<code-secret>/mcp (transport Streamable HTTP, sans session).
import http from "node:http";
import { timingSafeEqual, randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";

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
  const sessions = new Map();
  const srv = http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    let corps;
    res.on("finish", () => {
      if (url.pathname === "/health") return;
      const p = url.pathname.split(token).join("<code>");
      const m = Array.isArray(corps) ? corps.map((x) => x?.method).join(",") : corps?.method;
      console.error(`${new Date().toISOString()} ${req.method} ${p} ${m || ""} → ${res.statusCode} (${req.headers["user-agent"] || "?"}, accept=${req.headers.accept || "-"}, proto=${req.headers["mcp-protocol-version"] || "-"})`);
    });
    if (process.env.SMARTOF_DEBUG) { const h = { ...req.headers }; delete h.authorization; delete h.cookie; console.error("HEADERS", req.method, JSON.stringify(h)); }
    if (url.pathname === "/health") { res.writeHead(200); res.end("ok"); return; }
    if (!egal(url.pathname, chemin)) { repondre(res, 404, { error: "introuvable" }); return; }
    const sid = req.headers["mcp-session-id"];
    const existant = sid ? sessions.get(sid) : undefined;
    if (req.method === "POST") {
      try { corps = await lireCorps(req); } catch (e) { repondre(res, 400, { error: e.message }); return; }
    } else if (req.method !== "GET" && req.method !== "DELETE") {
      res.writeHead(405, { Allow: "GET, POST, DELETE" }); res.end(); return;
    }
    try {
      if (existant) { await existant.handleRequest(req, res, corps); return; }
      if (sid) { repondre(res, 404, { jsonrpc: "2.0", error: { code: -32001, message: "Session introuvable" }, id: null }); return; }
      if (req.method !== "POST" || !(Array.isArray(corps) ? corps.some(isInitializeRequest) : isInitializeRequest(corps))) {
        repondre(res, 400, { jsonrpc: "2.0", error: { code: -32000, message: "Session requise" }, id: null }); return;
      }
      const server = buildServer();
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => { sessions.set(id, transport); },
      });
      transport.onclose = () => { if (transport.sessionId) sessions.delete(transport.sessionId); server.close(); };
      await server.connect(transport);
      await transport.handleRequest(req, res, corps);
    } catch {
      if (!res.headersSent) repondre(res, 500, { error: "erreur interne" });
    }
  });
  srv.listen(port, host);
  return srv;
}
