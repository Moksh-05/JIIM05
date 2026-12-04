# JIIM: setup guide

Your app: **https://jiim-app.vercel.app**

It already works on your phone without any of the steps below; your workouts are saved on the phone. These steps switch on Google sign-in, phone-to-PC sync, backup and the AI features. About 15 minutes, all free, no card needed.

## Already done

| Part | Status |
| --- | --- |
| Code | In GitHub: `Moksh-05/JIIM05` |
| Hosting | Vercel project `jiim`, live at jiim-app.vercel.app, redeploys on every push |
| Database | Supabase project **Overload** (Mumbai, free plan): sync table, security rules |
| App ↔ database link | Supabase address and key added to Vercel |

The Supabase project keeps the name "Overload" from before the rename. It does not affect anything you see. You can rename it in Supabase → Project Settings → General if you like.

## Your steps

### 1. Google sign-in: Google Cloud half (about 7 minutes)

1. Go to **console.cloud.google.com** and sign in with the Google account you will use in JIIM.
2. Top bar → project picker → **New project** → name `JIIM` → **Create**, then select it.
3. In the search bar type **Google Auth Platform** (older screens: **OAuth consent screen**) → **Get started**.
   - App name: `JIIM`. User support email: yours.
   - Audience: **External**.
   - Contact email: yours. Agree, then **Create**.
4. Left menu **Audience** → **Test users** → **Add users** → your Gmail address → **Save**.
   This keeps the app in "Testing" mode, where only test users can sign in. That is what you want: only you.
5. Left menu **Clients** → **Create client**:
   - Application type: **Web application**. Name: `JIIM`.
   - **Authorized redirect URIs** → **Add URI** → paste exactly:
     `https://yohltnqnwxnmotnjysfg.supabase.co/auth/v1/callback`
   - **Create**. A box shows the **Client ID** and **Client secret**. Keep it open (or download the JSON).

### 2. Google sign-in: Supabase half (about 2 minutes)

1. Go to **supabase.com/dashboard** → open the **Overload** project.
2. **Authentication** → **Sign In / Providers** → **Google** → switch it on.
   Paste the **Client ID** and **Client secret** from step 1.5 → **Save**.
3. **Authentication** → **URL Configuration**:
   - **Site URL**: `https://jiim-app.vercel.app` → **Save**
   - **Redirect URLs** → **Add URL**: `https://jiim-app.vercel.app/**` → **Save**

### 3. Gemini key for AI (about 3 minutes)

1. Go to **aistudio.google.com** → sign in → **Get API key** → **Create API key**. If asked for a project, choose `JIIM`.
2. Copy the key.
3. Go to **vercel.com** → project **jiim** → **Settings** → **Environment Variables** → **Add**:
   - Key: `GEMINI_API_KEY`
   - Value: the key
   - Environments: all three ticked → **Save**
4. Optional: add `ALLOWED_EMAILS` with a comma-separated list of Gmail addresses
   if you ever want to restrict the coach to certain people. Leave it out and
   anyone signed in can use the coach, capped at 40 requests each per day.
   Set `AI_DAILY_LIMIT` to change that cap.
5. **Deployments** tab → top deployment → **⋯** → **Redeploy**. New settings only apply after a redeploy.

Note: on Gemini's free tier, Google may use what is sent to improve its products. JIIM only sends workout numbers, your exercise notes and scan photos you choose to take.

### 4. Install on your phone

1. On your Android phone, open **https://jiim-app.vercel.app** in **Chrome** (with internet).
2. Chrome menu **⋮** → **Install app** (or **Add to home screen** → **Install**).
3. Open JIIM from the home-screen icon. It opens full screen like a normal app.
4. Dashboard → gear icon → **Sign in with Google**.
5. Test offline: turn on airplane mode, swipe the app closed, open it again and log a set. Turn airplane mode off; the dot in Settings turns green once synced.

### 5. On your PC

