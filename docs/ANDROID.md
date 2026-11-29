# TrussLab for Android

The Android app is a **native Capacitor 8 app** (target SDK 36, min SDK 24) that ships the game *inside* the APK, so it starts instantly and plays offline. It talks to the same Railway API as the website for leaderboards and cloud saves.

## What the app adds on top of the web game
| Feature | Where |
|---|---|
| Android 12+ splash screen, adaptive + themed (Material You) icon, dark edge-to-edge system bars, safe areas for notches and gesture bars | `android/app/src/main/res`, `frontend/css/native.css` |
| Hardware/gesture **Back**: closes dialogs, stops a test, opens Pause, goes back a screen, "Press back again to exit" | `frontend/js/native.js` |
| **Haptics** on taps, success and failure (toggle in Settings) | `native.js` |
| Music and effects **pause when the app goes to the background** or an ad is on screen. A running test auto-pauses. | `native.js`, `audio.js` (`hold` / `release`) |
| **Expert Solution narration through Android's text-to-speech** (WebView has no Web Speech API) | `native.js` → `@capacitor-community/text-to-speech` |
| Settings → App: vibration, **Privacy & ad choices** (GDPR form), Privacy policy, Rate, Share, version | `native.js` |
| One-time "Enjoying TrussLab?" rating prompt after the 6th win | `native.js` |
| Material-style touch ripples, no text selection or long-press menus, Android snackbar | `native.css` |
| Progress included in Android Auto Backup | `res/xml/backup_rules.xml` |

## Ads (AdMob)
| Unit | ID | Where it appears |
|---|---|---|
| App ID | `ca-app-pub-3753880887983252~4005720734` | `android/app/src/main/res/values/strings.xml` |
| Banner (adaptive) | `…/8363768147` | Bottom of menu screens only (title, level map, calc list, leaderboards, achievements). **Never while building or testing a bridge.** The UI shifts up so nothing is covered. |
| Interstitial | `…/7419894120` | At most once every **3 results and 2.5 minutes**, never in the first 3 minutes. Only at natural breaks (after you leave a result screen with *Next*, *Levels* or *Fix bridge*). |
| Rewarded | `…/1596401006` | **Opt-in only.** "Watch ad to unlock" on the next locked level, and "Skip level" after 3 failed tests. The level unlocks only after the reward is earned. |

* **Consent first:** Google UMP asks for consent (EEA/UK/CH) before any ad request. Users can change it later in Settings.
* **Debug builds always use Google's sample ads.** Never tap live ads on your own phone: AdMob can suspend the account. To test live builds safely, add your phone as a test device in *AdMob → Settings → Test devices*.
* `app-ads.txt` is served by Vercel at `/app-ads.txt`. Put your Vercel URL in the Play listing's *Website* field, then AdMob verifies it (can take 24 hours).
* AdMob → Apps → TrussLab → **Add** (App store details): link the app once it's published on Play. This clears the "Requires review" status.

## Build
Prerequisites: Node 20+, JDK 17/21, Android SDK (platform 36). Android Studio installs the last two.

```powershell
npm install
copy .env.android.example .env.android     # then fill in API_URL, SITE_URL, CONTACT_EMAIL
npm run android:debug                       # debug APK, TEST ads
npm run android:release                     # signed release/TrussLab-<ver>-<code>.aab + .apk, LIVE ads
npm run android:open                        # open in Android Studio (optional)
```

### Versioning
Before every Play upload, bump `TRUSSLAB_VERSION_CODE` (1, 2, 3, …) and, if you like, `TRUSSLAB_VERSION_NAME` in `android/gradle.properties`.

### Signing
The release build is signed with the **upload key** configured in `android/keystore.properties` (git-ignored):
```properties
storeFile=D:/GEARspark/TrussLab-signing/upload-keystore.jks
storePassword=…
keyAlias=trusslab-upload
keyPassword=…
```
**Back up the `.jks` file and the password** (password manager plus an offline copy). With Play App Signing (the default) Google holds the app signing key. If you lose the upload key you can ask Google to reset it, but that takes days.

## Publishing checklist
1. Deploy **Railway** and **Vercel** (`docs/DEPLOYMENT.md`). On Railway set `ALLOWED_ORIGINS` to include **`https://localhost`** (the app's origin) as well as your Vercel URL.
2. Open `https://YOUR-SITE/privacy` and `https://YOUR-SITE/app-ads.txt` and check both load.
3. `npm run android:release` builds the files in `release/`.
4. Play Console → **Create app**: name *TrussLab: Bridge Engineering*, Game, Free, accept the declarations.
5. **App content**: fill it in from `store/LISTING.md` (privacy policy, ads = yes, target audience 13+, content rating, data safety, advertising ID).
6. **Store listing**: text from `store/LISTING.md`, graphics from `store/`.
7. **Testing → Closed testing** (new personal developer accounts need **12 testers for 14 days** before production access) → upload the `.aab` → roll out.
8. After approval: **Production** → new release with the same or newer `.aab`.
9. AdMob: link the Play listing to the AdMob app.

## Troubleshooting
| Symptom | Fix |
|---|---|
| Title shows **server unreachable** in the app | `ALLOWED_ORIGINS` on Railway is missing `https://localhost`, or `API_URL` in `.env.android` is wrong (rebuild after changing it) |
| No ads | New ad units take up to 1 hour. The app also needs "Requires review" cleared in AdMob, and consent must be given (EEA). Debug builds show test ads. |
| Build: `SDK location not found` | Create `android/local.properties` with `sdk.dir=C:/Users/<you>/AppData/Local/Android/Sdk` |
| Build: wrong Java | Set `JAVA_HOME` to JDK 17 or 21 |
