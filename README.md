# TrueSheet: `present(name)` can't find a mounted sheet after an Android relaunch

A minimal Expo app (Expo 58.1.3 (SDK 58), React Native 0.88.2, New
Architecture) with `@lodev09/react-native-true-sheet` 4.2.3.

## What it shows

Each app root renders one sheet named `app-sheet`. When a launch with
`FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_CLEAR_TASK` reaches the activity while
the old one is still on screen, Android keeps the old activity until the new
one shows, and React Native mounts a second root on the same JS runtime. For a
moment both roots have a sheet with that name. After an in-app update on
Android 17, Android relaunches the app behind the store's update screen, and
the store restarts it this way a few seconds later.

4.2.3 (lodev09/react-native-true-sheet#1106) keeps the replacement's entry
when the old root's sheet unmounts, as long as the replacement's sheet
registered last. This repro shows the other order: the old root's sheet
registers last, so it owns the entry, and its unmount deletes it.
`TrueSheet.present('app-sheet')` then rejects with
`TrueSheet: sheet with name "app-sheet" not found. Check your name prop.`,
although the replacement's sheet is mounted.

How the old root's sheet ends up last:

1. The app is covered by a translucent panel right after launch, as by the
   store's update screen. The panel pauses the activity before the root's
   first timer fires. React Native doesn't run JS timers while the activity is
   paused, so the root waits on the `setTimeout` in `App` and renders nothing.
2. The relaunch creates a new activity and resumes. Both roots' timers fire
   together, and both roots start loading the same fonts with `useFonts`.
3. The root that asked second gets its fonts first (expo-font shares one load
   promise per font between callers), so the replacement's sheet mounts first
   and the old root's sheet mounts last.

`App.tsx`:

- `App` numbers its roots (`App copy #N`), waits for one `setTimeout`, then
  renders `Screen`.
- `Screen` loads 10 font faces with `useFonts` and renders nothing until they
  are ready, like an app's root layout. It then renders the sheet named
  `app-sheet` and a **present('app-sheet')** button that calls
  `TrueSheet.present('app-sheet')`.
- **Result** says whether the last `present()` resolved or rejected. The lines
  below it list starts, mounts, unmounts and presents. Logcat has the same
  lines with a `[repro]` prefix (`adb logcat -s ReactNativeJS`).
- With `LOAD_FONTS` set to `false`, both roots still start together, but the
  old root's sheet mounts first, the order 4.2.3 handles.

The log updates only its own display, so it never re-renders a mounted sheet.

## Run

Use Android 17 (API 37.0): an emulator with an Android 17 system image, or a
device. On an Android 13 emulator the panel destroyed the covered activity at
once, so only one root started.

Set up [local Android builds](https://docs.expo.dev/guides/local-app-development/)
with JDK 17, Android SDK Platform 37 and Build-Tools 37.0.0. Use Node 22.13 or
newer in 22.x, 24.3 or newer in 24.x, or 26 or newer (tested with Node
24.24.0). The results below come from release builds, which load the
JavaScript from the APK:

```sh
npm ci
npx expo run:android --variant release
```

If more than one device is connected, select the same device for Expo
(`--device`) and `adb` (`-s`).

## Steps

1. Start the app and cover it with the volume panel at once, wait 3 s, then
   relaunch it with `NEW_TASK | CLEAR_TASK` (`0x10008000`):

   ```sh
   adb shell am force-stop com.example.truesheetsharedname
   adb shell "am start -a android.intent.action.MAIN \
     -c android.intent.category.LAUNCHER \
     -n com.example.truesheetsharedname/.MainActivity; \
     am start -a android.settings.panel.action.VOLUME"
   sleep 3
   adb shell am start -f 0x10008000 -a android.intent.action.MAIN \
     -c android.intent.category.LAUNCHER \
     -n com.example.truesheetsharedname/.MainActivity
   ```

2. Wait until the log shows `App copy #1 unmounted`.
3. Tap **present('app-sheet')**.

If `App copy #1 timer fired` comes before `App copy #2 started`, the panel
didn't pause the first activity in time and the order is the one 4.2.3
handles. Run the steps again.

## Expected

The new copy's sheet presents.

## Actual

`present()` rejects with `TrueSheet: sheet with name "app-sheet" not found.
Check your name prop.`, and **Result** starts with `BUG:`. The log shows:

```
App copy #1 started
App copy #2 started
App copy #1 timer fired
App copy #2 timer fired
App copy #2's sheet mounted
App copy #2 fonts loaded
App copy #1's sheet mounted
App copy #1 fonts loaded
App copy #1 unmounted
App copy #1's sheet unmounted
```

Release builds, the steps above with the panel shown for 2 to 5 s:

| | 4.2.3 | With the fix below |
| --- | --- | --- |
| Pixel 6a emulator, Android 17 (API 37.0, Google APIs) | Rejected in 8 of 8 | Presented in 4 of 4 |
| An Android 17 phone | Rejected in 7 of 7 | Presented in 7 of 7 |
| Pixel 6a emulator, Android 17, `LOAD_FONTS = false` | Presented in 6 of 6; the old root's sheet mounted first | |

The phone runs and the `LOAD_FONTS = false` runs used this app before it was
trimmed for publishing: the same `App` and `Screen`, plus switches for the
variants. In every rejected run the
old root's sheet mounted last; with the fix, the new root's sheet took the
name back each time.

## Try the fix

```sh
git apply try-the-fix.patch
npx expo run:android --variant release
```

A release build embeds the JavaScript, so it needs the rebuild. The patch
changes `unregisterInstance()` in `node_modules/@lodev09/react-native-true-sheet`
(`lib/module/TrueSheet.js`, which Metro bundles, and the same change in
`src/TrueSheet.tsx`). When a sheet that owns its name unmounts, it hands the
name to the newest mounted sheet that still has it, and deletes the entry
only when there is none.

To undo it, run `git apply -R try-the-fix.patch` (or `npm ci`) and rebuild.