Open **https://jiim-app.vercel.app** in Chrome or Edge and sign in with the same Google account. The PC shows a wider layout with a sidebar. The address bar has an **Install** icon if you want it as a desktop app.

### 6. Optional: keep the database awake

Free Supabase projects pause after about a week with no use. If you train every week, sync alone keeps it awake and you can skip this. For long breaks:

1. **github.com/Moksh-05/JIIM05** → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Add two:
   - `SUPABASE_URL` = `https://yohltnqnwxnmotnjysfg.supabase.co`
   - `SUPABASE_ANON_KEY` = `sb_publishable_5BFgbK0erAQZ_xNtgS7XOw_jE448t8D`
2. **Actions** tab → enable workflows if asked → **Keep Supabase awake** → **Run workflow**. A green tick means it works.

The publishable key is designed to be public (it is already inside the app). Never share the `service_role` or secret key.

If the database ever does pause, JIIM keeps working on your phone. In Supabase, click **Resume project** and sync carries on.

## Using it

**Import your old spreadsheet.** Settings → **Import workout spreadsheet**. Export the sheet from Google Sheets as CSV or Excel first. Check the columns, make sure **lb** is selected for weights, match the exercise names, then **Import**. Settings → Spreadsheet imports → **Undo** removes a whole import.

**Backups.** Settings → **Back up everything (JSON)** saves a full copy. **Restore from backup** brings it back. Worth doing once a month even with sync on.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Google says "access blocked" or "not a test user" | Google Cloud → Google Auth Platform → Audience → add your Gmail under Test users. |
| After signing in you land on an error, Supabase or localhost page | Supabase → Authentication → URL Configuration: Site URL and Redirect URLs must be exactly as in step 2.3. |
| "redirect_uri_mismatch" from Google | The redirect URI in step 1.5 must match exactly, including `https://` and `/auth/v1/callback`. |
| AI says "This account is not allowed" | `ALLOWED_EMAIL` in Vercel must match the Google account you signed in with. Redeploy after changing it. |
| AI says "GEMINI_API_KEY is not set" | Add it in Vercel (step 3.3), then redeploy. |
| AI says "model not found" | In Vercel add `GEMINI_MODEL` set to a current Flash model name from ai.google.dev/gemini-api/docs/models, then redeploy. |
| AI says "Daily AI limit reached" | The free tier has a daily cap that resets the next day. Logging is unaffected. |
| App won't open offline | Open it once with internet after installing (it saves itself on that visit), then try again. |
| Opens as a browser tab, not an app | Remove the shortcut and install again with Chrome's **Install app**. |


---

## Other people using JIIM

Anyone can open the link and sign in with their own Google account. Each account
gets a completely separate training log: Supabase row-level security means one
account cannot read another's workouts, even though they share one database.

A few things worth knowing:

- **Sharing a phone works.** If a second account signs in on the same device,
  JIIM clears the first account's local copy before pulling the second one's
  data, so logs never mix. Nothing is lost: the first account's data is safe in
  the cloud and comes back when they sign in again.
- **Profile → Switch account** moves between accounts.
- **The coach is shared but fair.** Every person gets 40 AI requests a day,
  counted in the database so it holds across their devices. Change the number
  with `AI_DAILY_LIMIT` in Vercel.
- **Google sign-in is in Testing mode**, which means only the accounts listed
  under Google Cloud → Google Auth Platform → Audience → Test users can sign in.
  Add anyone you want to invite there (up to 100). To open it to everybody you
  would have to publish the Google consent screen, which needs a privacy policy
  and a verification review.

## Updates

Every push to GitHub deploys itself. On a phone, the installed app checks for a
new version when you open it and once an hour while it is open. When one is
ready, a bar appears at the bottom with an **Update** button, so a new version
never swaps in while you are mid-set.

Settings → **Check for updates** forces a check and shows the version you are
running.

## Putting it on the Play Store

See [PLAY_STORE.md](PLAY_STORE.md). The app is already packaged correctly for it;
what remains is Google's 25 USD developer registration and a one-time wrap.
