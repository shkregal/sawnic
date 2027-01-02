# <img src="assets/icon.png" width="46" height="46" alt="" align="absmiddle"> Sawnic

Listen to your [Navidrome](https://www.navidrome.org/) library on Windows, Linux and Android. Find a new mix, play an album, follow synced lyrics or take your favorites offline.

## Download

[**Get the latest release**](https://github.com/shkregal/sawnic/releases/latest)

Under **Assets**, choose **one file** for your device. Each package includes everything you need to run Sawnic. You’ll need a Navidrome server address and account to sign in.

| Device | File | How to install |
| --- | --- | --- |
| Windows x64 | `.exe` | Run the installer and open Sawnic from the Start menu. |
| Ubuntu, Debian or Linux Mint x64 | `.deb` | Open the package in your software installer and choose **Install**. |
| Android 8.0 or later | `.apk` | Open the file on your phone and tap **Install**. Keep Android System WebView up to date. |
| Other Linux x64 distributions | `.AppImage` | In **Properties → Permissions**, allow the file to run as a program, then open it. |

The Windows installer is unsigned. The Android package is signed. The `.yml` and `.blockmap` files are for automatic updates. To verify a download, compare its SHA-256 hash with the entry in `SHA256SUMS.txt`.

## What’s new in 0.7.3

- Find a track by typing the artist, title and album in any order. Extra spaces and capitalization no longer affect matches.
- Open [Search](#search) for recent queries, genres and albums. See the top result or filter by tracks, artists, albums and playlists.
- On desktop, Home sits closer to the logo and the Genres grid sits closer to its heading.
- [Discord Rich Presence](#discord-rich-presence) is on by default for new desktop profiles. Sawnic keeps your saved choice.

## Navidrome plugins

You can browse your library and play music with a regular Navidrome account. Server administrators can enable the features below independently. Each repository includes setup instructions.

| Feature in Sawnic | Server repositories | What to set up |
| --- | --- | --- |
| **My Wave**, **Your Mix**, **Track radio** and **Autoplay** | [AudioMuse-AI](https://github.com/NeptuneHub/AudioMuse-AI) and its [Navidrome plugin](https://github.com/NeptuneHub/AudioMuse-AI-NV-plugin) | Analyze your library with AudioMuse-AI and connect the plugin to it. Navidrome can then suggest tracks that sound similar. |
| **[Top Charts](#shared-charts)** and play counts on artist pages | [Sawnic Charts](https://github.com/shkregal/sawnic-charts) | Install the plugin and charts service, then grant access to users. The 7-day and 30-day charts require Charts 1.1 or later and Navidrome listening history. |
| **Control desktop playback from Android** | [Sawnic Connect](https://github.com/shkregal/sawnic-connect) | Install the plugin and relay, then grant access to the account you use on both devices. See [Android](#android) for device setup. |

## Screenshots

Sawnic 0.7.3 on desktop and Android, captured in Chromium with the same demo library.

![Desktop Home with My Wave, favorite tracks, recently played albums and the player](docs/screenshots/desktop-home.png)

### Android

<p align="center">
  <img src="docs/screenshots/android-home.png" width="32%" alt="Android Home with My Wave, favorite tracks and recently played albums">
  <img src="docs/screenshots/android-album.png" width="32%" alt="Burning Sky by Mira Vale with the album track list and download controls">
  <img src="docs/screenshots/android-player.png" width="32%" alt="Now playing with album art, playback controls, audio output, lyrics and queue">
</p>

### Search results

<p align="center">
  <img src="docs/screenshots/desktop-search.png" width="73%" alt="Desktop search for Mira Vale with the artist, matching tracks and albums">
  <img src="docs/screenshots/android-search.png" width="23%" alt="Android search with five filters and the top result above the track list">
</p>

### My Wave

<p align="center">
  <img src="docs/screenshots/desktop-wave.png" width="73%" alt="Desktop My Wave with six moods and a selection of tracks for Happy">
  <img src="docs/screenshots/android-wave.png" width="23%" alt="Android My Wave with Happy selected and a search field for the mix">
</p>

<details>
<summary>Favorites on desktop and Android</summary>

<p align="center">
  <img src="docs/screenshots/desktop-favorites.png" width="73%" alt="Desktop Favorites sorted by date liked with search and download controls">
  <img src="docs/screenshots/android-favorites.png" width="23%" alt="Android Favorites with downloaded tracks and shuffle and play controls">
</p>

</details>

<details>
<summary>Albums on desktop</summary>

![Desktop album grid sorted by date added, with album search and the player](docs/screenshots/desktop-albums.png)

</details>

## First listen

1. Enter **your own server URL**, including `https://`. On desktop, replace the prefilled address if you use a different server.
2. Enter your Navidrome username and password and sign in. **Remember me on this device** is already selected on Android and on computers with secure storage. Turn it off on a shared device.
3. On **Home**, start **My Wave**, switch to **Your Mix** or open an album in **Recently played**.

**My Wave** and **Your Mix** ask Navidrome for songs similar to selected tracks. Sawnic tries sonic matches first, then similar songs by track ID and local recommendations. A regular Navidrome login is enough. By default, My Wave plays six new songs followed by a favorite when your library allows it. Your Mix brings back familiar songs more often.

Mood and tempo are estimates. Sawnic uses mood tags and BPM when available, with genres, song titles and related tracks as weaker clues. You can change these preferences while listening.

Select a mix title or the background to see its tracks. Select a cover to start at that song. On desktop, hover over a cover to preview the artist and title or drag across the banner to switch mixes.

Use **Previous**, **Play/Pause** and **Next** in the player. By default, **Previous** goes back one track during the first three seconds or while paused. After three seconds, press it once to restart the song or twice to go back one track.

Select the track title in the desktop player or the expanded player on Android to open the album. Select an artist's name to open their profile. On desktop, click the cover to open **Now playing**, or right-click a track to go directly to its album or any credited artist.

Under **Settings → Sound**, enable **Show speed controls in the player**. Use the speedometer to adjust playback speed and **Preserve pitch**. Both settings apply to all tracks and are saved for this account on this device. Hiding the controls temporarily returns playback to 1×.

When you stay signed in, Sawnic saves a separate catalog for each server and user. After the first sync, you can start listening while Sawnic checks for changes in the background. Signing out clears the catalog and keeps your downloads.

To listen offline, choose **Download** in Favorites, a playlist, an album, an artist page, a mix or a track radio session. You can also save Most played and Recently played tracks, plus genres on desktop. A ring around the arrow shows progress.

To save one song on Android, open **Now playing → … → Download this track**. On desktop, right-click a track and choose **Download** or use the arrow beside the heart in **Now playing**. A filled circle with a down arrow marks tracks available offline. To remove a copy, choose **Remove download** in the track menu or select the filled arrow in **Now playing** on desktop and confirm.

In **Favorites** and individual playlists, select the download arrow once to save the whole list and turn on **Auto-download** for this account and device. New tracks download when you add them or when Sawnic syncs changes from the server. Filtering or sorting the view has no effect on what downloads. The Favorites button and **Settings → General → Automatically download favorites** control the same preference. Albums and other collections are one-time downloads.

Select the arrow again to manage downloads. Switch off **Auto-download** to keep existing files, or choose **Remove download** and confirm to remove local copies. Tracks saved separately or in other downloaded collections stay available. One-time downloads made in earlier versions stay as they are until you enable auto-download. Only downloaded tracks play offline.

**Remove all downloads** cancels pending transfers and clears offline copies for the signed-in account on this device. Your music on the server, playlists and likes stay intact. After clearing storage, auto-download applies only to new additions in Favorites and playlists where you enabled it.

Drag the right edge of the desktop sidebar to resize it. Drag it all the way left to show only icons, or double-click the edge to switch between icons and your previous width. Sawnic remembers the layout. With the divider focused, use the left and right arrow keys to resize it or Enter to toggle it.

Open **Recently played** in the desktop sidebar or in **Library** on Android. Switch between **Tracks** and **Albums**. Your device remembers the last view. Home always shows recently played albums, with one cover per album.

Choose **Dark**, **Light**, **OLED black** or **Linen** in **Settings → Appearance** on desktop and Android. Ten accent colors are available. Each device remembers its own selection.

## Search

Press **Ctrl+K** or click the search field on desktop. On Android, open **Search** and tap the field to type. Before you type, you can browse genres or return to recently played albums.

Try `Vale Sunward Mira` to find *Sunward* by Mira Vale. Every word must match, but the order does not matter. You can also use part of a word. The same matching works in Favorites and playlists.

**All** highlights the top result and previews matching tracks, artists, albums and playlists. Choose a filter to see every match in that category. On Android, **Tracks** also lets you show only downloaded songs.

Sawnic keeps up to five recent queries on this device for each server and account. Select one to run it again, use **×** to remove it or choose **Clear** to remove the entire search history.

## Audio quality

Turn on **Settings → Sound → Show audio quality in the player** on each device where you want the label. It appears under the artist in the desktop player and below the seek bar in Android’s full player. This setting is off by default and only controls the label.

Sawnic uses stream information and the original track metadata when available. For example, **FLAC · 990 kbps** shows a reported bitrate. **MP3 · ≈312 kbps** estimates an average from file size and duration. **MP3 · ≤128 kbps** shows the requested limit when the actual bitrate is unknown. Missing values are omitted.

## Shared charts

With [Sawnic Charts](https://github.com/shkregal/sawnic-charts) enabled for your account, **Home → Top Charts** ranks up to 50 tracks by plays across accounts in libraries you can access. On desktop and Android, the chart opens on **7 days** unless you have a saved period. Select **7 days**, **30 days** or **All time** on Home or in the full chart. Both views share your selection.

Find **Top Charts** directly below **Genres** in the desktop sidebar and in **Library** on Android. On desktop, you can hide the shortcut in **Settings → Sidebar** and still open the chart from Home.

Versions of Sawnic Charts before 1.1 show all-time totals only. The 7-day and 30-day charts use Navidrome’s recorded listening history. Server administrators can enable it with `EnableScrobbleHistory`. You can switch periods even when a ranking is empty. Without the charts service, Sawnic hides the section.

Artist profiles still show all-time server counts. **Most played** always reflects your personal listening history.

## Android

- **Settings → General** shows the server connection status and lets you change **Remember me on this device**, language, start page and automatic favorite downloads. You can start on **Genres**, **Recently added** or **Most played**. **Appearance** controls the theme, accent and compact layout.
- **Settings → Sound** includes autoplay, ReplayGain normalization, crossfade for automatic and manual track changes and a six-band equalizer with five presets. **Previous button** offers **Auto** (restart after three seconds of playback), **Previous track** and **Restart track**. The equalizer uses the device’s audio effects. Band frequencies and availability vary by device.
- Tap the speedometer in **Now playing** to choose a speed from 0.5× to 2× and optionally preserve pitch.
- **Home** shows up to five banners, including **Top This Week** when weekly rankings are available. Swipe in either direction or tap a dot to switch. Tap a cover to play its track or the background to open the mix. Refresh **My Wave** or **Your Mix** with the circular arrow. Open an album to see its tracks and more releases by the artist.
- **Now playing** opens when you tap the mini player. Use the microphone for lyrics and the list icon for the queue. Tap a timed lyric to seek or choose a song in the queue. Open **… → Sleep timer** to stop after a set duration or at the end of the track. The timer runs in the playback service, including when the screen is locked.
- **Shuffle** reorders the queue without restarting the current song. Turn it off to restore the original order. **Repeat** cycles through queue, track and off. The small **1** means the current song will repeat. Repeat takes priority over autoplay, and the sleep timer still stops playback.
- **Queue** remembers the track, position, order, shuffle and repeat for each account. After a restart, playback stays paused. Tap **… → Play next** on a song. In the queue, drag the grip to reorder upcoming tracks, tap **×** to remove one or **Clear** to remove all upcoming songs and stop autoplay for this queue.
- **Track radio** uses server suggestions when available and ranks tracks in your library. Refresh the selection without restarting the current track or save it as a playlist.
- **Copy link** in a track’s **…** menu creates a public link valid for seven days. Anyone with the link can listen. Your Navidrome account needs sharing permission.
- **Sawnic Connect** lets you choose between independent playback and a shared player. Once your administrator has set up the [plugin and relay](server/REMOTE.md), sign in on both devices with the same account and enable **Settings → Integrations → Sync with phone** on the computer. Open **Devices** next to Cast on Android and choose the computer. The regular player shows the desktop track, position and queue. Playback, seeking, shuffle, repeat and queue edits apply to that computer. Audio stays there. The Android media notification and lock screen also control that computer while Sawnic is in the background. Select **This phone** to return to the phone’s previous queue and position, paused. The desktop continues independently.
- **Audio output** opens from the Cast icon at the top of Home or in the full player. It selects Android audio devices such as your phone or connected headphones. Chromecast streaming is not included.
- **Background playback** works with the screen locked. Use the media notification or headset controls. The app pauses when it loses audio focus or headphones disconnect.
- **Downloads** use Wi-Fi or Ethernet by default. To allow offline music downloads over cellular, turn on **Settings → General → Download over mobile data**. This applies to individual songs, full collections and auto-downloads. Streaming uses its own quality settings.
- **Background downloads** can pause when Android restricts background activity. After a force stop or reboot, open Sawnic to resume. If you did not save your sign-in, log in to the same account first. An interrupted track starts downloading again from the beginning. Signing out clears pending transfers.
- **Create a playlist** with **+** next to Playlists in Library or from a track’s **Add to playlist** menu. Name it, search your library and review the selection before saving to Navidrome. You can start with an empty playlist or select up to 50 tracks in order.
- **Favorites and playlists** have a download button by the track count. It saves the entire list and keeps new additions in sync, even during a search. Tap the sort label for ordering options or the arrow to reverse the order. Play and Shuffle use the matching tracks. Search by song, artist or album.
- **Streaming quality** is set separately for Wi-Fi and mobile data. The defaults are Original and 128 kbps. Bitrate limits require transcoding on the server.
- **Updates** appear on startup or in **Settings → General**. Confirm the Android installation prompt to keep your data.

## Desktop listening

- **Artist links** open profiles from album cards, track lists, the mix preview, radio, queue, lyrics and player. Click a name or focus it with Tab and press Enter. Selecting a name leaves playback alone.
- **Home** starts with Made for You on both desktop and Android. Favorite tracks, Recently played albums, Top Charts (when available), Recently added, Most played and Artists follow in that order. Each recently played album appears once. Open Albums from the sidebar to browse the full collection.
- **Library** supports album search and nine browsing modes. Press **Ctrl+K** to search. Select the heart on a track to update your favorites on the server.
- **Sorting and filters** are available in Favorites, Artists, Tracks and Recently added. Choose a sort field, then use the arrow to reverse the order. Each view remembers its own sort. In Recently added you can combine a date range with a genre and search by album or artist.
- **Autoplay** adds more recommendations near the end of the queue. It starts on and yields to repeat. Clear the queue to stop recommendations for this session or turn autoplay off in **Settings → Sound**.
- **Track radio** starts from a track’s right-click or **…** menu. Refresh the selection, shuffle it or save it as a Navidrome playlist. Sawnic ranks tracks locally and uses similar songs from the server when available.
- **Sleep timer** is in **Settings → Sound**. Set a duration or stop at the end of the track. The last 15 seconds fade out. Select the moon to extend or cancel the timer.
- **Normalize volume** in **Settings → Sound** starts off. Choose Quiet, Normal or Loud. Tracks without ReplayGain track gain stay unchanged. Sawnic limits boosts by the reported peak and avoids boosting when it is missing.
- **Offline listening** is available through **Now playing**, collection pages and track menus. Enable **Automatically download favorites** in **Settings → General** to save existing and new favorites. Removing a favorite keeps the downloaded copy. Stay signed in to reopen your downloads offline after a restart. Signing out leaves the copies on disk for this account.
- **Sound** is in **Settings → Sound**. The six-band equalizer starts off. Pick a preset or move a band by up to 12 dB. Double-click a slider to reset it. **Crossfade** starts at 0 seconds (off). Choose up to 12 seconds of overlap for automatic and manual track changes. Overlap is shortened for short tracks and when switching near the end of a song.
- **Playback** remembers volume and mute across restarts. Shuffle follows the order shown in the queue, and **Play next** takes priority. Select the microphone to open lyrics from Navidrome. With [synced lyrics](https://opensubsonic.github.io/docs/endpoints/getlyricsbysongid/), select a line to jump to it.
- **Previous button** in **Settings → Sound** controls the player, media keys, tray and taskbar controls. **Auto** uses the three-second rule. Choose **Previous track** to always go back one song or **Restart track** to always replay the current song.
- **Track speed** is optional. Select the speedometer to choose a speed between 0.5× and 2× or use the semitone buttons. Turn on **Preserve pitch** to change tempo alone. Double-click the slider to reset the speed. Hiding the controls temporarily returns all tracks to 1×.
- **Share a track** by right-clicking it or opening **⋯** and choosing **Copy link**. This creates a [public link](https://opensubsonic.github.io/docs/endpoints/createshare/) on your server for seven days and copies it to the clipboard. Anyone with the link can listen. Your account needs sharing permission.
- **Playlists** are saved on Navidrome. Search by track title, artist or album and sort the view without changing the saved order. Use **+** in the sidebar to create an empty playlist or choose up to 50 tracks in order. Drag a track onto a writable playlist in the sidebar to append it, or use **Add to playlist** from the track menu. To reorder upcoming tracks instead, drag a track by its grip in the queue. On desktop and Android, click or tap the playlist title to edit it in place. Press **Enter** or tap outside to save. Press **Esc** or leave the name blank to cancel. The **⋯** menu also offers rename and delete. Renaming keeps the track order and downloaded copies. After confirming deletion, you have 8 seconds to select **Undo** before Sawnic sends the request to Navidrome. If you delete several playlists in a row, **Undo all** restores the whole pending group. The tracks stay in your library. On desktop and Android, open a track’s **…** menu in an editable playlist and choose **Remove from playlist** to remove that occurrence.
- **Queue** remembers the order, current track, playback position, shuffle and repeat on this device for each server and account. The player starts paused. Drag a queue handle to reorder upcoming tracks, or focus it and press ↑ or ↓. System media controls work where supported.
- **Listening history** syncs to your connected Navidrome account on desktop and Android. Sawnic [reports the current track](https://opensubsonic.github.io/docs/endpoints/scrobble/) and counts a play once you hear 33% of the track. Seeking forward adds no listening time. Offline plays are saved separately for each server and user with the track ID and listening time. They sync when the connection returns or when you reopen the app with that account. Signing out pauses delivery until you sign back in to the same account.

Sawnic loads your catalog through [OpenSubsonic](https://opensubsonic.github.io/docs/endpoints/search3/) in batches of up to 500 tracks. The desktop app checks for catalog changes every minute and when the window regains focus. It refreshes favorites, recent albums and playlists separately every 15 minutes. When the server omits its last scan time, Sawnic also reloads the catalog after 24 hours. If the player cannot open the original stream, it can request an MP3 stream from servers that support transcoding.

## Desktop settings

Open **Profile** to check your server connection. You can change the saved login preference in **Settings → General**. Signing out removes saved credentials.

| Section | Options |
| --- | --- |
| General | Updates, language, start page, double-click playback, startup and tray behavior, downloads, saved login and listening history |
| Sound | Autoplay, Previous button, track speed controls, audio quality label, volume normalization, equalizer, presets, crossfade and sleep timer |
| Appearance | Dark, Light, OLED black or Linen, ten accent colors and compact layout |
| Sidebar | Choose which library sections to show. The Sawnic logo always takes you home. |
| Integrations | Share your current track through Discord Rich Presence |

Choose a **Start page** in **Settings → General** to open a specific section after sign-in. The default is **Home**. Enable **Start Sawnic at login** to reveal **Start minimized**. This option only affects automatic login launches. It uses the tray when available and enabled, or the taskbar otherwise.

The first time you close the window or press **Alt+F4**, choose **Quit** to exit or **Hide in tray** to keep music playing. Sawnic remembers your choice. Change it in **Settings → General → Startup & system tray → Close to system tray**. If the tray is unavailable, closing the window quits Sawnic. **Ctrl+Q** and **Quit** in the tray menu always exit directly.

### Desktop playback controls

Use the side buttons on your mouse to go back and forward through your page history. They follow the same history as the arrows in the sidebar.

Click the tray icon to hide the window or bring it back. A minimized window is restored. On Linux, the desktop determines how the tray icon is activated. Right-click the tray icon while signed in to go back, play or pause and skip ahead. The same controls appear in the Windows taskbar thumbnail. Minimize the window to keep the taskbar button visible when closing to tray is enabled.

Linux desktops can use system media controls. For buttons directly under the window preview, the optional [Sawnic playback controls](cinnamon/sawnic-controls@sawnic) extension supports Cinnamon 6.6 with **Grouped window list** and thumbnails enabled.

1. Copy the `sawnic-controls@sawnic` folder from `cinnamon/` into `~/.local/share/cinnamon/extensions/`. Linux packages also include it under `resources/cinnamon/`.
2. Enable **Sawnic playback controls** in Cinnamon's Extensions settings.
3. Hover over the Sawnic window in the grouped window list. Disable the extension at any time to remove the buttons.

The extension uses a local socket in the user's private runtime directory. The player sends only the playback state and accepts previous, play/pause and next commands.

### Discord Rich Presence

Discord Rich Presence is on by default for new desktop profiles. You can turn it off in **Settings → Integrations → Discord Rich Presence**. Existing profiles keep their saved choice. To show your music, run the Discord desktop app and allow activity sharing in Discord. The public Sawnic application ID is built in. While you listen, Sawnic sends the title, artist and playback timing to the local Discord client. Pausing clears the activity. Library URLs and Navidrome credentials stay out of the activity. See [Discord RPC](https://docs.discord.com/developers/topics/rpc).

## Updates

Starting with 0.7.0, the update prompt shows a short list of changes when release notes are available. You can also read them when checking for updates manually. **Settings → General → Updates → Version history** marks the installed version and any available update with notes. Past entries are stored on your device.

Sawnic checks GitHub Releases shortly after launch and every 12 hours. On desktop and Android, select **Update** in the notification to download a new stable version. Choosing **Later** hides the notification for that version. You can disable automatic checks or select **Check for updates** in **Settings → General**.

**Android** checks the APK size, SHA-256 digest, package name, version and signing certificate before handing it to the Android installer. The first update may ask you to allow Sawnic to install apps. Confirm the system prompt to finish. A build signed with a different key needs updates from its own publisher.

**Desktop** downloads the update and restarts the installed app when you select **Update**. The update button is available in Windows, Debian and AppImage builds. **Install automatically on quit** is off by default. Enable it in **Settings → General** on supported installations to download updates in the background and install on full exit. Closing to the tray keeps playback running and postpones installation. Linux packages may require administrator approval. For a source checkout, pull the changes, run `npm ci` and restart with `npm start`.

Drafts, pre-releases and ordinary commits do not trigger notifications.

### Clear the cache

If the library looks out of date, choose **Clear cache and restart** in the desktop tray menu or near the bottom of **Settings → General** on Android. Confirm to rebuild the library index and artwork cache. Sign-in, preferences and downloaded audio are preserved. Rebuilding the full library requires a connection to your server.

## Build from source

Development requires Node.js 22.12 or later and npm.

```sh
git clone https://github.com/shkregal/sawnic.git
cd sawnic
npm ci
npm test
npm start
```

On Linux, use [Sawnic.sh](./Sawnic.sh) after the first build. Run `npm start` again to rebuild after changing the source.

To build local x64 packages in `release/`, run `npm run package:win` on Windows or `npm run package:linux` on Linux. Both commands disable publishing. Cross-building the Windows installer on Linux also requires Wine.

### Android build

To build the APK on Linux, install the desktop dependencies with `npm ci`, set `JAVA_HOME` to JDK 21 and `ANDROID_HOME` to an SDK with Android 35 and Build Tools 35.0.0. Run `bash android/build.sh` with zip and OpenSSL installed. The APK goes into `release/`. The first build creates a signing key and a passphrase in `~/.local/share/sawnic-signing` or `SAWNIC_KEY_DIR`. Keep both files private and backed up to sign future updates.

### Publishing a release

Add up to four short changes in English and Russian to [the version history](src/releaseHistory.js) before building. Run `node scripts/release-notes.mjs` and paste its full output at the start of the GitHub release description. The update prompt reads these notes in the app language. Settings keeps the bundled history available offline.

Use the tag `v` followed by the version in `package.json`. Upload all four packages, the Windows block map and the generated `latest.yml` and `latest-linux.yml` files from the same build. Verify the file hashes and attach `SHA256SUMS.txt`. Mark the release as latest when publishing. Keep the original filenames. Link to the corresponding source code and build instructions for that tag next to the downloads.

## Localization

English is the default. Choose Russian at sign-in, in **Settings → General** on desktop or in **Settings** on Android. Track titles and artist names appear as supplied by the server.

To add a language, use [en.js](src/locales/en.js) as a template, register the new dictionary in [i18n.js](src/i18n.js) and run `npm test` to check translations, placeholders and plural forms.

## License

Sawnic is licensed under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). See [NOTICE](NOTICE) for copyright and source information. Third-party components retain their own licenses.

You can fork, modify and distribute Sawnic under the GPL. If you publish a modified app, give it a distinct name and icon. The [name and logo policy](TRADEMARKS.md) explains how to credit Sawnic and identify unofficial builds.

## Credits

Thanks to [DanShkr](https://github.com/DanShkr) for the [offline download and progress controls](https://github.com/shkregal/sawnic/pull/1) in 0.5.7.

The [Sawnic icon](assets/disc.svg) draws on the chainsaw design at sawn.space. Font and dependency license notices are in [assets](assets/).
