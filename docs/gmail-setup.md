# Gmail setup

The Ordering agent can email suppliers from the restaurant's own Gmail and read their replies
and invoices. This sets it up for the demo: a Google Cloud project in testing mode, free, for up
to 100 test users. Takes about 15 minutes.

## How it works

- The owner clicks **Connect** on the Gmail tile (Integrations page) and allows Resto to read and
  send mail. Resto stores the Google refresh token encrypted (AES-256-GCM, `RESTO_ENCRYPTION_KEY`).
- Suppliers whose preferred channel is `email` get orders, follow-ups and credit requests from
  that Gmail address. Each order has its own thread; the subject carries the order reference
  (`Order PO-7K2M9X · Zingerman's Deli · delivery Fri, Mar 13`).
- New inbox mail is checked every minute while the app is open (and by Inngest when it runs), or
  instantly with Pub/Sub push. Only mail from a known supplier address is read and stored:
  replies go to 5.4 (track order), and PDF or photo attachments, or an email whose subject says
  "invoice", go to 5.6 (match invoice). Everything else in the inbox is ignored.
- Scopes: `gmail.readonly` and `gmail.send`. Reading is a Google "restricted" scope: fine in
  testing mode; a public launch needs Google verification and a CASA security assessment.

## 1. Google Cloud project

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a project (e.g.
   `resto-demo`).
2. **APIs & Services → Library**: enable the **Gmail API**.

## 2. OAuth consent screen

1. **APIs & Services → OAuth consent screen** (Google Auth Platform): user type **External**,
   app name `Resto`, your email as support and developer contact.
2. **Data access → Add or remove scopes**: add `.../auth/gmail.readonly` and
   `.../auth/gmail.send`.
3. **Audience**: leave the app in **Testing** and add every Gmail account that will connect, plus
   nothing else. (Supplier accounts don't need to be test users; only mailboxes that connect.)

Testing-mode refresh tokens expire after 7 days. When that happens the Gmail tile says to
reconnect; click **Reconnect**.

## 3. OAuth client

1. **APIs & Services → Credentials → Create credentials → OAuth client ID**, type **Web
   application**.
2. Authorised redirect URI: `http://localhost:3000/api/integrations/gmail/callback` (and your
   deployed URL's `/api/integrations/gmail/callback` if you deploy).
3. Copy the client ID and secret.

## 4. Environment

In `.env` (or `apps/web/.env.local`):

```bash
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
RESTO_ENCRYPTION_KEY=$(openssl rand -base64 32)   # paste the output, keep it stable
APP_URL=http://localhost:3000
```

Restart `pnpm dev`. Open the app at the same address as `APP_URL` (the sign-in cookie is tied to
it), go to **Integrations → Gmail → Connect**, and allow both permissions.

## 5. Point a supplier at an inbox you can reply from

The seeded suppliers use WhatsApp. Switch one to email, using a teammate's address as the
"supplier":

```bash
curl -X PATCH localhost:3000/api/suppliers/coastal-dairy \
  -H 'Content-Type: application/json' \
  -d '{"email":"teammate@gmail.com","preferredChannel":"email"}'
```

(`GET /api/suppliers` lists the ids.) Then on Home, **Run the Ordering agent**, approve the Coastal
Dairy order if it asks, and once the 5-minute undo window closes the agent sends it (with
`pnpm dev:inngest` running; otherwise press **Send now** on the order). It arrives in the
teammate's inbox. Reply from there ("Confirmed, driver at 7am", or "only 10 gal of milk") and within a
minute the order page shows the reply and the updated status. Reply with an invoice PDF or photo
(needs `ANTHROPIC_API_KEY`), or an email titled "Invoice …" with lines like
`Whole milk 12 x $3.40 $40.80` and a `Total`, and it appears under Invoices, matched to the order.

## 6. Optional: instant push with Pub/Sub

Polling is enough for a demo. For instant delivery (needs a public URL, e.g. ngrok, and Google
may ask for a billing account; usage stays in the free tier):

1. Enable the **Cloud Pub/Sub API**, create a topic, e.g. `gmail-resto`.
2. On the topic, **Add principal** `gmail-api-push@system.gserviceaccount.com` with role
   **Pub/Sub Publisher** (lets Gmail publish to it).
3. Create a service account for push auth, e.g. `gmail-push@<project>.iam.gserviceaccount.com`.
4. Create a **push** subscription on the topic: endpoint
   `https://<your-public-url>/api/webhooks/gmail`, **Enable authentication** with that service
   account, audience = the endpoint URL.
5. Set:

   ```bash
   PUBLIC_URL=https://<your-public-url>
   GMAIL_PUBSUB_TOPIC=projects/<project>/topics/gmail-resto
   GMAIL_PUSH_SERVICE_ACCOUNT=gmail-push@<project>.iam.gserviceaccount.com
   ```

6. Reconnect Gmail (connecting starts the watch). Inngest renews it daily before it lapses
   after 7 days.

## Troubleshooting

- **"Gmail isn't set up on this server"**: `GOOGLE_CLIENT_ID` isn't set where `next dev` runs.
- **"The sign-in expired"**: the browser opened the app on a different host than `APP_URL`.
- **`access_denied` / "app not verified"**: add the Gmail account as a test user (step 2.3).
- **Gmail tile shows an error**: access was revoked or the testing-mode token expired;
  click **Reconnect**.
- **Replies don't show up**: check the supplier's email in `GET /api/suppliers` matches the
  sender exactly, and use **Check mail now** on the Gmail tile.
