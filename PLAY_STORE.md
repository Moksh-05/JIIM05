# Putting JIIM on the Google Play Store

JIIM is a web app, and Android can wrap one into a real Play Store app without
rewriting anything. The wrapper is called a Trusted Web Activity (TWA): a thin
Android app that runs your live site full screen, with no browser bars. Updates
you deploy appear straight away without a new Play release.

The app is already prepared for this. What is left is a one-time packaging job.

## Cost

Google charges a **one-time 25 USD** developer registration fee. Everything else
in JIIM stays free. There is no way around that fee; if you do not want to pay
it, install the APK from the GitHub Action (free, see `android/README.md`) or
use Chrome menu > Install app for the same app on your phone.

Note on sideloading: Google's Android developer verification starts rolling out on
30 Sep 2026 in Brazil, Indonesia, Singapore and Thailand and expands globally from
2027. Free "limited distribution" accounts (up to 50 devices, no ID, no fee) exist
for hobbyists. Source: developer.android.com/developer-verification. Check it again
before relying on sideloaded APKs long term.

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

## What Google requires (checked against Google's help pages, Dec 2026)

- **Fee:** US$25, one time. Source: Play Console Help, "Pay a registration fee and create your account".
- **Identity:** personal accounts may be asked for a government ID and a card in your legal name.
- **Testing gate:** personal accounts created after 13 Nov 2023 must run a **closed test with at least 12 testers opted in for 14 continuous days** before they can publish to production. Source: Play Console Help, "App testing requirements for new personal developer accounts". This is the real cost of the Play route: you need 12 people with Android phones for two weeks.
- **A real Android phone** to verify with the Play Console mobile app before publishing.
- Privacy policy URL, data safety form, content rating, store listing assets (listed below).

## Steps when you decide to publish

1. **Build the app.** The `Build Android app` GitHub Action (see `android/README.md`) produces a signed `.aab` and `.apk`. No PWABuilder or Android Studio needed.
2. **Register** at play.google.com/console and pay the 25 USD fee.
3. **Keep the signing key safe** (the keystore you add as a repo secret). If you use Play App Signing, Google holds the final key and yours becomes the upload key.
4. **Publish the asset links file.** Put the SHA-256 fingerprint into `public/.well-known/assetlinks.json` (for Play App Signing, the one from Play Console > Setup > App signing), push, and check it is live at `https://jiim-app.vercel.app/.well-known/assetlinks.json`. Without it Android shows a browser address bar at the top of the app.
5. **Create the Play listing.** You need: a short description, a full description, the 512px icon (`public/play-store-512.png`), a 1024x500 feature graphic, and at least two phone screenshots.
6. **Fill in the policy forms.** Privacy policy URL, data safety (JIIM collects an email address for sign-in and fitness data; encrypted in transit; users can request deletion) and the content rating questionnaire.
7. **Run the closed test** with 12 testers for 14 days, then apply for production access and submit the `.aab`.

## If you would rather not use the Play Store

The installed web app is already a full app: its own icon, full screen, offline,
and it updates itself. The only things the Play Store adds are discoverability
and the install flow people are used to.
