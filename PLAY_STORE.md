# Putting JIIM on the Google Play Store

JIIM is a web app, and Android can wrap one into a real Play Store app without
rewriting anything. The wrapper is called a Trusted Web Activity (TWA): a thin
Android app that runs your live site full screen, with no browser bars. Updates
you deploy appear straight away without a new Play release.

The app is already prepared for this. What is left is a one-time packaging job.

## Cost

Google charges a **one-time 25 USD** developer registration fee. Everything else
in JIIM stays free. There is no way around that fee; if you do not want to pay
it, installing from the browser (Chrome menu → Install app) gives you the same
app on your phone.

## What is already done

| Requirement | Status |
| --- | --- |
| Served over HTTPS | Yes, on Vercel |
| Web app manifest with `id`, `name`, `short_name`, `scope`, `start_url` | Yes |
| 192px, 512px and maskable 512px icons | Yes, in `public/` |
| `display: standalone`, theme and background colour | Yes |
| Works offline | Yes, service worker caches the app and the exercise library |
| App shortcuts (Train, Coach, Body) | Yes, long-press the icon |
| Digital Asset Links file | Placeholder at `public/.well-known/assetlinks.json` |
| Play Store icon artwork (512px) | `public/play-store-512.png` |

## Steps when you decide to publish

1. **Register** at play.google.com/console and pay the 25 USD fee. Accounts for
   individuals need an identity check, which can take a few days.
2. **Generate the Android package.** The simplest route is
   [PWABuilder](https://www.pwabuilder.com): paste `https://jiim-app.vercel.app`,
   choose Android, and set the package id to `app.jiim.twa` (it must match the
   placeholder file, or change both). Download the zip. It contains the signed
   `.aab` to upload, the signing key, and a generated `assetlinks.json`.
3. **Keep the signing key safe.** If you lose it you cannot update the app ever
   again. Store it somewhere you will still have in five years.
4. **Publish the asset links file.** Open the `assetlinks.json` from that zip,
   copy its `sha256_cert_fingerprints` value into
   `public/.well-known/assetlinks.json` in this repository, replacing
   `REPLACE_WITH_YOUR_SIGNING_KEY_SHA256_FINGERPRINT`, then push. Without this,
   Android shows a browser address bar at the top of the app.
   Check it is live at `https://jiim-app.vercel.app/.well-known/assetlinks.json`.
5. **Create the Play listing.** You need: a short description, a full
   description, the 512px icon (`public/play-store-512.png`), a 1024×500 feature
   graphic, and at least two phone screenshots. Take the screenshots from the
   installed app.
6. **Fill in the policy forms.** Google asks for a privacy policy URL, a data
   safety form and a content rating questionnaire. For the data safety form, the
   honest answers for JIIM are: it collects an email address (for sign-in) and
   fitness data; data is encrypted in transit; and the user can request deletion.
7. **Upload the `.aab`, submit for review.** First reviews usually take a few
   days.

## If you would rather not use the Play Store

The installed web app is already a full app: its own icon, full screen, offline,
and it updates itself. The only things the Play Store adds are discoverability
and the install flow people are used to.
