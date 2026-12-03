# Inbox WebSocket

The messages inbox uses one WebSocket for live updates. The browser loads the conversation list once with `GET /api/twilio/messages`. After that, new and updated messages arrive on the socket. A 12-second poll of that same list runs only while the socket is not open.

The browser page is the Next.js app. The socket lives on the standalone API (`backend/src/server.ts`), not in a Next.js route. Production pages connect to `wss://revenelx.duckdns.org/ws`. Local pages connect to `ws://localhost:4000/ws`.

## Connection URL

`wsBase()` in `lib/api-client.ts` chooses the socket origin:

1. `NEXT_PUBLIC_WS_URL` wins when it is an absolute `ws://` or `wss://` URL.
2. On an HTTPS page, a configured `ws://` URL is rewritten to `wss://`.
3. A localhost socket URL is ignored when the page itself is not on localhost.
4. Otherwise the origin is derived from `backendOrigin()` in `lib/backend-url.ts`. `https://` becomes `wss://`. `http://` becomes `ws://`, except on an HTTPS page, where the client skips the socket and uses polling.

`backendOrigin()` uses `NEXT_PUBLIC_API_URL` when it is set. On localhost it uses `http://localhost:4000`. In production it uses `https://revenelx.duckdns.org`.

The inbox opens:

```text
${wsBase()}/ws?token=${encodeURIComponent(sessionJwt)}
```

The session JWT is the same value stored in `localStorage` under `revenelx-token` and sent as `Authorization: Bearer` on API requests. Browsers cannot set that header on a WebSocket, so the token is passed in the query string. Do not log the token.

## Handshake

Caddy terminates TLS and proxies `revenelx.duckdns.org` to `127.0.0.1:4000`. `backend/deploy/Caddyfile` serves the site over HTTP/1.1 only and flushes the proxy immediately. That keeps the browser on a normal `Upgrade` request. HTTP/2 and HTTP/3 WebSocket attempts to this host do not finish, which leaves the inbox on the poll.

The API listens for HTTP `upgrade` events in `backend/src/server.ts`:

| Result | When |
| --- | --- |
| 101 Switching Protocols | Path is `/ws`, the origin is allowed, and `verifySessionToken` accepts the token |
| 401 | The token is missing or rejected |
| 403 | The `Origin` header is present and not allowed |
| Connection destroyed | The path is not `/ws` |

Allowed origins are the production Vercel host (`https://twilio-message-app-eb4l.vercel.app` and its preview hosts), anything in `CORS_ORIGINS`, and localhost when the API itself is bound to localhost. A missing `Origin` is allowed so non-browser clients can connect.

On success the server stores the socket under the session's `organizationId` and sends:

```json
{"type":"ready"}
```

Per-message compression is off. The upgrade socket timeout is cleared so a long-lived connection is not cut off by Node's HTTP timeouts.

These lines are written to the API log. They never include the token:

- `[WS] Upgrade received` with path, host, origin, and whether a token was present
- `[WS] Origin rejected`
- `[WS] Session rejected`
- `[WS] Session accepted` with `organizationId`

A healthy browser row shows status **101** and stays open. Chrome's timing panel can show `Data N/A` and a clock time for an open cross-origin socket. That is not a failed handshake. `WebSocket connection to 'wss://…' failed` means the handshake did not finish, and the inbox will poll.

## Events

Anything that saves or updates a message calls `publishRealtime()` in `lib/realtime.ts`.

`saveMessage()` in `lib/db/messages.ts` publishes:

```json
{
  "type": "message",
  "organizationId": "…",
  "phone": "+1…",
  "direction": "inbound",
  "body": "…",
  "at": "2026-01-01T00:00:00.000Z"
}
```

Status updates publish `type`, `phone`, and `direction` only. They do not include `body` or `at`.

`publishRealtime` notifies listeners in the current process. The API process calls `markRealtimeHub()` at startup and subscribes one listener, `broadcast`. `broadcast` sends the JSON to every open socket. If the event has an `organizationId`, sockets for other organizations are skipped.

If some other process saves a message (for example a Next.js server that still handles a webhook), it does not hold the browser sockets. When `NEXT_PUBLIC_WS_URL` is set and the process is not the hub, `publishRealtime` also POSTs the event to `http(s)://<ws-host>/internal/realtime` with the header `x-realtime-secret: AUTH_SECRET`. The hub checks that header, then broadcasts. The hub does not relay to itself.

## Inbox client

`components/ChatApp.tsx` owns the socket. The effect depends on `organizationId`. It does not reconnect when filters, the open thread, or the relative-time clock change.

Lifecycle:

1. One initial `GET /api/twilio/messages?page=1&limit=25` loads the list. That request is not the poll.
2. The effect opens a single socket if `wsBase()` and a session token exist. It will not open a second socket while the first is `CONNECTING` or `OPEN`.
3. `onopen` clears the fallback poll. The first successful open does not fetch the list again. A later reconnect fetches page 1 once, to catch messages missed while the socket was down.
4. `onmessage` ignores anything whose `type` is not `message`. A frame with a phone updates that one conversation in memory and in the open-inbox cache. It does not refetch the whole list. An inbound body can raise a browser notification. A status frame with no `body` and no `at`, for the conversation that is open, reloads that thread only.
5. `onclose` starts the fallback poll and schedules another connection. If the socket never opened, the next try is in 15 seconds. If it had opened, the delay backs off from 1 second up to 15 seconds.
6. On unmount the poll and the retry timer are cleared. The socket is closed only if it is already `OPEN`. A socket that is still connecting is left alone so the browser does not report that it was closed before the handshake finished.

There is no `onerror` handler that closes the socket. A refused handshake surfaces as `onclose`, which starts the poll and the retry.

## Polling backup

`INBOX_FALLBACK_POLL_MS` is 12 seconds. The interval is created only when the socket is missing or has closed. Each tick does nothing if the socket is `OPEN`.

The tick calls `GET /api/twilio/messages?page=1&limit=25` in the background. On the closed-conversation filter it uses the open-inbox notification poll instead of replacing the list. The one-minute timer in the inbox only refreshes relative timestamps such as "5 minutes ago". It does not call the API.

While the socket stays up, that list endpoint should appear once per page load, plus once after a reconnect.

## Local and production

Run the API with `npm run dev:api` (port 4000) and the Next app with `npm run dev`. Sign-in and inbox requests go to the API. The socket is `ws://localhost:4000/ws`.

Production messaging webhooks and the socket must be the same API process. Point Twilio at `https://revenelx.duckdns.org/api/twilio/incoming`. A save on Vercel reaches browsers only when that Vercel process can relay to `/internal/realtime` with `AUTH_SECRET`.

Pushing to `main` restarts `revenelx-api` and, when Caddy is installed, installs `backend/deploy/Caddyfile` and reloads Caddy. The Vercel site is a separate deploy. The inbox client changes with the frontend deploy. The handshake and the relay change when the API process restarts.
