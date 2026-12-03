import { timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { resolve } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import { NextRequest } from "next/server";
import { tokenFromHeaders, verifySessionToken } from "@/lib/auth";
import {
  ensureOrganizations,
  scheduleHeavyDataMigration,
} from "@/lib/db/organizations";
import { runWithOrganizationId } from "@/lib/org-context";
import { markRealtimeHub, subscribeRealtime, type RealtimeEvent } from "@/lib/realtime";
import { requestContext } from "@/lib/request-context";
import { closeMongoClient } from "@/lib/mongodb";

function loadEnvFile(filePath: string) {
  if (!existsSync(filePath)) return;
  const text = readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnvFile(resolve(process.cwd(), "backend/.env"));
loadEnvFile(resolve(process.cwd(), "backend/.env.local"));
loadEnvFile(resolve(process.cwd(), ".env"));
loadEnvFile(resolve(process.cwd(), ".env.local"));
markRealtimeHub();

const PORT = Number(process.env.PORT || process.env.API_PORT || 4000);
const HOST = process.env.HOST?.trim() || "localhost";

function onServerReady() {
  console.log(`API listening on http://localhost:${PORT}`);
  void ensureOrganizations()
    .then(() => {
      setTimeout(() => scheduleHeavyDataMigration(), 15_000);
    })
    .catch((error) => {
      console.error("API startup org sync failed:", error);
    });
}

function listen() {
  const local =
    HOST === "localhost" || HOST === "127.0.0.1" || HOST === "::1";

  if (!local) {
    server.listen(PORT, HOST, onServerReady);
    return;
  }

  // localhost on Windows is often ::1, while 127.0.0.1 is IPv4 only.
  server.listen({ port: PORT, host: "::", ipv6Only: false }, onServerReady);
}

type RouteHandler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> }
) => Promise<Response> | Response;

interface Route {
  method: string;
  pattern: RegExp;
  load: () => Promise<Record<string, unknown>>;
  params: (match: RegExpMatchArray) => Record<string, string>;
}

