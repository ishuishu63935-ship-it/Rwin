# RWIN

Demo practice arcade at [https://rwin.space](https://rwin.space). Virtual coins only. No real money, deposits, withdrawals, or cash-out.

## What players get

- Sign in with Firebase email and password.
- Every new account starts with **10,000 virtual coins**.
- **Aviator** and **Colour Trading** are free for every signed-in user.
- The other 18 games need membership. Members get all 20 games.
- Members can reset coins to 10,000 as often as they like. Free users cannot reset.
- Ads show only to non-members. Members see no ads.
- Plans: Starter ₹9 = 15 days, Pro ₹99 = 180 days, Elite ₹499 = 365 days.
- Expiry starts at activation. If a member renews before expiry, the new days are added to the current expiry.

## Owner settings

Edit **one file**: [`js/config.js`](js/config.js)

- Topmate profile: `https://topmate.io/ishu_ishu10/`
- Product links: Starter, Pro, Elite
- Adsterra units in `ads`

## Instant membership after Topmate payment

A Topmate redirect alone is not safe, because anyone can open a URL like `membership.html?paid=1`. Activation is done on the server.

### A. Deploy Firebase pieces

1. Upgrade the Firebase project **rwin-e6021** to the **Blaze** plan. Cloud Functions need Blaze.
2. Install the Firebase CLI and log in.
3. From this repo run:
   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions,firestore:rules
   ```
4. In Firebase Console → Functions, confirm these exist:
   - `topmateWebhook`
   - `claimPaidMembershipHttp`
   - `redeemMembershipCodeHttp`
   - `resetMemberCoinsHttp`
5. Set the function secret/environment variable `TOPMATE_WEBHOOK_KEY` to a long random string.

### B. Ask Topmate to turn on the webhook

Topmate webhooks are enabled by their team, not a public dashboard switch.

Email **dinesh@topmate.io** and ask them to enable the booking webhook for `ishu_ishu10`.

Send:

- Webhook URL: `https://us-central1-rwin-e6021.cloudfunctions.net/topmateWebhook`
- Header key: the same `TOPMATE_WEBHOOK_KEY` you set in Firebase

The webhook fires after a paid booking and includes `consumer_email`. The function finds that RWIN account and sets `membership: true`.

### C. Set the Topmate thank-you redirect

In the Topmate dashboard, set each RWIN product redirect URL to:

`https://rwin.space/membership.html?paid=1`

The membership page then checks the signed-in email and unlocks the account as soon as the webhook has recorded the payment.

Buyers must use the **same email** on Topmate and RWIN.

### D. Backup: one-time codes

If the webhook is not enabled yet:

1. Firestore → start collection `membershipCodes`
2. Document ID = the code, for example `RWIN-7F3K9Q`
3. Fields: `used` = `false`, `plan` = `Starter` / `Pro` / `Elite`, `days` = `15` / `180` / `365`
4. Put that unused code in the Topmate digital-product file
5. The player signs in and redeems it on the membership page

Each code works once. The website cannot mark a code as used or flip membership by itself.

### E. Manual fallback

Firestore → `users` → player document → set `membership` to boolean `true` and set `membershipExpiry` to a future ISO date. Expired memberships are treated as inactive.

## Deploy Firestore rules

If you did not deploy rules with the command above:

1. Firebase Console → Firestore Database → **Rules**
2. Paste [`firestore.rules`](firestore.rules)
3. Publish

Users can read and update only their own coin balance. Membership, purchases, and redeem codes cannot be changed from the browser.

## Ads

Adsterra codes live in `js/config.js`. They load only after the site confirms the visitor is not a member. Game pages show the native banner, 320×50 banner, and sponsored link below the table. Popunder / social-bar scripts load on lobby and account pages only, so they do not cover game controls.

## Hosting

This site stays on **GitHub Pages** with `CNAME` = `rwin.space`. Do not move the live domain to Firebase Hosting. Cloud Functions run on Firebase; the website stays on GitHub Pages.

## Local check

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`.
