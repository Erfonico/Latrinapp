# Latrinapp

App Android a forma di radar per trovare i bagni vicini: pubblici e nei locali.

- La mappa gira con te: la freccia punta sempre nella direzione in cui vai.
- I bagni fuori dallo schermo compaiono sul bordo e crescono mentre ti avvicini.
- Vibrazione quando sei entro 50 metri.
- Nessun percorso disegnato, nessun account, nessuna pubblicità.

## Installazione

Scarica l'APK dalla pagina [Releases](https://github.com/Erfonico/Latrinapp/releases) e aprilo sul telefono (Android 7.0 o successivo).

## Privacy

L'app non ha un proprio server. Per funzionare invia la tua posizione approssimata alla zona mappa richiesta a [OpenFreeMap](https://openfreemap.org) e le coordinate di ricerca ai server Overpass (`overpass-api.de`, `overpass.private.coffee`). La posizione è usata solo con l'app aperta.

## Sviluppo

```sh
npm ci && npm run vendor
node --test tools/logic.test.js
gradle assembleRelease   # serve l'Android SDK
```

A ogni push su `main` GitHub Actions compila l'APK. Per pubblicare una nuova release aumenta `versionCode` e `versionName` in `app/build.gradle`.

### Chiave di firma

Senza chiave l'APK è firmato con una chiave di debug che cambia a ogni compilazione: per aggiornare l'app bisogna prima disinstallarla. Per risolvere, crea una chiave una volta sola:

```sh
keytool -genkeypair -v -keystore latrinapp.jks -alias latrinapp -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 latrinapp.jks
```

e aggiungi nei *Settings → Secrets and variables → Actions* del repository: `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`. Conserva il file `.jks` e non caricarlo nel repository.

## Licenze

Codice: [MIT](LICENSE). Mappa: [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) (BSD-3-Clause). Dati: © [collaboratori di OpenStreetMap](https://www.openstreetmap.org/copyright) (ODbL), riquadri OpenFreeMap © OpenMapTiles.
