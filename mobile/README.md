# Altitude Acclimatization — phone app (Expo / React Native)

The phone app is exactly the browser PWA in the parent folder
(Current Trip / Trip Viewer / Trip Builder / Log / Settings), bundled
offline into one full-screen WebView. No extra native sections or tabs
(Mark, Dec 17, 2026: iterate fast in the browser, then build that).

- `App.tsx` — renders only `src/screens/Pwa.tsx`.
- `scripts/bundle-pwa.js` — generates `src/pwaHtml.ts` from the parent
  PWA: CSS inlined, seed JSON embedded, all JS modules inlined as one
  classic script (no import map / data-URL modules — those don't
  resolve in Android WebView). Regenerate after PWA changes;
  `eas-build-pre-install` does it on EAS when parent sources are present.
- Icon: `scripts/materialize-icons.js` decodes `../icon-source.b64`
  into `assets/` PNGs on EAS.

Older native capture code (`src/screens/Today.tsx`, `Track.tsx`, db,
tracking, notifications) is still in the tree but not wired into the
app. Data entered in the phone app lives in the WebView's IndexedDB;
export/import JSON in Settings bridges to the browser copy.

## Build

GitHub Actions → **EAS Android APK** → Run workflow → profile
`preview` gives a sideloadable APK via Expo. Install over the older
build; same package/signing preserves app data.

## Verify

```bash
cd .. && npm test   # includes tests/pwa-native-shell.test.js
```
