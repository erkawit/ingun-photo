// Single place for release facts.
// published: false hides every download link and shows "in development". Set it to true once the files are on the release.
// Links name the version, because releases/latest breaks while a new release has no files yet.
window.RELEASE = {
  published: false,
  repo: "", // the repository is private, so the site does not link to it. Fill in https://github.com/erkawit/ingun-photo once it is public.
  version: "",
  sums: "",
  // url: the download, alt: a second kind of file, altName: what to call it, requires: the lowest system version
  windows: { url: "", alt: "", altName: "", size: "", requires: "" },
  mac: { url: "", alt: "", altName: "", size: "", requires: "" },
  linux: { url: "", alt: "", altName: "", size: "", requires: "" },
  android: { url: "", alt: "", altName: "", size: "", requires: "" },
  // What the published version does. The table shows once there are rows.
  // [Thai, English, Windows, Mac, Linux, Android]: true, false or "untested" (built, not tried on a real device).
  features: []
};
