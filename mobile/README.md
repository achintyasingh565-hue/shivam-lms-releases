# Shivam LMS — Android app

The phone app is the same app as on the computer, packed for Android. The
**android-apk** workflow (`.github/workflows/android.yml`) starts by itself
when **build-and-release** finishes and attaches
`Shivam-Enterprises-LMS-<version>.apk` to the same release.

## One-time setup (signing key)

1. Open `ANDROID-SIGNING-KEY.txt` (kept OUTSIDE this folder).
2. GitHub → shivam-lms-releases → Settings → Secrets and variables → Actions →
   New repository secret. Add:
   - `ANDROID_KEYSTORE_PASSWORD`
   - `ANDROID_KEYSTORE_B64`
3. Keep the key folder safe. Every update must be signed with the same key.

Without the secrets the run still makes an APK, but with a temporary debug
key. Updates won't install over that copy. Uninstall it before you install a
signed one.

## Installing on the phone

1. Actions → build-and-release → Run workflow (as usual).
2. When it finishes, open the release on the phone (github.com/achintyasingh565-hue/shivam-lms-releases/releases)
   and tap the `.apk`.
3. Android asks to allow installs from Chrome → Allow → Install.
4. Open **Shivam LMS** → *Connect to shared data* (staff e-mail + password) →
   sign in with the **Administrator** username and password.
5. Administration → Security & Team → tick *Allow fingerprint unlock*.

Later versions: the app offers the new APK by itself (once a day).

## What is in this folder

| file | purpose |
|---|---|
| `package.json` | Capacitor 9 + plugins (print, files, share, app, fingerprint) |
| `capacitor.config.json` | app id `com.shivamenterprises.lms`, name "Shivam LMS" |
| `prepare-web.js` | copies the built `index.html` / `app.bundle.js` / `src` into `www/` |
| `patch-android.js` | version, icon, splash, no cloud backup, signing |
| `android-res/` | launcher icons and splash screen |

`www/` and `android/` are generated on GitHub and never committed.
