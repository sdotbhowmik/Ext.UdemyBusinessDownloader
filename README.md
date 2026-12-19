# Samsung Udemy Downloader (SamsungU Udemy Business)

A Chrome/Edge extension that downloads videos from **SamsungU Udemy Business** courses into clean, chapter-wise folders, with a persistent download queue, quality selection, custom folder support and attached resources/subtitles.

> Use this extension only for content you are authorized to download. You are responsible for following Udemy's terms and your organization's policies.

---

## Features

- **Chapter-wise downloads:** videos are grouped and saved inside section folders.
- **Custom directory selection:** save directly into a folder you choose using the browser's File System Access API.
- **Persistent download queue:** managed by the extension background worker, so downloads continue when the popup window is closed.
- **Pause / Resume / Cancel / Retry Failed:** full queue controls with per-item progress and error details.
- **Concurrent downloads:** choose 1, 2 or 3 simultaneous downloads.
- **Quality selector:** Auto (best MP4), 1080p, 720p or 360p with automatic fallback.
- **Chapter UI:** collapsible-by-order section groups, section checkboxes, select entire section, search/filter.
- **Download history:** downloaded badges + **Download Missing Only** button.
- **Resources and subtitles:** optionally download attached PDFs/resources and `.vtt` subtitles.
- **Multi-subdomain support:** change the Udemy Business domain in Settings (default `samsungu.udemy.com`).
- **Logged-in user info & logout:** shows the signed-in user's name, email and avatar in the sidebar, with a **Log out** button.
- **DRM protection notice:** DRM/Widevine-protected lectures are detected and clearly marked as **DRM** (they cannot be downloaded).
- **Automatic retries:** lecture detail requests retry on temporary API errors.
- **Completion notification:** optional browser notification when the queue finishes.

---

## Download folder structure

Default (browser Downloads folder):

```text
Downloads\
â””â”€â”€ Udemy Download\
    â””â”€â”€ INSTRUCTOR NAME\
        â””â”€â”€ COURSE NAME\
            â””â”€â”€ Section N - CHAPTER NAME\
                â”œâ”€â”€ VIDEO TITLE.mp4
                â”œâ”€â”€ VIDEO TITLE.en_US.vtt        (if subtitles enabled)
                â””â”€â”€ _resources\
                    â””â”€â”€ resource-file.pdf        (if resources enabled)
```

Example:

```text
Downloads\Udemy Download\
â””â”€â”€ Stephane Maarek\
    â””â”€â”€ Ultimate AWS Certified Solutions Architect Associate 2027\
        â”œâ”€â”€ Section 1 - Introduction - AWS Certified Solutions Architect Associate\
        â”‚   â””â”€â”€ 1 Course Introduction - AWS Certified Solutions Architect Associate.mp4
        â”œâ”€â”€ Section 8 - High Availability and Scalability - ELB & ASG\
        â”‚   â””â”€â”€ 70 High Availability and Scalability.mp4
        â””â”€â”€ Section 15 - CloudFront & AWS Global Accelerator\
            â””â”€â”€ 169 CloudFront - ALBEC2 as an Origin.mp4
```

If you choose a custom folder in Settings, the same `INSTRUCTOR\COURSE\Section...` structure is created inside your chosen folder.

Notes:
- If a course has no chapters, videos are saved directly inside the course folder.
- Windows-invalid characters in chapter names are cleaned automatically (`:` becomes ` - `, `/` becomes space).
- Folder name options (instructor/course inclusion, zero-padded section numbers) can be changed in Settings.

---

## Installation

1. Download or clone this repository:

   ```bash
   git clone https://github.com/sdotbhowmik/Ext.UdemyBusinessDownloader.git
   ```

2. Open your browser's extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`

3. Turn on **Developer mode**.

4. Click **Load unpacked** and select the project folder (the folder containing `manifest.json`).

5. Pin the **Samsung Udemy Downloader** icon to your toolbar if needed.

---

## Usage

