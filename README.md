# Udemy Business Downloader

A Chrome/Edge extension for downloading videos from **Udemy Business** courses. Videos are saved into section folders with a persistent download queue, quality selection, custom folder support, resources, subtitles, download history and DRM detection.

> Use this extension only for content you are authorized to download. You are responsible for following Udemy's terms and your organization's policies.

---

## Features

- **Section-wise downloads:** videos are saved inside folders named after their chapter/section.
- **Custom directory selection:** save directly into a folder you choose using the browser's File System Access API.
- **Persistent download queue:** managed by the extension background worker, so downloads continue when the extension window is closed.
- **Queue controls:** Pause, Resume, Cancel, Retry Failed, Clear Finished and Open Downloads Folder.
- **Concurrent downloads:** choose 1, 2 or 3 simultaneous downloads.
- **Video quality:** Auto (best MP4), 1080p, 720p or 360p with automatic fallback.
- **Course video UI:** section groups, section checkboxes, single video or section downloads, search/filter, downloaded badges and **Download Missing Only**.
- **Resources and subtitles:** optionally download attached PDFs/resources and `.vtt` subtitles.
- **Logged-in user info:** sidebar shows the signed-in user's avatar/initials, name and email.
- **Logout:** **Log out** button in the sidebar ends the Udemy session and returns to the login screen.
- **DRM detection:** DRM/Widevine-protected lectures are marked with a **DRM** badge and skipped.
- **Multi-subdomain support:** works with any Udemy Business subdomain; enter your organization's domain in Settings.
- **Automatic retries:** lecture detail requests retry on temporary API errors.
- **Completion notification:** optional browser notification when the queue finishes.
- **About page:** extension version, license and developer contact information.

---

## Extension UI

The extension window has a sidebar with these tabs:

| Tab | What it shows |
|---|---|
| **Courses** | Your Udemy Business courses, then the selected course's videos grouped by section. |
| **Downloads** | Live download queue, progress, failed items and queue controls. |
| **Settings** | Download folder, quality, concurrency, subtitles, resources, domain and notification options. |
| **FAQ** | Common questions and troubleshooting tips. |
| **About** | Developer details, links, version and license info. |

The sidebar footer also shows the logged-in user's avatar, name and email with a **Log out** button.

---

## Download folder structure

Default (browser Downloads folder):

```text
Downloads\
+-- Udemy Download\
    +-- INSTRUCTOR NAME\
        +-- COURSE NAME\
            +-- Section N - CHAPTER NAME\
                +-- VIDEO TITLE.mp4
                +-- VIDEO TITLE.en_US.vtt        (if subtitles enabled)
                +-- _resources\
                    +-- resource-file.pdf        (if resources enabled)
```

Example:

```text
Downloads\Udemy Download\
+-- Stephane Maarek\
    +-- Ultimate AWS Certified Solutions Architect Associate 2027\
        +-- Section 1 - Introduction - AWS Certified Solutions Architect Associate\
        |   +-- 1 Course Introduction - AWS Certified Solutions Architect Associate.mp4
        +-- Section 8 - High Availability and Scalability - ELB & ASG\
        |   +-- 70 High Availability and Scalability.mp4
        +-- Section 15 - CloudFront & AWS Global Accelerator\
            +-- 169 CloudFront - ALBEC2 as an Origin.mp4
```

If you choose a custom folder in **Settings**, the same `INSTRUCTOR\COURSE\Section...` structure is created inside your chosen folder.

Notes:
- If a course has no chapters, videos are saved directly inside the course folder.
- Windows-invalid characters in section names are cleaned automatically (`:` becomes ` - `, `/` becomes space).
- Folder options (instructor/course folders, zero-padded section numbers) can be changed in Settings.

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

5. Pin the **Udemy Business Downloader** icon to your toolbar if needed.

---

## Usage

1. Sign in to your organization's Udemy Business site in the same browser.
2. Click the **Udemy Business Downloader** icon to open the extension window.
3. First time only: open **Settings**, enter your Udemy Business domain (the subdomain from your browser address bar, e.g. `your-company.udemy.com`) and wait for it to save.
4. The sidebar footer will show your Udemy avatar/initials, name and email. Use **Log out** there anytime to sign out.
5. On the **Courses** tab:
   - Click **Refresh** to reload your course list if needed.
   - Find a course and click **Get Video List**.
   - Wait while the extension analyzes the course lectures.
6. The course view lists videos grouped by section:
   - **Download** / **Re-Download** on a row downloads one video.
   - Tick videos and click **Download Selected**.
   - Use the section checkbox or **Download Section** to queue an entire section.
   - Use **Download Missing Only** to queue videos not already marked as **Downloaded**.
   - Use the search box to filter videos or sections by title.
   - **Re-Analyze Videos** refreshes the lecture list.