const routes: Route[] = [
  route("POST", /^\/api\/auth\/login$/, () => import("@/app/api/auth/login/route")),
  route("GET", /^\/api\/auth\/me$/, () => import("@/app/api/auth/me/route")),
  route("POST", /^\/api\/auth\/logout$/, () => import("@/app/api/auth/logout/route")),
  route("GET", /^\/api\/users$/, () => import("@/app/api/users/route")),
  route("POST", /^\/api\/users$/, () => import("@/app/api/users/route")),
  route("GET", /^\/api\/call$/, () => import("@/app/api/call/route")),
  route("POST", /^\/api\/send$/, () => import("@/backend/routes/send")),
  route("POST", /^\/api\/contacts$/, () => import("@/backend/routes/contacts")),
  route("POST", /^\/api\/conversations\/close$/, () => import("@/backend/routes/conversations/close")),
  route("POST", /^\/api\/conversations\/assign$/, () => import("@/backend/routes/conversations/assign")),
  route("GET", /^\/api\/twilio\/messages$/, () => import("@/backend/routes/twilio/messages")),
  route("POST", /^\/api\/twilio\/messages\/read$/, () => import("@/backend/routes/twilio/messages-read")),
  route("GET", /^\/api\/twilio\/messages\/thread$/, () => import("@/backend/routes/twilio/messages-thread")),
  route("GET", /^\/api\/twilio\/token$/, () => import("@/app/api/twilio/token/route")),
  route("GET", /^\/api\/twilio\/incoming$/, () => import("@/backend/routes/twilio/incoming")),
  route("POST", /^\/api\/twilio\/incoming$/, () => import("@/backend/routes/twilio/incoming")),
  route("GET", /^\/api\/twilio\/incomingcall$/, () => import("@/app/api/twilio/incomingcall/route")),
  route("POST", /^\/api\/twilio\/incomingcall$/, () => import("@/app/api/twilio/incomingcall/route")),
  route("GET", /^\/api\/twilio\/voice$/, () => import("@/app/api/twilio/voice/route")),
  route("POST", /^\/api\/twilio\/voice$/, () => import("@/app/api/twilio/voice/route")),
  route("GET", /^\/api\/twilio\/call-status$/, () => import("@/app/api/twilio/call-status/route")),
  route("POST", /^\/api\/twilio\/call-status$/, () => import("@/app/api/twilio/call-status/route")),
  route("GET", /^\/api\/twilio\/message-status$/, () => import("@/backend/routes/twilio/message-status")),
  route("POST", /^\/api\/twilio\/message-status$/, () => import("@/backend/routes/twilio/message-status")),
  route("GET", /^\/api\/overview$/, () => import("@/app/api/overview/route")),
  route("GET", /^\/api\/cost\/summary$/, () => import("@/app/api/cost/summary/route")),
  route("GET", /^\/api\/cost\/usage$/, () => import("@/app/api/cost/usage/route")),
  route("GET", /^\/api\/cost\/campaigns$/, () => import("@/app/api/cost/campaigns/route")),
  route("GET", /^\/api\/invoices$/, () => import("@/app/api/invoices/route")),
  route("POST", /^\/api\/invoices$/, () => import("@/app/api/invoices/route")),
  route("PUT", /^\/api\/invoices\/([^/]+)$/, () => import("@/app/api/invoices/[id]/route"), (m) => ({ id: m[1] })),
  route("DELETE", /^\/api\/invoices\/([^/]+)$/, () => import("@/app/api/invoices/[id]/route"), (m) => ({ id: m[1] })),
  route("GET", /^\/api\/proposals$/, () => import("@/app/api/proposals/route")),
  route("POST", /^\/api\/proposals$/, () => import("@/app/api/proposals/route")),
  route("PUT", /^\/api\/proposals\/([^/]+)$/, () => import("@/app/api/proposals/[id]/route"), (m) => ({ id: m[1] })),
  route("DELETE", /^\/api\/proposals\/([^/]+)$/, () => import("@/app/api/proposals/[id]/route"), (m) => ({ id: m[1] })),
  route("GET", /^\/api\/campaigns$/, () => import("@/app/api/campaigns/route")),
  route("POST", /^\/api\/campaigns$/, () => import("@/app/api/campaigns/route")),
  route("GET", /^\/api\/campaigns\/([^/]+)\/recipients$/, () => import("@/app/api/campaigns/[id]/recipients/route"), (m) => ({ id: m[1] })),
  route("GET", /^\/api\/campaigns\/([^/]+)\/cost$/, () => import("@/app/api/campaigns/[id]/cost/route"), (m) => ({ id: m[1] })),
  route("POST", /^\/api\/campaigns\/([^/]+)\/cost$/, () => import("@/app/api/campaigns/[id]/cost/route"), (m) => ({ id: m[1] })),
  route("POST", /^\/api\/campaigns\/([^/]+)\/tick$/, () => import("@/backend/routes/campaigns/tick"), (m) => ({ id: m[1] })),
  route("POST", /^\/api\/campaigns\/([^/]+)\/control$/, () => import("@/app/api/campaigns/[id]/control/route"), (m) => ({ id: m[1] })),
  route("GET", /^\/api\/campaigns\/([^/]+)$/, () => import("@/app/api/campaigns/[id]/route"), (m) => ({ id: m[1] })),
  route("DELETE", /^\/api\/campaigns\/([^/]+)$/, () => import("@/app/api/campaigns/[id]/route"), (m) => ({ id: m[1] })),
];

function route(
  method: string,
  pattern: RegExp,
  load: () => Promise<Record<string, unknown>>,
  params: (match: RegExpMatchArray) => Record<string, string> = () => ({})
): Route {
  return { method, pattern, load, params };
}

const PRODUCTION_WEB_ORIGINS = ["https://twilio-message-app-eb4l.vercel.app"];

function allowedOrigins(): string[] {
  const configured = process.env.CORS_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean) ?? [];
  const local =
    process.env.NODE_ENV === "production"
      ? []
      : [
          "http://localhost:3000",
          "http://127.0.0.1:3000",
          "http://localhost:3001",
          "http://127.0.0.1:3001",
        ];
  return [...new Set([...PRODUCTION_WEB_ORIGINS, ...configured, ...local])];
}

function isLocalHostname(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}

function isLocalBrowserOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      isLocalHostname(url.hostname)
    );
  } catch {
    return false;
  }
}

function requestHost(hostHeader: string | string[] | undefined): string {
  const host = (Array.isArray(hostHeader) ? hostHeader[0] : hostHeader) || "";
  return host.replace(/^\[|\]$/g, "").split(":")[0] ?? "";
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return false;
  if (allowedOrigins().includes(origin)) return true;
  try {
    const url = new URL(origin);
    return (
      url.protocol === "https:" &&
      (url.hostname === "twilio-message-app-eb4l.vercel.app" ||
        url.hostname.endsWith(".vercel.app") &&
          url.hostname.startsWith("twilio-message-app-eb4l"))
    );
  } catch {
    return false;
  }
}

function corsHeaders(origin: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Twilio-Signature",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  headers["Alt-Svc"] = "clear";
  if (isAllowedOrigin(origin) && origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Timing-Allow-Origin"] = origin;
  }
  return headers;
}

function applyHeaders(res: ServerResponse, headers: Record<string, string>) {
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
}

function publicUrl(req: IncomingMessage): string {
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto = (Array.isArray(protoHeader) ? protoHeader[0] : protoHeader) || "http";
  const hostHeader = req.headers["x-forwarded-host"] || req.headers.host || `localhost:${PORT}`;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader;
  return `${proto}://${host}${req.url || "/"}`;
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

const sockets = new Map<WebSocket, string>();

function realtimeSecretMatches(header: string | string[] | undefined): boolean {
  const expected = process.env.AUTH_SECRET?.trim() ?? "";
  const got = (Array.isArray(header) ? header[0] : header)?.trim() ?? "";
  if (!expected || !got) return false;
  const provided = Buffer.from(got);
  const actual = Buffer.from(expected);
  if (provided.length !== actual.length) return false;
  return timingSafeEqual(provided, actual);
}

function parseRelayEvent(raw: string): RealtimeEvent | null {
  try {
    const data = JSON.parse(raw) as Partial<RealtimeEvent>;
    if (data.type !== "message") return null;
    if (typeof data.phone !== "string" || !data.phone.trim()) return null;
    if (data.direction !== "inbound" && data.direction !== "outbound") return null;
    return {
      type: "message",
      phone: data.phone,
      direction: data.direction,
      ...(typeof data.organizationId === "string"
        ? { organizationId: data.organizationId }
        : {}),
      ...(typeof data.body === "string" ? { body: data.body } : {}),
      ...(typeof data.at === "string" ? { at: data.at } : {}),
    };
  } catch {
    return null;
  }
}

function broadcast(event: RealtimeEvent) {
  const payload = JSON.stringify(event);
  for (const [socket, organizationId] of sockets) {
    if (
      event.organizationId &&
      organizationId &&
      event.organizationId !== organizationId
    ) {
      continue;
    }
    if (socket.readyState === socket.OPEN) {
      socket.send(payload);
    }
  }
}

async function handleHttp(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  applyHeaders(res, corsHeaders(origin));

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (req.method === "POST" && url.pathname === "/internal/realtime") {
    if (!realtimeSecretMatches(req.headers["x-realtime-secret"])) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Unauthorized" }));
      return;
    }
    const event = parseRelayEvent((await readBody(req)).toString("utf8"));
    if (!event) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid realtime event" }));
      return;
    }
    broadcast(event);
    res.writeHead(204);
    res.end();
    return;
  }

  const match = routes.find(
    (entry) => entry.method === req.method && entry.pattern.test(url.pathname)
  );
  if (!match || !req.method) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }

  const found = url.pathname.match(match.pattern);
  const params = found ? match.params(found) : {};
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await readBody(req);
  const request = new NextRequest(publicUrl(req), {
    method: req.method,
    headers: req.headers as HeadersInit,
    body: body && body.length > 0 ? new Uint8Array(body) : undefined,
  });
  const isLoginPost =
    req.method === "POST" && url.pathname === "/api/auth/login";
  const token = tokenFromHeaders(
    request.headers.get("authorization"),
    request.headers.get("cookie")
  );
  const session =
    !isLoginPost && token ? await verifySessionToken(token) : null;
  const organizationId = session?.organizationId ?? null;

  try {
    const mod = await match.load();
    const handler = mod[req.method];
    if (typeof handler !== "function") {
      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Method not allowed" }));
      return;
    }
    const invoke = () =>
      (handler as RouteHandler)(request, { params: Promise.resolve(params) });
    const response = await requestContext.run(
      { token, organizationId },
      () =>
        organizationId
          ? runWithOrganizationId(organizationId, invoke)
          : invoke()
    );
    const payload = Buffer.from(await response.arrayBuffer());
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === "set-cookie") return;
      res.setHeader(key, value);
    });
    const setCookies = response.headers.getSetCookie?.() ?? [];
    if (setCookies.length > 0) res.setHeader("Set-Cookie", setCookies);
    applyHeaders(res, corsHeaders(origin));
    res.writeHead(response.status);
    res.end(payload);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
}

