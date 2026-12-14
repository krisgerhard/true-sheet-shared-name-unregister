# TrueSheet: `present(name)` can't find a mounted sheet after an Android task relaunch

A minimal Expo app (Expo 58.1.3 (SDK 58), React Native 0.88.2, New
Architecture) with `@lodev09/react-native-true-sheet` 4.2.1.

## What it shows

The app declares `app-sheet` only once per root. In the Android task relaunch
below, the replacement root can mount on the same JS runtime before the old
root's sheet is cleaned up, so for a moment two sheets have that name.

`TrueSheet` keeps one registry entry per `name`, and a sheet claims its name
when it mounts or updates, so the replacement's sheet takes the entry. When
the old root's sheet unmounts, `unregisterInstance()` deletes the entry for
its name without checking that the entry is its own (`src/TrueSheet.tsx`,
line 365 in 4.2.1):

```ts
private unregisterInstance(): void {
  if (this.props.name) {
    delete TrueSheet.instances[this.props.name];
  }
}
```

`TrueSheet.present('app-sheet')` then rejects with
`TrueSheet: sheet with name "app-sheet" not found. Check your name prop.`,
although the replacement's sheet is mounted. `dismiss(name)`,
`dismissStack(name)` and `resize(name, index)` use the same lookup; the repro
exercises `present(name)`. On 4.2.1 the entry stays missing until the
replacement's sheet commits an update and re-registers.

`App.tsx`:

- The root always renders one sheet named `app-sheet`, labelled with the root
  it belongs to. `App copy #N` identifies the root instance using a counter in
  the JS module. **present('app-sheet')** calls `TrueSheet.present('app-sheet')`.
- **Sheet A** and **Sheet B** each mount a sheet named `shared-sheet` while
  switched on. They play the old root's sheet and the replacement's in one
  root, to show the same mount and unmount order without a relaunch.
  **present('shared-sheet')** calls `TrueSheet.present('shared-sheet')`.
- **Result** says whether the last `present()` resolved or rejected. The lines
  below list mounts, unmounts and presents. Metro's output has the same lines
  with a `[repro]` prefix.

The log updates only its own display, so it doesn't give the sheets fresh
props and hide the bug.

## Run

Set up [local Android builds](https://docs.expo.dev/guides/local-app-development/)
with JDK 17, Android SDK Platform 37 and Build-Tools 37.0.0. The emulator's
system image can be older; this repro was tested on Android 13 (API 33).
Start an emulator or connect an Android device with USB debugging enabled.
Use Node 22.13 or newer in 22.x, 24.3 or newer in 24.x, or 26 or newer (tested
with Node 24.24.0).

```sh
npm ci
npx expo run:android
```

This makes a debug build and loads the JavaScript from the dev server it
starts. If Metro's default port is busy, pass `--port <port>`. If more than
one device is connected, select the same device for Expo (`--device`) and
`adb` (`-s`).

## Steps

### Android task relaunch (one named sheet per root)

Start with both switches off and no sheet open.

1. Optional control: tap **present('app-sheet')**. It presents. Close it.
2. With the app running, clear its task and relaunch the activity with the
   command below (`0x10008000` is
   `FLAG_ACTIVITY_NEW_TASK | FLAG_ACTIVITY_CLEAR_TASK`):

   ```sh
   adb shell am start -f 0x10008000 -a android.intent.action.MAIN \
     -c android.intent.category.LAUNCHER \
     -n com.example.truesheetsharedname/.MainActivity
   ```

3. Wait until the app shows the next copy (for example, `App copy #2`) and the
   log shows the old copy's `unmounted` line.
4. Tap **present('app-sheet')**.

If the copy number starts over, or the old copy's `unmounted` line comes
before the new copy's `mounted` line, that relaunch didn't overlap the two
roots on one JS runtime: don't count it.

### The same order in one root (optional)

Start with both switches off and no sheet open.

1. Switch **Sheet A** on, then **Sheet B**.
2. Switch **Sheet A** off.
3. Tap **present('shared-sheet')**.

## Expected

The sheet that is still mounted presents: the new copy's sheet after the
relaunch, and Sheet B.

## Actual

`present()` rejects with `TrueSheet: sheet with name "app-sheet" not found.
Check your name prop.` (or `"shared-sheet"`), and **Result** starts with
`BUG:`.

On a Pixel 6a emulator (Android 13, API 33), debug build from a fresh clone of
this repo, Node 24.24.0:

| | 4.2.1 | With the fix below |
| --- | --- | --- |
| Task relaunched, then `present('app-sheet')` | Rejected after 5 of 5 relaunches (copies #2 to #6) | The new copy's sheet presented after 5 of 5 relaunches (copies #2 to #6) |
| The same order in one root | Rejects | Sheet B presents |

`present('app-sheet')` succeeded before the first relaunch in both runs. In
all ten counted relaunches, the new copy's mount log preceded the old copy's
cleanup log.

## Try the fix

Keep Metro running. Force-stop the app, so it loads the patched module from
scratch, then apply the patch:

```sh
adb shell am force-stop com.example.truesheetsharedname
git apply try-the-fix.patch
```

Open the app again. The fix is JavaScript only, so it needs no rebuild.

The patch changes `unregisterInstance()`, `componentDidUpdate()` and
`componentWillUnmount()` in `node_modules/@lodev09/react-native-true-sheet`
(`lib/module/TrueSheet.js`, which Metro loads, and the same change in
`src/TrueSheet.tsx`). A sheet removes its name from the registry only while
the entry still points to it. It registers its name when it mounts, and on an
update only when the name changes, after releasing the previous name if it
still owns it. A re-render of the old root's sheet with an unchanged name
can't take the entry back.

To undo it, force-stop the app again, run `git apply -R try-the-fix.patch` (or
`npm ci`) and open the app again.
