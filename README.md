# RWIN

Demo practice arcade at [https://rwin.space](https://rwin.space). Virtual coins only. No real money, deposits, withdrawals, or cash-out.

This site runs on Firebase **Spark** (free). Cloud Functions are not required. Automatic Topmate activation can run on the free Cloudflare Worker in [`worker/`](worker/).

## What players get

- Sign in with Firebase email and password.
- Every new account starts with **10,000 virtual coins**.
- **Aviator** and **Colour Trading** are free for every signed-in user.
- The other 18 games need membership. Members get all 20 games.
- Active members can reset coins to 10,000. Free or expired members cannot.
- Ads show only to non-members. Members see no ads.
- Talk-only companions **Raij** and **Naffy** live on `bots.html`. Chat is free for 7 days after signup, then members only. They cannot see balances or change the account.
- Plans: Starter ₹9 = 15 days, Pro ₹99 = 180 days, Elite ₹499 = 365 days.
- Expiry starts at activation. If a member renews before expiry, the new days are added to the current expiry.

## Make yourself admin

1. Sign in to RWIN once with the owner email so Firebase creates the account.
2. Firebase Console → Authentication → copy that user's **UID**.
3. Firestore → start collection `admins`.
4. Document ID = that UID. Add any field, for example `role: owner`.
5. Open [https://rwin.space/admin.html](https://rwin.space/admin.html) and sign in with the same account.

Only UIDs with an `admins/{uid}` document can generate codes or activate members.

## Automatic Topmate activation

Deploy the Worker in [`worker/README.md`](worker/README.md). `workerUrl` in `js/config.js` is set to `https://rwin-membership.ishuishu63935.workers.dev`. If the Worker is briefly unreachable, the site skips the claim quietly and redeem codes plus admin activation still work.

## Generate codes and deliver them

1. Open `admin.html`.
2. Choose Starter / Pro / Elite and how many codes.
3. Tap **Generate codes**, then **Copy codes**.
4. After a Topmate payment, send one unused code to the buyer, or put codes in the Topmate product file.
5. The buyer signs in and redeems the code on the membership page.

Each code works once. Codes are long random strings and cannot be listed by normal users.

## Activate by email

If a buyer paid but has no code:

1. Open `admin.html`.
2. Enter their RWIN email and choose the plan.
3. Tap **Activate / extend**.

Renewing before expiry adds the new days to the current expiry.

## Deploy Firestore rules

1. Firebase Console → Firestore Database → **Rules**
2. Paste [`firestore.rules`](firestore.rules)
3. Publish

The website never calls Cloud Functions. The `functions/` folder is kept only for a future Blaze upgrade.

Daily bonus, XP, achievements, and the leaderboard need the updated [`firestore.rules`](firestore.rules) published in the Firebase console. The site does not publish those rules by itself.

## Local rules tests

```bash
npx firebase emulators:exec --only firestore "node tests/rules.test.mjs"
```

## Hosting

This site stays on **GitHub Pages** with `CNAME` = `rwin.space`.