1. Sign in to your Udemy Business site (default: <https://samsungu.udemy.com>) in the same browser.
2. Click the **Samsung Udemy Downloader** icon to open the extension window.
3. On the **Courses** tab click **My Courses** / **Refresh** if needed.
4. Find your course and click **Get Video List**. Wait while the extension analyzes all lectures.
5. Videos are shown grouped by chapter:
   - Click **Download** on a single video.
   - Tick videos and click **Download Selected**.
   - Use **Download Section** to queue a full chapter.
   - Use **Download Missing Only** to skip videos already in your download history.
   - Use the search box to filter by video or section title.
6. Open the **Downloads** tab to monitor progress, pause/resume, cancel or retry failed items.

### Important

- Analysis runs in the extension window (keep it open while analyzing a course).
- Queue downloads continue in the background even after closing the window.
- **Re-Analyze Videos** refreshes the lecture list (use it after changing course content or fixing errors).
- For browser-folder mode, turn off **"Ask where to save each file before downloading"** if you want completely automatic saving.

---

## Settings

Open the **Settings** tab inside the extension:

| Setting | Description |
|---|---|
| Udemy Business domain | Your Udemy Business subdomain (default `samsungu.udemy.com`). |
| Download location | Browser Downloads folder or a custom folder chosen with **Choose Folder...**. |
| Folder name inside Downloads | Root folder name for browser-folder mode (default `Udemy Download`). |
| Include instructor/course folder | Toggle those levels in the saved path. |
| Pad section numbers | Save as `Section 01` instead of `Section 1`. |
| Video quality | Auto (best MP4), 1080p, 720p or 360p. |
| Concurrent downloads | 1, 2 or 3 downloads at a time. |
| Download attached resources | Saves downloadable PDFs/files under `_resources`. |
| Download subtitles | Saves `.vtt` subtitles for the selected language. |
| Subtitle language | Locale code such as `en_US`, `en_GB`, `hi_IN`, etc. |
| Notification on finish | Shows a browser notification when the queue completes. |

Settings save automatically.

### Custom folder mode notes

- Chrome/Edge may ask you to re-approve the selected folder after a browser restart.
- If a download fails with a folder-permission error, select the folder again in Settings.
- Directory writing uses an offscreen document, so queue downloads can continue after closing the popup.

---

## DRM-protected courses

Some Udemy Business courses are delivered with **Widevine DRM** encryption. Those videos are encrypted streams that require a licensed player/decryption key, and this extension does not bypass DRM protection.

- DRM-protected lectures are detected automatically during course analysis.
- They show a **DRM** badge in the video list and are disabled/skipped instead of appearing as a generic download error.
- Only courses/videos that expose standard downloadable MP4 streams can be downloaded.

---

## Updating from v1.x

1. Pull the latest code or download the latest files.
2. Go to your extensions page and click **Reload** on Samsung Udemy Downloader.
3. Open the extension, check **Settings**, then click **Re-Analyze Videos** the next time you open a course.

Already-downloaded old files are not moved automatically. New downloads use the new chapter-wise structure.

---

## Troubleshooting

| Problem | What to try |
|---|---|
| "Please log in to Udemy Business" | Log in at your Udemy Business site, then click **I'm Logged In, Retry** or reopen the extension. |
| Courses or videos are missing | Click **Refresh** on Courses, or **Re-Analyze Videos** inside a course. |
| A video row shows **ERROR** | The lecture details could not be loaded. Click **Re-Analyze Videos** to retry. |
| Queue item failed | Use **Retry Failed** in the Downloads tab. Check the login session if all items fail. |
| Directory permission denied | Choose the folder again in **Settings â†’ Choose Folder...**. |
| Download is stuck at 0% | Check your internet connection, disk space, or pause/resume the queue. |
| A video shows a **DRM** badge | Udemy encrypts that lecture with Widevine DRM. This extension only downloads unprotected MP4 streams and does not bypass DRM. |
| Old extension UI still appears | Reload the extension from `chrome://extensions` (or `edge://extensions`). |

---

## Project structure

```text
manifest.json          Chrome Manifest V3 configuration
service-worker.js      Popup window + persistent download queue manager
offscreen.html/js      Writes downloaded streams into a user-selected directory
popup.html/js          Extension UI (courses, chapter list, queue, settings)
curriculum.js          Maps videos to chapters, builds queue paths, stream/caption helpers
api.js                 Udemy API client with cookies, async fetch, retries and backoff
settings.js            Settings defaults, normalization and storage helpers
fs-store.js            IndexedDB storage for the selected directory handle
css/popup.css          Extension UI styles
tests/                 Unit tests for curriculum, paths, quality and settings logic
```

---

## Development

Run syntax checks and unit tests with Node.js:

```bash
node --check service-worker.js
node --check popup.js
node --check curriculum.js
node --check settings.js
node --check api.js
node --check fs-store.js
node --check offscreen.js
node --test tests/curriculum.test.js
```

---

## Developer

**Subrata Kumar Bhowmik** â€” Software Test Lead & Developer

- Email: [sdotbhowmik@gmail.com](mailto:sdotbhowmik@gmail.com)
- Website: [subrata.tech](https://subrata.tech/)
- GitHub: [github.com/sdotbhowmik](https://github.com/sdotbhowmik)
- Repository: [Ext.UdemyBusinessDownloader](https://github.com/sdotbhowmik/Ext.UdemyBusinessDownloader)
- Report a bug: [Open an issue](https://github.com/sdotbhowmik/Ext.UdemyBusinessDownloader/issues)

You can also see these details inside the extension in the **About** tab.

---

## License

See [LICENSE](LICENSE).