const server = createServer((req, res) => {
  void handleHttp(req, res);
});

const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

function rejectUpgrade(socket: Duplex, status: 401 | 403, reason: string) {
  if (socket.destroyed) return;
  const body = Buffer.from(reason);
  const title = status === 401 ? "Unauthorized" : "Forbidden";
  socket.end(
    `HTTP/1.1 ${status} ${title}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.length}\r\n\r\n${reason}`
  );
}

server.on("upgrade", (req, socket, head) => {
  socket.setTimeout(0);
  let url: URL;
  try {
    url = new URL(req.url || "/", "http://localhost");
  } catch {
    console.log("[WS] Upgrade received", {
      url: req.url?.split("?")[0],
      host: req.headers.host,
      origin: req.headers.origin,
      hasToken: false,
    });
    rejectUpgrade(socket, 401, "Unauthorized");
    return;
  }
  console.log("[WS] Upgrade received", {
    url: url.pathname,
    host: req.headers.host,
    origin: req.headers.origin,
    hasToken: Boolean(url.searchParams.get("token")),
  });
  if (url.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  const origin = req.headers.origin;
  const localServer = isLocalHostname(requestHost(req.headers.host));
  const originAllowed =
    !origin ||
    isAllowedOrigin(origin) ||
    (localServer && isLocalBrowserOrigin(origin));
  if (!originAllowed) {
    console.warn("[WS] Origin rejected", {
      origin,
      host: req.headers.host,
    });
    rejectUpgrade(socket, 403, "Forbidden");
    return;
  }
  const token = url.searchParams.get("token")?.trim() ?? "";
  void verifySessionToken(token)
    .then((session) => {
      if (socket.destroyed) return;
      socket.setTimeout(0);
      if (!session) {
        console.warn("[WS] Session rejected");
        rejectUpgrade(socket, 401, "Unauthorized");
        return;
      }
      console.log("[WS] Session accepted", {
        organizationId: session.organizationId,
      });
      wss.handleUpgrade(req, socket, head, (ws) => {
        sockets.set(ws, session.organizationId);
        ws.send(JSON.stringify({ type: "ready" }));
        ws.on("close", () => sockets.delete(ws));
        ws.on("error", () => sockets.delete(ws));
      });
    })
    .catch((error) => {
      console.error("WebSocket upgrade failed:", error);
      rejectUpgrade(socket, 401, "Unauthorized");
    });
});

subscribeRealtime(broadcast);

declare global {
  // eslint-disable-next-line no-var
  var _apiShutdownRegistered: boolean | undefined;
}

function registerApiShutdown(): void {
  if (global._apiShutdownRegistered) return;
  global._apiShutdownRegistered = true;

  let started = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (started) return;
    started = true;
    console.log(`API shutting down (${signal})`);

    let finished = false;
    let forceTimer: ReturnType<typeof setTimeout> | undefined;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (forceTimer) clearTimeout(forceTimer);
      void closeMongoClient()
        .catch((error) => {
          console.error("MongoDB shutdown close failed:", error);
        })
        .finally(() => {
          process.exit(0);
        });
    };

    forceTimer = setTimeout(finish, 5_000);
    forceTimer.unref();

    for (const socket of sockets.keys()) {
      socket.close();
    }
    wss.close();
    server.close(finish);
  };

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

registerApiShutdown();
listen();
