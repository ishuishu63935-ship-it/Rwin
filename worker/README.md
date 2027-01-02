# RWIN membership Worker

Free automatic membership activation on Cloudflare Workers. No Firebase Blaze plan is required.

## What it does

- `GET /health` → `{ "ok": true, "status": "healthy" }`
- `POST /topmate-webhook` → Topmate purchase webhook
- `POST /claim` → signed-in RWIN user claims a pending membership
- `POST /test` → owner test purchase for an email + plan
- `GET /bot/status` → signed-in companion-chat access and daily remaining messages
- `POST /bot/chat` → talk-only Raij/Naffy reply
- `POST /bot/voice` → transcribe a voice note, then reply

## Secrets

```bash
cd worker
npx wrangler secret put TOPMATE_WEBHOOK_KEY
npx wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON
```

`FIREBASE_SERVICE_ACCOUNT_JSON` is the full Firebase service-account JSON. Create it in Firebase Console → Project settings → Service accounts → Generate new private key. Spark projects can still create this key. Use the Firebase Admin SDK account so the Worker can read Auth users and write Firestore.

Companion chat uses the existing service-account secret. No extra bot secret is required. After deploy, confirm `wrangler.toml` still has the Workers AI binding `AI`, KV binding `BOT_NEWS`, and the 3x daily news cron.

## Deploy

```bash
cd worker
npx wrangler login
npx wrangler deploy
```

Wrangler prints a URL such as `https://rwin-membership.<your-subdomain>.workers.dev`.

## After deploy

1. `js/config.js` already points `workerUrl` at `https://rwin-membership.ishuishu63935.workers.dev`.
2. Ask Topmate to POST purchases to:
   `https://rwin-membership.<your-subdomain>.workers.dev/topmate-webhook`
3. Send the same `TOPMATE_WEBHOOK_KEY` as header `TOPMATE_WEBHOOK_KEY` or `X-Topmate-Webhook-Key`. If Topmate cannot send headers, use:
   `https://rwin-membership.<your-subdomain>.workers.dev/topmate-webhook?key=YOUR_KEY`

## Owner test

```bash
curl -X POST "https://rwin-membership.<your-subdomain>.workers.dev/test" \
  -H "Content-Type: application/json" \
  -H "TOPMATE_WEBHOOK_KEY: YOUR_KEY" \
  -d '{"email":"buyer@example.com","plan":"Starter"}'
```

If that email already has an RWIN account, membership turns on immediately. If not, the Worker stores `pendingMemberships/{email}` and the site claims it after the buyer signs in.

## Unit tests

```bash
cd worker
npm test
```