7. Open the **Downloads** tab to:
   - See overall and per-file progress.
   - **Pause**, **Resume**, **Cancel** or **Retry Failed** items.
   - **Clear Finished** items or **Open Downloads Folder**.
8. Open **Settings** to change your Udemy Business domain, download location, quality, concurrency, subtitles or resources.
9. Open **About** to see extension version, license and developer contact links.

### Important notes

- Course analysis runs in the extension window; keep it open while analyzing a course.
- Queue downloads are handled in the background and continue after closing the extension window.
- For browser-folder mode, turn off **"Ask where to save each file before downloading"** in your browser settings for automatic saving.
- If the analysis finishes with errors, click **Re-Analyze Videos** and try again.

---

## Settings

Open the **Settings** tab inside the extension:

| Setting | Description |
|---|---|
| Udemy Business domain | Your organization's Udemy Business subdomain (e.g. `your-company.udemy.com`). Required on first setup. |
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
- If a download fails with a folder-permission error, choose the folder again in **Settings > Choose Folder...**.
- Directory writing uses an offscreen document, so queue downloads can continue after closing the extension window.

---

## DRM-protected courses

Some Udemy Business courses use **Widevine DRM** encryption. Those videos are encrypted streams that require a licensed player/decryption key, and this extension does not bypass DRM protection.

- DRM-protected lectures are detected during course analysis.
- They show a **DRM** badge in the video list and are disabled/skipped.
- Only courses/videos that expose standard downloadable MP4 streams can be downloaded.

---

## Updating from an older version

1. Pull the latest code or download the latest files.
2. Go to your extensions page and click **Reload** on **Udemy Business Downloader**.
3. Open the extension, review **Settings**, then click **Re-Analyze Videos** the next time you open a course.

Already-downloaded old files are not moved automatically. New downloads use the section-folder structure.

---

## Troubleshooting

| Problem | What to try |
|---|---|
| "Enter your organization's Udemy Business domain in Settings" | Open **Settings**, enter your Udemy Business subdomain and wait for it to save. |
| "Please log in to Udemy Business" | Log in at your Udemy Business site, then click **I'm Logged In, Retry** or reopen the extension. |
| Logged-in user info is missing | Click **Refresh** on the Courses tab or reopen the extension. |
| Courses or videos are missing | Click **Refresh** on Courses, or **Re-Analyze Videos** inside a course. |
| A video row shows **ERROR** | Lecture details could not be loaded. Click **Re-Analyze Videos** to retry. |
| A video shows a **DRM** badge | Udemy encrypts that lecture with Widevine DRM. This extension only downloads unprotected MP4 streams and does not bypass DRM. |
| Queue item failed | Use **Retry Failed** in the Downloads tab. Check the login session if all items fail. |
| Directory permission denied | Choose the folder again in **Settings > Choose Folder...**. |
| Download is stuck at 0% | Check your internet connection, disk space, or pause/resume the queue. |
| Old extension UI still appears | Reload the extension from `chrome://extensions` (or `edge://extensions`). |

---

## Project structure

```text
manifest.json          Chrome Manifest V3 configuration
service-worker.js      Popup window + persistent download queue manager
offscreen.html/js      Writes downloaded streams into a user-selected directory
popup.html/js          Extension UI (courses, sections, queue, settings, FAQ, about)
curriculum.js          Maps videos to chapters, builds queue paths, DRM/stream/caption helpers
api.js                 Udemy API client (courses, user info, logout path, retries/backoff)
settings.js            Settings defaults, normalization and storage helpers
fs-store.js            IndexedDB storage for the selected directory handle
css/popup.css          Extension UI styles
icon16.png             Extension icons
icon48.png
icon128.png
tests/                 Unit tests for curriculum, paths, DRM, logout and settings logic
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

**Subrata Kumar Bhowmik** - Software Test Lead & Developer

- Email: [sdotbhowmik@gmail.com](mailto:sdotbhowmik@gmail.com)
- Website: [subrata.tech](https://subrata.tech/)
- GitHub: [github.com/sdotbhowmik](https://github.com/sdotbhowmik)
- Repository: [Ext.UdemyBusinessDownloader](https://github.com/sdotbhowmik/Ext.UdemyBusinessDownloader)
- Report a bug: [Open an issue](https://github.com/sdotbhowmik/Ext.UdemyBusinessDownloader/issues)

You can also see these details inside the extension in the **About** tab.

---

## License

See [LICENSE](LICENSE).
