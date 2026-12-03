# Overload: setup guide

About 30 minutes, once. Everything here is free. No card is needed anywhere.

You will create four free accounts: **GitHub** (stores the code), **Vercel** (puts the app online), **Supabase** (cloud backup, sync and Google sign-in) and **Google AI Studio** (the AI features). Keep a notes file open: you will copy a few values from one site to another.

The app already works on your phone with no accounts at all (data stays on the phone). The accounts add sync to your PC, backup and AI.

---

## 1. GitHub (code)

1. Go to github.com and sign up (or sign in).
2. The code is already in your repository. Nothing else to do here until step 7.

## 2. Vercel (puts the app online)

1. Go to vercel.com → **Sign Up** → **Continue with GitHub**. Choose the free **Hobby** plan.
2. Click **Add New… → Project**. Find your repository and click **Import**.
3. Framework Preset shows **Vite**. Leave every other setting as it is.
4. Click **Deploy**. After about a minute you get a link like `https://overload-xyz.vercel.app`. **Write it down: this is your app's address.**
5. Open it on your phone now if you like: the app works locally already. Sync and AI come after the next steps.

## 3. Supabase (sync and backup)

1. Go to supabase.com → **Start your project** → sign in with GitHub.
2. **New project**. Name: `overload`. Set a database password (save it in your notes; you will rarely need it). Region: the one closest to you (e.g. Mumbai or Frankfurt for the UAE). Plan: **Free**. Click **Create**. Wait about 2 minutes.
3. Left menu → **SQL Editor** → **New query**. Open the file `supabase/schema.sql` in your GitHub repository, copy all of it, paste it into the editor, click **Run**. You should see "Success".
4. Left menu → **Project Settings** (gear) → **API Keys** (or **Data API**). Copy into your notes:
   - **Project URL** (looks like `https://abcd1234.supabase.co`)
   - the **anon public** key, or the **publishable** key (starts with `sb_publishable_` or `eyJ`). **Never** copy the `service_role` / secret key.

## 4. Google sign-in

This lets you sign in with your Google account. It has two halves: Google Cloud (creates the login) and Supabase (uses it).

**Google Cloud**

1. Go to console.cloud.google.com and sign in with the Google account you will use in the app.
2. Top bar → project picker → **New project** → name `overload` → **Create**, then select it.
3. Search bar → **Google Auth Platform** (older screens call it **OAuth consent screen**) → **Get started**.
   - App name: `Overload`. Support email: yours. Audience: **External**. Contact email: yours. Agree and **Create**.
   - Under **Audience**, add your own Gmail address as a **Test user**. (While the app is in "Testing", only test users can sign in. That is what we want: only you.)
4. **Clients** → **Create client** → Application type **Web application** → Name `Overload`.
   - Under **Authorized redirect URIs** click **Add URI** and paste: your Supabase Project URL followed by `/auth/v1/callback`
     e.g. `https://abcd1234.supabase.co/auth/v1/callback`
   - **Create**. Copy the **Client ID** and **Client secret** into your notes.

**Supabase**

5. Supabase → **Authentication** → **Sign In / Providers** → **Google** → turn it on → paste the Client ID and Client secret → **Save**.
6. Supabase → **Authentication** → **URL Configuration**:
   - **Site URL**: your Vercel address, e.g. `https://overload-xyz.vercel.app`
   - **Redirect URLs** → **Add URL**: the same address with `/**` at the end, e.g. `https://overload-xyz.vercel.app/**` → **Save**.

## 5. Gemini key (AI features)

1. Go to aistudio.google.com → sign in → **Get API key** → **Create API key** (choose the `overload` Google Cloud project if asked).
2. Copy the key into your notes.
3. Note: on the free tier Google may use what you send to improve its products. The app only sends workout numbers, your exercise notes and scan photos you take.

## 6. Give the values to Vercel

1. Vercel → your project → **Settings** → **Environment Variables**. Add these five, one by one (Name, then Value, then **Save**):

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | Supabase Project URL |
   | `VITE_SUPABASE_ANON_KEY` | Supabase anon / publishable key |
   | `GEMINI_API_KEY` | Gemini key |
   | `ALLOWED_EMAIL` | the Gmail address you sign in with (only this account can use AI) |
   | `GEMINI_MODEL` | optional. Leave it out to use `gemini-flash-latest`. If AI ever says the model is not found, set this to a current Flash model name from ai.google.dev/gemini-api/docs/models |

2. Vercel → **Deployments** → the top one → **⋯** → **Redeploy**. (Settings only take effect after a redeploy.)

## 7. Keep the free database awake

Free Supabase projects pause after about a week with no activity. A small scheduled job in the repository pings it every 3 days.

1. GitHub → your repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Add two:
   - `SUPABASE_URL` = Supabase Project URL
   - `SUPABASE_ANON_KEY` = the same anon / publishable key
2. GitHub → **Actions** tab → if asked, click **I understand my workflows, enable them**. Open **Keep Supabase awake** → **Run workflow** once to test. A green tick means it works.

Even if the database ever pauses, the app keeps working on your phone; sync resumes after you click **Resume project** in Supabase.

## 8. Install on your phone

1. On your Android phone, open your Vercel address in **Chrome** (with internet).
2. Chrome menu **⋮** → **Install app** (or **Add to home screen** → **Install**).
3. Open it from the home-screen icon. It opens full screen, like a normal app.
4. In the app: Dashboard → gear icon (Settings) → **Sign in with Google**.
5. Test offline: turn on airplane mode, close the app fully (swipe it away), open it again. Log a set. Turn airplane mode off: the dot in Settings turns green when synced.

## 9. On your PC

Open the same address in Chrome or Edge and sign in with the same Google account. The PC shows a wider layout with a sidebar. Chrome's address bar also has an **Install** icon if you want it as a desktop app.

## 10. Import your old spreadsheet

Settings → **Import workout spreadsheet** → pick the file (export it from Google Sheets as **CSV** or **Excel** first). Check the column matches and that **lb** is selected for the weights, match exercise names, then **Import**. Settings → Spreadsheet imports → **Undo** removes an import completely.

## Backups

Settings → **Back up everything (JSON)** saves a full copy to your phone or PC. **Restore from backup** brings it back. Do this once a month even with sync on.

---

## Troubleshooting

| Problem | Fix |
| --- | --- |
| Google sign-in says "access blocked" or "not a test user" | Google Cloud → Google Auth Platform → Audience → add your Gmail as a test user. |
| After Google sign-in you land on a Supabase or localhost page | Supabase → Authentication → URL Configuration: Site URL and Redirect URLs must be your Vercel address exactly (https, no typos), then try again. |
| Settings says "Cloud sync is not set up yet" | The two `VITE_SUPABASE_…` variables are missing or misspelled in Vercel, or you did not redeploy after adding them. |
| AI says "This account is not allowed" | `ALLOWED_EMAIL` in Vercel must match the Google account you signed in with. Redeploy after changing it. |
| AI says "model not found" or another Gemini error | Set `GEMINI_MODEL` in Vercel to a current Flash model name from Google's model list, redeploy. |
| AI says "Daily AI limit reached" | The free tier has a daily cap. It resets the next day. Logging is unaffected. |
| Sync shows an error mentioning "records" | The SQL in step 3.3 did not run. Run `supabase/schema.sql` again. |
| The app does not open offline | Open it once with internet after installing (it needs one online visit to save itself), then try again. |
| Opens as a browser tab instead of an app | Delete the shortcut and install again from Chrome's menu using **Install app**. |
