# Latrinapp

A radar-style Android app to find toilets near you, both public ones and those in bars and other venues.

- Shows toilets within 1 km (straight-line distance).
- Also lists bars, cafés, restaurants, fast food places, pubs and petrol stations with no toilet information, marked "Toilet not confirmed: ask".
- Each toilet shows the name of the place and whether it is open or closed. Closed ones are grey and are never picked as the nearest.
- The map turns with you: the arrow always points where you are heading.
- Only the toilets inside the visible map are shown; pinch to zoom out.
- Move the map with one finger, zoom and rotate it with two; the recenter button goes back to following you.
- **Check on Google Maps** passes the name and position of the place to Google Maps.
- Press **Go** for a walking route, drawn as arrows moving towards the destination.
- Vibrates when you are within 50 metres.
- English and Italian, following the phone language.
- No account, no ads.

Opening hours come from OpenStreetMap and are often missing. In that case the app guesses from the type of venue and says "Probably open" or "Probably closed": bars and cafés 7-20, restaurants 12-15 and 19-23, fast food 11-24, pubs 17-2. It is only a guess; **Check on Google Maps** opens the place there. Public toilets and petrol stations without hours show "Hours unknown". Public and school holidays are not taken into account.

## Install

Download the APK from the [Releases](https://github.com/Erfonico/Latrinapp/releases) page and open it on your phone (Android 7.0 or later).

## Privacy

The app has no server of its own. To work, it requests the map area around you from [OpenFreeMap](https://openfreemap.org) and sends the search coordinates to the Overpass servers (`ovp.dresel.systems`, `overpass-api.de`, `overpass.private.coffee`). When you press **Go**, your position and the destination are sent to the [FOSSGIS routing server](https://routing.openstreetmap.de/about.html), which keeps requests in its logs. Your location is used only while the app is open.

## Development

```sh
npm ci && npm run vendor
node --test tools/logic.test.js
gradle assembleRelease   # requires the Android SDK
```

GitHub Actions builds the APK on every push to `main`. To publish a new release, increase `versionCode` and `versionName` in `app/build.gradle`.

### Signing key

Without a key, the APK is signed with a debug key that changes at every build, so you have to uninstall the app before updating it. To fix this, create a key once:

```sh
keytool -genkeypair -v -keystore latrinapp.jks -alias latrinapp -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 latrinapp.jks
```

and add `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS` and `KEY_PASSWORD` under *Settings → Secrets and variables → Actions* in the repository. Keep the `.jks` file and do not upload it to the repository.

## Licenses

Code: [MIT](LICENSE). Map: [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD-3-Clause). Opening hours: [opening_hours.js](https://github.com/opening-hours/opening_hours.js) (LGPL-3.0) and [SunCalc](https://github.com/mourner/suncalc) (BSD-2-Clause). Data: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL), OpenFreeMap tiles © OpenMapTiles.
