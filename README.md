# RevenelX Messaging

RevenelX Messaging is a team SMS platform built on Twilio. It has a shared inbox where conversations can be assigned and closed, bulk campaigns, cost and usage reports, invoices, driver recruitment proposals and a carrier dispatch agreement generator (both RevenelX Blue only; the dispatch agreement at `/dispatch-agreement` is open to every Blue user and generates the PDF in the browser, with nothing stored) and browser calling. One deployment serves two organizations, **RevenelX Green** and **RevenelX Blue**, and keeps their data separate.

| Piece | Code | Runs on |
| --- | --- | --- |
| Web app (Next.js 16, React 19) | `app/`, `components/`, `lib/` | Vercel |
| API and WebSocket hub (one Node process) | `backend/src/server.ts`, `backend/routes/`, `app/api/`, `lib/` | GCP VM behind Caddy, systemd service `revenelx-api` |
| Mobile app (Expo / React Native) | `../twiliomobile` (its own git repo) | iOS / Android |

[WEBSOCKET.md](WEBSOCKET.md) is the detailed reference for the socket protocol. This README covers the whole system and explains how it handles heavy message volume **without overloading MongoDB or crashing the server**.

---

## Contents

1. [Architecture](#1-architecture)
2. [Repository layout](#2-repository-layout)
3. [How a message flows](#3-how-a-message-flows)
4. [How realtime holds up at high volume](#4-how-realtime-holds-up-at-high-volume)
5. [Data model](#5-data-model)
6. [Organizations and access](#6-organizations-and-access)
7. [Running locally](#7-running-locally)
8. [Configuration](#8-configuration)
9. [Deployment](#9-deployment)
10. [Operations and maintenance](#10-operations-and-maintenance)
11. [Limits and known gaps](#11-limits-and-known-gaps)

---

## 1. Architecture

```text
   Browser (page from Vercel)          Mobile app (Expo)
            │                                 │
            │  REST  https://…/api/*   Authorization: Bearer <JWT>
            │  WS    wss://…/ws?token=<JWT>
            ▼                                 ▼
   ┌───────────────────────────────────────────────────┐
   │ Caddy · revenelx.duckdns.org · TLS · HTTP/1.1 only│
   └─────────────────────────┬─────────────────────────┘
                             ▼ 127.0.0.1:4000
   ┌───────────────────────────────────────────────────┐
   │ API process (backend/src/server.ts)               │
   │  • HTTP router → route handlers (lazy-loaded)     │
   │  • WebSocket hub: Map<socket, organizationId>     │
   │  • one shared MongoClient (pool ≤ 10)             │
   └────────┬──────────────────────────────┬───────────┘
            ▼                              ▲  webhooks: /api/twilio/incoming
      MongoDB Atlas                        │            /api/twilio/message-status
      (db "twilio-sms")                 Twilio ◄── REST: messages.create
```

Key decisions:

- **The browser calls the API directly.** `apiFetch()` sends every request to `backendOrigin()` (`lib/backend-url.ts`), so Vercel only serves pages. The API process imports the handler files under `app/api/` through its own route table, so the same code runs on the VM. `next.config.ts` rewrites old messaging and webhook URLs on Vercel to the API.
- **Messages change in exactly two places.** `saveMessage()` and `updateMessageStatus()` in `lib/db/messages.ts` handle every message write, and both publish a realtime event. Because every write passes through them, every connected client stays in sync.
- **One process owns every socket.** It is marked as the realtime hub at startup (`markRealtimeHub()`). Any other process that saves a message relays the event to the hub.

---

## 2. Repository layout

```text
twilio/
├── app/                      Next.js pages; app/api/* handlers (also mounted by the API)
├── components/               UI. ChatApp.tsx owns the inbox socket; Campaigns.tsx drives sends
├── hooks/                    useTwilioVoice, useIsMobile
├── lib/
│   ├── mongodb.ts            the one shared MongoClient
│   ├── realtime.ts           publish/subscribe and relay to the hub
│   ├── org-context.ts        per-request organization (AsyncLocalStorage)
│   ├── auth.ts               JWT sessions (jose, HS256, 7 days)
│   ├── campaigns.ts          campaign limits, error classification
│   └── db/                   all MongoDB access, one file per feature
├── backend/
│   ├── src/server.ts         HTTP server, router, WebSocket hub, graceful shutdown
│   ├── routes/               messaging, Twilio webhooks, campaign tick
│   └── deploy/               Caddyfile and systemd unit
├── .github/workflows/deploy-api.yml   deploys the API on every push to main
├── middleware.ts             JWT check for /api/* requests that reach Vercel
├── next.config.ts            rewrites messaging/webhook paths to the API
└── WEBSOCKET.md              socket protocol reference
```

Mobile app (`../twiliomobile`): `src/api.ts` is the REST client and holds the API base URL, `src/realtime.ts` holds the shared socket, `src/auth.tsx` handles login and keeps the token in SecureStore, and the screens are in `src/screens/*`.

> `../twilliomobile` (double "l") is an unmodified `create-expo-app` template. Nothing uses it.

---

## 3. How a message flows

### Inbound SMS

1. Twilio POSTs the message to `https://revenelx.duckdns.org/api/twilio/incoming`.
2. `validateTwilioRequest()` checks `X-Twilio-Signature` against both the request URL and `TWILIO_WEBHOOK_URL`. A bad signature gets `403`.
3. `resolveOrganizationForInboundSms()` chooses the organization. It picks the org that last messaged this customer, and if there is none, the org that owns the `To` number.
4. `saveMessage()` runs inside that organization's context. It:
   - creates the conversation if it is new, and reopens it if it was closed;
   - **upserts the message by Twilio `sid`** (unique index), so a retried webhook does nothing;
   - updates the conversation's summary fields (`lastMessageAt`, `lastBody`, `messageCount`, flags);
   - patches the API's in-memory inbox cache;
   - calls `publishRealtime()`.
5. The hub's `broadcast()` sends one small JSON frame to every open socket in that organization.
6. Each client moves that one conversation to the top of its list. **It does not refetch the list.**
7. The API answers Twilio with empty TwiML and `200`.

### Agent reply (`POST /api/send`)

1. The API rejects the send if a non-admin replies to a conversation assigned to someone else, or if the other organization owns the number.
2. It sends through Twilio `messages.create` with a status callback URL.
3. `saveMessage()` runs and triggers the same broadcast, so every other agent sees the reply live.
4. The first reply to an unassigned conversation assigns it to the agent who sent it.

### Delivery status

Twilio calls `/api/twilio/message-status`. `updateMessageStatus()` writes the new `status` and publishes a frame **without** `body` and `at`. Clients read that as "status changed". They reload a thread only if it is open for that contact. For campaign messages, the price and segment count are also copied to the recipient record for cost reports.

### Frame on the wire

```json
{"type":"message","organizationId":"revenelx-green","phone":"+15551234567",
 "direction":"inbound","body":"Hi","at":"2026-01-01T00:00:00.000Z"}
```

---

## 4. How realtime holds up at high volume

**In short:** each message is written to MongoDB once, and realtime delivery never reads it back. The server pushes small changes to sockets it keeps in memory. Lists are paginated and read from precomputed summaries. Long jobs run as short requests. The server, the sockets and the clients all recover on their own.

### 4.1 Realtime costs no database work

| Design | Where | Why it matters |
| --- | --- | --- |
| Events are pushed in-process at write time | `saveMessage()` → `publishRealtime()` → `broadcast()` | There are no change streams and no MongoDB polling. One event costs one `JSON.stringify` and one `send()` per open socket. |
| One socket per tab or device | `sockets: Map<WebSocket, organizationId>` in `server.ts` | The number of connections grows with users online, not with messages or conversations. |
| Frames carry only what changed | phone, direction, body, time | Clients patch one row. 500 messages a minute means 500 in-memory updates on each client, not 500 list fetches. |
| Organization filter at send time | `broadcast()` skips sockets of other orgs | There are no rooms to maintain, and nothing crosses organizations. |
| Socket auth needs no database | `verifySessionToken()` on upgrade (signed JWT) | A burst of reconnects, for example after a deploy, does not touch MongoDB. Only old tokens without `organizationId` cause a user lookup. |
| Compression off | `perMessageDeflate: false` | With deflate on, `ws` keeps a zlib context for each socket. Turning it off keeps memory and CPU per connection low, and the frames are small anyway. |
| Listener errors are contained | `publishRealtime()` catches each listener's error | One bad listener cannot block the others or fail the webhook. |
| The relay never throws | `relayRealtime()` → `POST /internal/realtime` | A non-hub process (such as Vercel) forwards events to the hub. The hub checks the secret with `timingSafeEqual`. If the relay fails, it is logged and nothing is thrown. |

**MongoDB cost of one inbound SMS** (none of these operations scans `messages`):

| Step | Operations |
| --- | --- |
| Find the organization | 1 indexed `findOne` on `messages` + 1 on `organizations` |
| `ensureOrganizations()`, called inside that lookup | 6 small writes on `organizations` and `users`. These can be removed; see [§11](#11-limits-and-known-gaps) |
| `saveMessage()` | 7 single-document operations on `conversations` and `messages` |
| Broadcast to every socket | **0** |

### 4.2 MongoDB: one pool, and summaries instead of scans

**One client per process** (`lib/mongodb.ts`)
- The client lives on `global`. While it connects, every caller waits on the same promise, so a burst of requests to a cold process opens one pool instead of one per request.
- `maxPoolSize: 10` per process (Atlas M0 allows 500 connections in total), `maxIdleTimeMS: 60 s`, `connectTimeoutMS: 10 s`, `serverSelectionTimeoutMS: 20 s`. Failures surface quickly, so waiting requests do not pile up.
- If the SRV URI fails (common with DNS on Windows), it closes that client and tries `MONGODB_URI_STANDARD`. A generation counter stops a connection that finishes during shutdown from being kept.
- **Rule:** never create a `MongoClient` anywhere else. Always call `getDb()`.

**The inbox never aggregates over messages**
- Each `conversations` document already holds its inbox row: `lastMessageAt`, `lastBody`, `lastDirection`, `messageCount`, the `hasInbound`/`hasOutbound`/`hasStopInbound`/`hasNonStopInbound` flags, assignment and close state.
- `recordMessageOnConversation()` keeps those fields current on every save:
  - it runs `$inc messageCount` only when the upsert actually inserted a new message;
  - the preview only moves forward, guarded by `lastMessageAt <= new date`, so a late webhook cannot put an older message on top.
- `GET /api/twilio/messages` reads these rows through the `{organizationId, lastMessageAt}` index. The old aggregation helpers (`aggregateInboxFast`, `aggregateContactConversationStats`, `getAllMessages`) are not called anywhere. **Keep it that way.**

**In-memory inbox cache** (`lib/db/inbox.ts`)
- There is one cache entry per organization. `saveMessage()` patches it in place (`noteCachedMessage()`), so the next list request needs no reload.
- Another process could also have saved messages. Before the cache is used, `mongoHasUnlistedMessages()` reads at most 100 message `sid`s from the last 10 minutes (projection only) and compares them with the ones the cache has seen. If any `sid` is new, the cache is rebuilt.
- Assigning or closing a conversation calls `invalidateInboxCache()`.

**Everything is paginated**

| List | Default | Server max | Method |
| --- | --- | --- | --- |
| Conversations | 25 (mobile asks for 30) | 50 | `page` / `limit` |
| Thread messages | 40 | 100 | keyset: `before=<ISO date>`; fetches `limit + 1` to know `hasMore` without counting |
| Campaigns | 10 | – | page |
| Campaign recipients | 20 | – | page, filtered by status |

A thread's total comes from the conversation's `messageCount`, not from `countDocuments`.

**Writes are idempotent and batched**
- Messages are upserted by unique `sid` with `$setOnInsert`, so Twilio retries and repeated status callbacks change nothing.
- Campaign recipients are inserted 1,000 at a time. If any batch fails, the batches already written are deleted. A campaign can have at most 5,000 recipients.
- Bulk summary updates use `bulkWrite` in chunks of 400–500 with `ordered: false`.

**Indexes** are created once per process (the `indexesEnsured` flags). Read paths start index creation without waiting for it to finish.

| Collection | Indexes |
| --- | --- |
| `messages` | `sid` (unique) · `dateCreated` · `{contactPhone, dateCreated}` in both directions · `{organizationId, contactPhone, dateCreated}` |
| `conversations` | `{organizationId, phone}` · `phone` · `id` (unique, sparse) · `{organizationId, lastMessageAt}` |
| `conversation_reads` | `{userId, contactPhone}` (unique) |
| `campaigns` | `updatedAt` · `{status, lockUntil}` · `{organizationId, updatedAt}` |
| `campaign_recipients` | `{campaignId, status, index}` · `{campaignId, index}` (unique) · `{phone, status, updatedAt}` |

**Heavy work stays off the request path.** At startup the API runs the small `ensureOrganizations()`. Fifteen seconds later, `scheduleHeavyDataMigration()` starts in the background. It fills in missing `organizationId` values, builds the organization indexes, and then sets `app_meta.org_data_migration_v1.done` so it never runs again. The API serves traffic the whole time.

### 4.3 Campaigns: thousands of sends without a background job

- **The client drives sending in short ticks.** The web page or the mobile app calls `POST /api/campaigns/:id/tick` in a loop. Each tick sends at most **5** messages (`CAMPAIGN_BATCH_SIZE`) and returns. No request runs long and nothing is queued in server memory. A restart loses nothing, because pending recipients are stored in MongoDB.
- **A lease lock stops double sends.** A tick claims the campaign with one atomic `findOneAndUpdate` that sets `lockToken` and `lockUntil = now + 60 s`, and only succeeds if no live lock exists. Before each recipient, `heartbeatSendLock()` extends the lease and checks that the campaign is still `sending`, so Pause takes effect within one message. If two tabs, or a tab and a phone, run the same campaign, the second one gets `stoppedReason: "locked"` and tries again after 800 ms.
- **Stalled campaigns are recovered.** Whenever campaigns are listed or opened, `reconcileStaleCampaigns()` looks for campaigns in `sending` with no update for 20 s and an expired lock. It marks each one `interrupted`, or `completed` if nothing is pending. Resume then continues with the recipients that remain.
- **Errors are classified** by `classifySendError()` in `lib/campaigns.ts`. A recipient error (invalid number, unsubscribed, landline…) marks that recipient `failed`, and sending continues. An account or system error (HTTP 429, 401, 403, 5xx, or Twilio 20xxx) ends the tick and marks the campaign `interrupted` with `lastError`. A Twilio rate limit therefore stops sending instead of piling on more requests.
- **Duplicates are skipped.** By default, numbers that have already received an outbound message are skipped, and so are numbers owned by the other organization.
- Every campaign send goes through `saveMessage()`, so campaign messages appear in the inbox live.

### 4.4 Keeping the API process alive

- Each route handler runs in a try/catch. An exception is logged and returns `500 {"error":"Internal server error"}`.
- Twilio webhooks return `200` with empty TwiML when the request cannot be parsed, so Twilio does not retry forever. They return `500` only when the message could not be saved. Twilio then retries, which is safe because saves are idempotent by `sid`.
- Socket errors are handled. Both `ws.on("error")` and `ws.on("close")` remove the socket from the map, so nothing leaks. In Node, an `error` event with no listener crashes the process. Sends skip any socket that is not `OPEN`.
- On upgrade, `socket.setTimeout(0)` stops Node's HTTP timeouts from closing long-lived sockets. A rejected upgrade gets a proper `401` or `403` response rather than a hung connection.
- Routes are imported the first time they are used (`load: () => import(...)`). Startup stays fast and unused code is never loaded.
- On `SIGTERM` or `SIGINT`, the API shuts down gracefully. It closes the sockets and the WebSocket server, stops accepting HTTP, closes the MongoDB client and exits. If that takes more than 5 s, it exits anyway.
- systemd restarts the service 3 s after any exit (`Restart=always`, `RestartSec=3`).

### 4.5 Clients recover on their own without flooding the server

**Web inbox** (`components/ChatApp.tsx`)
- There is one socket per tab. The effect depends only on `organizationId`, so changing filters or opening a thread does not reconnect.
- When the socket closes, the client reconnects after 2 s, then 4 s, 8 s, and 15 s from then on. If the socket never opened (the handshake is blocked), it retries every 15 s.
- While the socket is down, the client fetches page 1 every **12 s**. That polling stops as soon as the socket opens.
- After a reconnect, it fetches page 1 once to pick up anything it missed.
- Silent background refreshes never run two at a time; an overlapping request is merged into the one in flight (`listSilentInFlightRef`, `threadSilentInFlightRef`).
- The list is cached in `localStorage` (40 rows per filter, without message bodies), so the inbox appears instantly on reload.
- Browser notifications are de-duplicated by `phone:at`.

**Mobile** (`../twiliomobile/src/realtime.ts`)
- One socket serves the whole app, and each screen subscribes to a shared listener set.
- It uses the same backoff. It reconnects when the app returns to the foreground (`AppState` becomes `active`) and disconnects on logout.

Messages are stored before they are broadcast, and clients catch up when they reconnect. A server restart therefore delays updates by a few seconds but loses no messages.

---

## 5. Data model

Database: `twilio-sms`. Every phone number goes through `normalizePhone()` (`lib/phone.ts`) before any read or write.

| Collection | One document per | Main fields |
| --- | --- | --- |
| `messages` | SMS, in or out | `sid`, `organizationId`, `contactPhone`, `conversationId`, `from`, `to`, `body`, `direction`, `status`, `numMedia`, `mediaUrls`, `dateCreated` |
| `conversations` | organization + customer phone | `id` (UUID), `phone`, `contactName`, `last*` preview fields, `messageCount`, `has*` flags, `assignedTo*`, `closedAt`/`closedBy*`, `originatingCampaignId`/`Name` |
| `conversation_reads` | user + phone | `lastReadAt` (decides unread) |
| `campaigns` | campaign | `status`, `total`/`sent`/`failed`/`pending`, `lockToken`, `lockUntil`, `lastError` |
| `campaign_recipients` | campaign + recipient | `index`, `phone`, `name`, `status`, `sid`, `priceUsd`, `numSegments`, `error`, `attempts` |
| `organizations` | organization | `_id` = `revenelx-green` / `revenelx-blue`, `twilioFromNumber` |
| `users` | team member | `email`, `passwordHash` (bcrypt), `role` (`admin` / `employee`), `organizationId` |
| `app_meta` | flag | migration markers |
| `invoices`, `calls` | invoice / call | invoice generator and call history |
| `proposals` | proposal | Driver Recruitment Services Agreement generator (RevenelX Blue admins only; `/proposals`) |

Campaign status moves through `draft → sending → paused | interrupted → completed`.

---

## 6. Organizations and access

- **Sessions.** The JWT carries `userId`, `email`, `role`, `fullName`, `organizationId` and `organizationName`. It lasts 7 days and is signed with HS256 using `AUTH_SECRET`. The web app sends it as `Authorization: Bearer`, and also on the socket as `?token=`, because browsers cannot set headers on a WebSocket.
- **Data is scoped to one organization.** The API verifies the token once per request and runs the handler inside `runWithOrganizationId()` (AsyncLocalStorage). Database code filters with `organizationQuery()` and `requireOrganizationId()`. Both **throw** when no organization is set, so a query can never run without one by accident.
- **Each customer number belongs to one organization** (`lib/db/customer-org-lock.ts`). The first organization to message a number owns it, and the other one cannot message it. Inbound replies go to whichever org last messaged the customer, which lets Green and Blue share one Twilio number. Blue sends from `TWILIO_BLUE_FROM_NUMBER`, or from Green's number if that is not set.
- **Roles.** Admins see and reply to everything, and can run bulk sends and campaigns, assign conversations and view cost. Employees see and reply to conversations that are unassigned or assigned to them.

---

## 7. Running locally

You need Node **20.9 or later** (required by Next 16) and a MongoDB Atlas cluster.

```bash
cd twilio
npm install
cp backend/.env.example backend/.env     # API settings: fill in the values
cp .env.example .env.local               # Next.js settings
npm run dev:api                          # API + WebSocket on http://localhost:4000
npm run dev                              # web app on http://localhost:3000
```

- The API reads `backend/.env`, `backend/.env.local`, `.env` and `.env.local`, in that order. **The first file that sets a variable wins**, and real environment variables beat all of them.
- On localhost the web app uses `http://localhost:4000` and `ws://localhost:4000/ws` automatically.
- On Windows, SRV DNS often fails with `querySrv ECONNREFUSED`. Set `MONGODB_URI_STANDARD` (Atlas → Connect → Drivers, with SRV unticked). Locally on Windows, the code already uses `8.8.8.8` and `1.1.1.1` as DNS servers.
- To receive real SMS locally, expose port 4000 through a public tunnel and point the Twilio number's messaging webhook at `<tunnel>/api/twilio/incoming`. Set `TWILIO_WEBHOOK_URL` to the same URL, or signature checks will fail.

**Mobile app**

```bash
cd ../twiliomobile
npm install
npx expo start
```

`API_BASE` in `src/api.ts` points at production (`https://revenelx.duckdns.org`). To use a local API, change it to your machine's LAN address, for example `http://192.168.1.20:4000`. `app.json` already allows plain HTTP.

---

## 8. Configuration

**API** (`backend/.env` locally; `/opt/revenelx/backend/.env` on the VM)

| Variable | Required | Purpose |
| --- | --- | --- |
| `AUTH_SECRET` | yes | Signs JWTs and authenticates `/internal/realtime`. It must be **the same** on Vercel and on the API. |
| `MONGODB_URI` | yes* | Atlas SRV connection string |
| `MONGODB_URI_STANDARD` | * | Non-SRV connection string, tried first when not on Vercel |
| `MONGODB_DNS_SERVERS` | no | DNS servers used for SRV lookups, e.g. `8.8.8.8,1.1.1.1` |
| `HOST`, `PORT` (or `API_PORT`) | no | Listen address. Defaults to `localhost:4000` |
| `NODE_ENV` | no | `production` turns off the localhost CORS origins |
| `CORS_ORIGINS` | no | Extra allowed browser origins, comma-separated. The production Vercel origin is built in. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | yes | Twilio REST. The auth token also turns on webhook signature checks; **without it, webhooks are not verified**. |
| `TWILIO_FROM_NUMBER` | yes | Green's sending number |
| `TWILIO_BLUE_FROM_NUMBER` | no | Blue's own number. If unset, Blue uses Green's. |
| `TWILIO_WEBHOOK_URL` | yes | Public webhook URL. Used for signature checks and to build the status callback URL. |
| `TWILIO_MESSAGE_STATUS_WEBHOOK_URL`, `TWILIO_CALL_STATUS_WEBHOOK_URL` | no | Override the callback URLs derived from `TWILIO_WEBHOOK_URL` |
| `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_TWIML_APP_SID` | calling only | Browser voice calling |
| `TWILIO_MONTHLY_BUDGET_USD` | no | Budget shown in "Budget remaining" on the Cost tab |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | no | Creates the first admin, only when `users` is empty |

\* Set at least one of `MONGODB_URI` and `MONGODB_URI_STANDARD`.

**Web** (Vercel)

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | API origin. Defaults to `https://revenelx.duckdns.org` in production and `http://localhost:4000` locally. |
| `NEXT_PUBLIC_WS_URL` | Socket origin. If unset, it is derived from the API origin. Also turns on relay from Vercel to the hub. |
| `AUTH_SECRET` | `middleware.ts` uses it to verify JWTs on `/api/*` requests that reach Vercel |

Never commit `.env`, `.env.local` or `backend/.env`.

---

## 9. Deployment

**API (GCP VM).** A push to `main` runs `.github/workflows/deploy-api.yml`. It can also be started by hand from the Actions tab (**Run workflow**). It:
1. checks the secrets `VM_HOST`, `VM_USER` and `VM_SSH_KEY` and logs in over SSH. A refused key fails here, and the log prints the public key the VM must accept. Optional secrets: `VM_PORT` (default 22) and `VM_KNOWN_HOSTS` (pins the VM's host key);
2. pipes `backend/deploy/remote-deploy.sh` to the VM, which moves the service directory (the unit's `WorkingDirectory`, `/opt/revenelx`) and `~/revenelxapp/twilio-message-app` to `origin/main`. Hand edits on the VM are stashed and local commits are kept on a `pre-deploy-*` branch, so drift never blocks a deploy;
3. runs `npm ci` when `node_modules` was not built from the current `package-lock.json`. It installs into a temp directory and swaps it in only on success;
4. restarts `revenelx-api` and waits up to 60 s for `http://127.0.0.1:4000/health`. If it does not answer, the job fails and shows the last 60 lines of the service log;
5. if `backend/deploy/Caddyfile` differs from `/etc/caddy/Caddyfile`, validates it, installs it and reloads Caddy.

Any step that fails stops the deploy and shows up as a red job with the reason. The VM user needs passwordless `sudo`.

The systemd unit (`backend/deploy/revenelx-api.service`) runs `npm run start:api` from `/opt/revenelx` as `www-data`, reads its environment from `/opt/revenelx/backend/.env`, and has `Restart=always`.

Caddy (`backend/deploy/Caddyfile`) serves **HTTP/1.1 only**, with `flush_interval -1`. WebSocket upgrades over HTTP/2 or HTTP/3 never complete for this host, and the inbox would fall back to polling. **Do not turn h2 or h3 back on.**

**Web (Vercel)** deploys separately. Client-side changes, such as the socket client, ship with Vercel. Changes to the handshake, the router or the relay ship when the API restarts.

**Twilio console**
- Messaging webhook → `https://revenelx.duckdns.org/api/twilio/incoming` (POST)
- Voice: primary → `/api/twilio/incoming`, fallback → `/api/twilio/incomingcall`; the TwiML App voice URL → `/api/twilio/voice`
- Delivery status callbacks are attached to every send automatically.

---

## 10. Operations and maintenance

### Everyday commands (on the VM)

```bash
curl -s https://revenelx.duckdns.org/health        # {"ok":true}
sudo journalctl -u revenelx-api -f                 # live API log
sudo systemctl restart revenelx-api                # restart; clients reconnect on their own
sudo systemctl status caddy
```

The socket log lines are `[WS] Upgrade received`, `[WS] Origin rejected`, `[WS] Session rejected` and `[WS] Session accepted`. They never include the token.

### Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| The inbox only updates about every 12 s | The socket is not connected, so the fallback poll is running | Look in DevTools → Network → WS for a `101`. A `403` means the origin is not in `CORS_ORIGINS`. A `401` means the token is expired or `AUTH_SECRET` differs. A connection that never finishes means Caddy is serving h2/h3. |
| Twilio webhooks return `403` | The signature URL does not match | `TWILIO_WEBHOOK_URL` must match the URL Twilio calls exactly, scheme and host included |
| A message saved on Vercel never shows up live | The relay is not set up | Set `NEXT_PUBLIC_WS_URL` on Vercel and use the same `AUTH_SECRET` in both places |
| `MongoDB connection failed: querySrv …` | DNS blocks SRV lookups | Set `MONGODB_URI_STANDARD` and/or `MONGODB_DNS_SERVERS` |
| `MongoDB connection failed: … timed out` | Atlas network access | Allow the VM's IP (and your own IP for local work) in Atlas → Network Access |
| A campaign is stuck on "sending" | The sending tab or app was closed | Open the campaign list or the campaign. After 20 s it changes to `interrupted`; then press Resume. |
| A campaign stops with `lastError` | Twilio returned a system error (429, auth, 5xx) | Fix the cause (balance, credentials, rate), then Resume. Messages already sent are not sent again. |

### Changing the code safely

**To add an API route:**
1. Add it to the `routes` table in `backend/src/server.ts` (method, regex and lazy `import()`).
2. Read the session with `getSession()` and run the work inside `runWithOrganizationId(session.organizationId, …)`.
3. Filter every query with `organizationQuery()`.
4. If old URLs on Vercel should forward to it, add the path to `messagingPaths` in `next.config.ts`.

**To add a realtime event type:**
1. Extend `RealtimeEvent` in `lib/realtime.ts`.
2. Update `parseRelayEvent()` in `server.ts`. Today it rejects anything that is not `type: "message"`.
3. Handle the new type in `ChatApp.tsx` and in the mobile listeners. All of them currently ignore other types.

**Rules that keep the system fast and up.** Breaking one of these is how regressions get in:
- Do not read MongoDB while broadcasting. Put what clients need in the event.
- Do not aggregate or scan `messages` while handling a request. Read the `conversations` summary, and update it in `recordMessageOnConversation()` whenever you add a field.
- Paginate every list and cap `limit` on the server.
- Keep writes idempotent. Upsert by `sid`, and use `$setOnInsert` for fields set once.
- Keep each request short. Split long work into client-driven ticks with a lease lock, as campaigns do.
- Use `getDb()` only, and never a new `MongoClient`.
- Write every new socket or emitter handler with an `error` listener.

---

## 11. Limits and known gaps

| Area | Current behavior | Suggested next step |
| --- | --- | --- |
| Horizontal scaling | Sockets live in the memory of one API process, so a second instance behind a load balancer would miss events saved on the first | Before scaling out, add pub/sub between instances (for example Redis) and send `publishRealtime()` through it |
| Dead sockets | There is no ping/pong. Half-open connections stay in the map until TCP reports an error | Ping every 30 s and `terminate()` any socket that misses a pong |
| Unhandled rejections | `readBody()` and request construction run outside the try/catch in `handleHttp()`, and no process-level `unhandledRejection` handler exists. A client that aborts mid-upload could take the process down. systemd restarts it in 3 s, but every socket drops. | Move those calls inside the try, and add `.catch()` on `handleHttp()` |
| Repeated org sync | `getOrganizationById()` and `resolveOrganizationByTwilioNumber()` call `ensureOrganizations()` every time, which adds about 6 writes per inbound message and per send | Run it once per process at startup and remember that it ran |
| Large inboxes | The inbox cache holds every conversation of an organization, then filters and paginates in memory | Fine for thousands of conversations. For much larger orgs, filter and paginate in the MongoDB query. |
| Mobile list refresh | `MessagesScreen` fetches page 1 again on every realtime event; the web patches in place | Debounce the fetch, or patch in place like the web |
| Campaign progress | Sending depends on a page or the app staying open | For unattended sends, run the tick loop from a server-side worker that uses the same lease lock |
| Rate limiting | Login and the API have no rate limits | Add per-IP limits on `/api/auth/login` |
