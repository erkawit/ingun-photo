# IngUn Photos for Android

A gallery, photo editor and video editor that can take the place of the phone's own. Kotlin and Android's own views; Android 8.0 or later.

- `Look.kt`, `Geometry.kt`, `Timeline.kt`, `Words.kt`, `Version.kt`: colours, crops, films and versions. They know nothing of Android and are tested by `CoreTest.kt`.
- `Library.kt`, `Grid.kt`, `MainActivity.kt`, `ViewerActivity.kt`: the gallery.
- `EditorActivity.kt`, `EditView.kt`, `Draw.kt`, `CollageActivity.kt`: the photo editor.
- `VideoActivity.kt`, `TimelineView.kt`, `Movie.kt`, `Export.kt`: the video editor, on AndroidX Media3.
- `Updater.kt`: updates, from this repository's releases.

## Build

```
./gradlew testDebugUnitTest assembleRelease
```

`tool/ci/smoke.sh` uses the app on an emulator and saves pictures of it. GitHub runs it on Android 9 and 14 after every push.

## Release

1. Set `versionCode` and `versionName` in `app/build.gradle`, and describe the version in `CHANGELOG.md` and `CHANGELOG.th.md`.
2. Publish a release on GitHub with the tag `vX.Y.Z`. The `Android` workflow attaches `IngUn-Photos.apk` and its checksum.

The workflow signs the app with the repository secret `INGUN_SIGNING_KEY`, a key that belongs to IngUn Photos alone. GitHub never shows a secret again, so keep a copy of the key in a safe place. `signing/cert.pem` is its public certificate. For a new key, `tool/sign_apk.sh` prints the certificate to commit. Every version has to be signed with the same key, or phones refuse the update.
