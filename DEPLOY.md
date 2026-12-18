# Deploy Timestamp Camera from your iPhone (free, no Mac/PC/Apple Developer account)

You will put the files on GitHub Pages (free HTTPS hosting), then install the app from Safari.
Time needed: about 15 minutes. Use **Safari** for everything.

## Step 1 – Get the files into the Files app
1. In the Claude app, open `TimestampCameraPWA.zip` → Share → **Save to Files**.
2. In the Files app, tap the zip once. iOS unzips it into a folder named `TimestampCameraPWA`.

## Step 2 – Create a free GitHub account
1. Safari → github.com → **Sign up**. Confirm your email.

## Step 3 – Create the repository
1. Go to github.com/new
2. Repository name: `timestamp-camera`
3. Choose **Public**. Tick **Add a README file**. Tap **Create repository**.

## Step 4 – Upload the files
1. In your repository tap **Add file → Upload files** (if you don't see it, tap the **aA** icon in Safari's address bar → **Request Desktop Website**).
2. Tap **choose your files** → **Choose Files** → browse to the `TimestampCameraPWA` folder.
3. Tap **Select** (top right) and tap every file: `index.html, styles.css, app.js, core.js, exif.js, db.js, gps.js, sw.js, manifest.webmanifest, icon-180.png, icon-192.png, icon-512.png` (DEPLOY.md and README.md are optional). Tap **Open**.
4. Wait until all files are listed, scroll down, tap **Commit changes**.
5. The files must sit in the repository root (not inside a sub-folder). Check that `index.html` is visible on the repository's main page.

## Step 5 – Turn on GitHub Pages
1. In the repository tap **Settings** (may be under the "…" menu or tabs; use Request Desktop Website if hidden).
2. Left menu → **Pages**.
3. Under *Build and deployment* → Source: **Deploy from a branch**. Branch: **main**, folder: **/ (root)** → **Save**.
4. Wait 1–3 minutes and refresh. It shows: *Your site is live at* `https://YOURNAME.github.io/timestamp-camera/`

## Step 6 – Open and install
1. Open that address in Safari. Allow **Camera** and **Location** when asked. Confirm the clock, the GPS chip and the camera work.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. From now on ONLY use the Home Screen icon. The installed app has its own separate storage; photos taken in a Safari tab do not appear in it.
4. In the installed app: Settings tab → **Request persistent storage**.

## iPhone settings that matter
- Settings → Privacy & Security → **Location Services** → ON → **Safari Websites** (or the app's own entry) → **While Using**, and **Precise Location ON**. Without Precise, accuracy will be poor (the app warns you).
- Settings → Apps → Safari → Camera / Location (iOS 18) must not be "Deny".
- iOS may ask for camera/location permission again each time you open a Home Screen web app. That is an iOS behaviour.

## Test offline
Open the app once online. Then switch on Airplane Mode, turn Wi-Fi off and reopen it: camera, GPS (satellite), watermark and gallery still work. Only the address lookup needs internet.

## Saving photos to your Photos library
Gallery → photo → **Share** → choose Original / Watermarked / Both → **Save Image**. If the share sheet shows **Options**, keep **Location** on so the GPS EXIF stays.

## Updating the app later
1. On GitHub open the file, tap the pencil to edit, or upload a replacement with the same name.
2. **Always change the version in `sw.js`** (line `const CACHE = 'tscam-v1.0.0';` → e.g. `v1.0.1`), otherwise phones keep the old cached files.
3. Close and reopen the app (twice if you still see the old version).

## Troubleshooting
- **Page 404** → Pages not enabled yet, or files are inside a folder. `index.html` must be in the root.
- **Camera black / "access is off"** → Allow in the prompt, or iPhone Settings → Apps → Safari → Camera.
- **GPS stuck on "acquiring"** → Go near a window/outside; check Location Services and Precise Location.
- **Old version showing** → bump `CACHE` in `sw.js`, reopen the app.
- **Photos missing after reinstall** → Deleting the Home Screen app deletes its data. Export what you need first.

## Honest limitations
- GPS EXIF **is** embedded in both JPEGs (verified), plus a JSON record via Share.
- Web apps on iPhone cannot use the flash/torch or tap-to-focus. The front camera has an optional screen flash.
- Photos are grabbed from the camera video stream (up to 12 MP on your XS Max, resolution varies), so quality is lower than the built-in Camera app and no HEIC/Live Photo.
- Timestamps use the iPhone clock; GPS is what Safari reports. Not proof of authenticity.
- Address lookup uses OpenStreetMap over the internet; turn it off in Settings for fully offline/private use.
- Browser storage can be cleared by iOS if you never install the app or are very low on space. Export important photos.
- Your photos never leave your phone. GitHub only hosts the app code.
