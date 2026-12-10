# JIIM for Android

The Android app is a Trusted Web Activity (TWA): a thin shell that opens https://jiim-app.vercel.app full screen.
Web deploys show up in the app immediately, with no new Android release. Built by GitHub Actions with
[Bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap), so nothing needs installing on your PC.

## Get an APK you can install (free, no Play account)

1. GitHub repo > **Actions** > **Build Android app (APK and AAB)** > **Run workflow**.
2. When it finishes, open the run and download the **jiim-android** artifact (zip). Inside: `app-release-signed.apk`,
   `app-release-bundle.aab` and `sha256-fingerprint.txt`.
3. Send the APK to your phone and open it. Android asks once to allow installs from that source.

With no secrets set, every run uses a new throwaway key. That is fine to try it, but the next build cannot update
that install (uninstall first). To keep one identity, do the next section once.

## Make your own signing key (once)

Windows PowerShell (keytool comes with any JDK; or run this on any machine that has one):

```
keytool -genkeypair -keystore jiim.keystore -alias jiim -keyalg RSA -keysize 2048 -validity 10000
[Convert]::ToBase64String([IO.File]::ReadAllBytes("jiim.keystore")) | Set-Clipboard
```

Then in the repo: Settings > Secrets and variables > Actions > New repository secret:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the clipboard content from above |
| `ANDROID_KEYSTORE_PASSWORD` | the password you typed |
| `ANDROID_KEY_ALIAS` | `jiim` (only if you used a different alias) |

Keep `jiim.keystore` and its password somewhere safe. Lose them and you can never update the app on Play.

## Hide the address bar

Until Android can verify the app owns the site, it shows a thin browser bar on top. After a build, open the run
summary, copy the SHA-256 fingerprint into `public/.well-known/assetlinks.json` (replace the placeholder), push, and let
Vercel deploy. Check https://jiim-app.vercel.app/.well-known/assetlinks.json shows it.
If you publish on Google Play with Play App Signing, use the fingerprint under Play Console > Setup > App signing instead.

## Google Play

See `PLAY_STORE.md` for cost and requirements. Upload `app-release-bundle.aab` there.
