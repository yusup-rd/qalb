# Qalb mobile app

Qalb is an Expo app for iOS and Android, with a web build for development and
supported deployments. It brings Quran reading, prayer times, Qibla, nearby
mosques, remembrance, and zakat tools into one English and Russian interface.

Web hosting must send `Cross-Origin-Embedder-Policy: credentialless` and
`Cross-Origin-Opener-Policy: same-origin` headers for `expo-sqlite` to use
`SharedArrayBuffer`. On EAS Hosting, configure these headers under the
`expo-router` plugin in the app config.

## Features

- **Prayer times:** daily schedules, calculation preferences, adjustments, and
  local reminders.
- **Quran:** Arabic text, transliteration, translations, search, and audio
  recitation.
- **Qibla:** compass direction to Makkah using the device location and sensors.
- **Mosques:** nearby locations, map results, and route estimates.
- **Remembrance:** a tasbih counter and spiritual-pause counters.
- **Zakat:** a USD calculator with gold and silver market prices.

The Quran is downloaded to a local SQLite database and can be read and searched
offline after setup. Quran updates and other API-backed features need a network
connection.

## Run the app

The app uses Expo SDK 58. Use Node.js 22.13 or newer and Yarn Classic (1.x).
Install dependencies from the repository root:

```sh
yarn install --frozen-lockfile
```

Copy `apps/mobile/.env.example` to `apps/mobile/.env.local` and set
`EXPO_PUBLIC_API_URL` to the Qalb API origin. When the API runs on your
development computer, use `localhost` for the iOS Simulator, `10.0.2.2` for
the Android Emulator, and a LAN-reachable address for physical devices.
Production builds should use an HTTPS API URL configured in the EAS environment.

Start the API in one terminal if you are running it locally:

```sh
yarn workspace api start:dev
```

Then start the mobile app from another terminal:

```sh
yarn workspace qalb start
```

Expo will show options for opening the app in a simulator or on a device. The
workspace also provides these commands from the repository root:

```sh
yarn workspace qalb start --clear
yarn workspace qalb ios
yarn workspace qalb android
yarn workspace qalb web
```

Android native builds use `GOOGLE_MAPS_API_KEY` for map tiles. Expo Go is useful
for supported development flows; use a development build to verify native
notifications, background work, maps, and release behavior.

## Background recitation and system controls

Quran recitation uses the native audio session for background playback. Full-surah
listening uses a native playlist so advancing between verses does not depend on
JavaScript running while the app is in the background. iOS Lock Screen and Control
Center and Android media notifications expose play/pause, playback progress, and
seeking within the current verse. Starting either a surah or an individual ayah
loads the complete surah queue; an ayah starts at its position in that queue, so
previous/next verse controls remain available in the app and system media panels.
Playback continues through the remaining ayahs. The progress bar describes the
current verse, rather than the entire surah. Pausing keeps system controls
available for resuming playback.

System playback artwork uses the bundled Qalb icon. The audio patch in
`patches/expo-audio+58.0.11.patch` is applied by the root postinstall script. It
adds local artwork loading, playlist error reporting, and seeking guarded by
native item identity. Android builds opt this module out of prebuilt artifacts
via `expo.autolinking.android.buildFromSource` so the patch is compiled.
These changes require fresh native builds. Hosts without the item-identity API
leave in-app seeking disabled rather than seeking a different verse. Expo Go uses
the Metro-served icon for artwork; its small system app badge remains Expo Go.

An in-app player appears below the surah reader and in the Quran library header
while recitation is active. It shares the same native playback session with the
system controls and provides play/pause, previous/next verse, a native seek slider,
and elapsed/duration labels for the current verse. Closing the player stops audio
and clears system controls. Returning to the library or opening another surah does
not stop playback.

Verify this on physical iOS and Android devices using a new development or release
build, including TestFlight for the App Review submission. Expo Go owns its native
host configuration and cannot validate Qalb native changes or run our native
patches. Verify background playback and remote resume in a Qalb build:

1. Open a surah and tap the headphones button. Navigate to the Home Screen, then
   lock the device. Listen across several verse boundaries and leave Android in
   the background for at least five minutes.
2. Open iOS Control Center/Lock Screen or the Android notification shade. Verify
   the Qalb artwork, surah title, play/pause, progress, seeking, and previous/next verse controls.
   Pause and resume from the system controls while Qalb remains in the background.
3. Return to Qalb. Verify the playing verse and pause state match the system
   controls. Start a middle ayah directly and verify the queue starts at that
   ayah and previous/next work in both the in-app and system controls.
   Use the in-app player to pause, resume, switch verses, and seek; verify those
   changes appear in the system controls too. Close the player and verify playback
   stops and the system controls are cleared.
4. Let playback finish and then start the same surah again. Verify it restarts at
   the first verse. Switch between a surah and an individual verse and confirm
   that only one recitation plays at a time.
5. Test headphone disconnection and an incoming audio interruption. Check behavior
   with unavailable audio/network access and retry after restoring connectivity.
   Start loading an ayah, then pause, stop, or choose another ayah before loading
   finishes; the earlier request must not start later. Fail a recitation download
   after the connectivity check and confirm the player leaves its loading state
   and can retry. Release a seek as the queue advances and confirm the next verse
   is not moved to the previous verse's seek position.

For App Review guideline 2.5.4, record the iOS test on a physical device with
audible recitation continuing after navigating to the Home Screen. Include the
recording and exact navigation steps in App Review Information and reply to the
rejection message with that evidence.

## Quran data flow

```mermaid
flowchart LR
  App[Qalb mobile app] --> Sync[Background Quran sync]
  Sync -->|Download and updates| API[Qalb API]
  Sync --> SQLite[(quran-v2.db)]
  SQLite --> Read[Offline reading and search]
  Features[Network-backed features] --> API
```

On first launch, the app prepares its local database and fetches Quran content
in the background. If the network is unavailable, previously downloaded Quran
content remains available. The app checks for updates periodically.

## Development checks

Run these commands from the repository root:

```sh
yarn workspace qalb lint
yarn workspace qalb tsc --noEmit
yarn workspace qalb i18n:check
yarn workspace qalb test
yarn workspace qalb test:coverage
```

Run Expo Doctor from `apps/mobile`:

```sh
npx expo-doctor
```

Mobile tests use Jest with `jest-expo`. They cover API helpers, Quran
bootstrap and sync, location and compass behavior, and calculation edge cases.

## Code map

| Path             | Purpose                                      |
| ---------------- | -------------------------------------------- |
| `src/app`        | Routes and navigation                        |
| `src/components` | Screen and shared UI components              |
| `src/hooks`      | Device and feature behavior                  |
| `src/lib`        | Calculations, API clients, and Quran storage |
| `src/store`      | User and app state                           |
| `src/i18n`       | English and Russian translations             |
| `assets`         | Fonts, icons, and other app assets           |
