# Digital store

Sell software online. A buyer pays with bKash, gets a license key, and downloads your app from a protected page.

No packages to install. It needs only Node.js 18 or newer.

## What it does

- Storefront with a glowing video/aurora hero, product search, product pages and checkout.
- Order page that updates by itself and shows the license key once payment is confirmed.
- Download page. Buyers enter their key, and the server streams the file. The real file link is never shown to the buyer, and revoked keys stop working.
- License check for your app: `POST /api/license/verify` with `{"key": "...", "machineId": "..."}`. It limits how many devices can use one key.
- Admin dashboard at `/admin.html`: add and edit products, approve or reject payments, revoke keys, backup and restore.

## Two payment modes

Set `PAYMENT_MODE` in your environment variables.

**`manual` (works today, no bKash merchant account)**
The buyer sends money to your bKash number, then enters their number and TrxID. The order shows "Check payment" in your admin. You confirm the money arrived in your bKash app, then click **Approve and issue key**. The buyer's order page then shows the key. This is not instant, because a person (you) checks each payment.

**`bkash` (fully automatic)**
The buyer pays inside bKash checkout. The server confirms the payment with bKash and issues the key in seconds, with no action from you. This needs a bKash merchant account and its API credentials: `BKASH_USERNAME`, `BKASH_PASSWORD`, `BKASH_APP_KEY`, `BKASH_APP_SECRET`. Start with bKash's sandbox, which is the default `BKASH_BASE_URL`. Before going live, compare `server.js` (search for `tokenized/checkout`) with bKash's current official developer documentation and use the production base URL they give you. This code has been tested only against a mock of the bKash API, not against bKash itself.

## Deploy from GitHub (free)

GitHub stores your code, but GitHub Pages can only host static sites, so it cannot run this server. Put the code on GitHub, then let a free host run it from your repository.

1. Create a **private** GitHub repository and upload this folder's contents.
2. Create an account on [Render](https://render.com), choose **New > Web Service**, and connect the repository. (Or use **New > Blueprint** to read `render.yaml`.)
   - Runtime: Node
   - Build command: leave empty (or `echo ok`)
   - Start command: `node server.js`
3. Add environment variables from `.env.example`. At minimum: `ADMIN_PASSWORD`, `SESSION_SECRET`, `BASE_URL` (the https address Render gives you).
4. Open `https://your-address/admin.html`, sign in, and add your product.

### Important limits of free hosting

- **Data can be erased.** Free web services usually have a temporary disk. A restart or redeploy can wipe orders and license keys. Open Admin > Backup and **download a backup after every few sales**. You can restore it from the same page. For real business use, add a persistent disk (a paid plan on most hosts) and set `DATA_DIR` to it, or replace the small storage block at the top of `server.js` with a real database.
- Free services sleep after a period of no visits, so the first visit can take about a minute.
- Uploaded product files in `private-files/` are also lost on restart. Use the Download URL option instead (below).

## Where to keep the app file

In the product form, use **Download URL**. Buyers never see it. The server fetches the file and passes it on after checking the key.

- **A private GitHub release (good fit).** Upload your app as a release asset in a private repository. Create a fine-grained GitHub token with read access to that repository's contents, and set it as `GITHUB_TOKEN`. Use the asset's API address as the Download URL:
  `https://api.github.com/repos/OWNER/REPO/releases/assets/ASSET_ID`
- Any other https file link (Google Drive direct link, Cloudflare R2, etc.) also works. Anyone who learns that link can download without a key, so prefer private storage.

## Using the license key in your app

Call this when the app starts:

```
POST https://your-store/api/license/verify
{"key": "ABCDE-FGHJK-LMNPQ-RSTUV", "machineId": "unique-id-for-this-computer"}
```

The reply is `{"valid": true, ...}` or `{"valid": false, "reason": "unknown_key" | "revoked" | "activation_limit"}`.

## Security notes

- Change `ADMIN_PASSWORD` and set a long `SESSION_SECRET`. Without `ADMIN_PASSWORD` the admin is disabled.
- Admin and key lookups are rate limited. Keys use 20 random characters.
- A buyer needs the order link or the TrxID to see their key.
- Use only HTTPS in production (Render provides it).

## Run it on your own computer

```
ADMIN_PASSWORD=choose-one node server.js
```

Then open http://localhost:3000.
