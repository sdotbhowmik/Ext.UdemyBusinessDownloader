# Udemy Downloader (SamsungU Udemy Business)

A Chrome/Edge extension that helps you download videos from **samsungu.udemy.com** courses into clean, chapter-wise folders.

> Use this extension only for content you are authorized to download. You are responsible for following Udemy's terms and your organization's policies.

---

## What's new in v1.1.0

- **Chapter-wise downloads:** videos are saved inside section folders instead of one big flat folder.
- **Automatic retry:** lecture details are retried up to 3 times so temporary API errors do not silently skip videos.
- **Safer queue:** `ERROR` rows are skipped instead of blocking the rest of the download queue.

---

## Features

- Lists your enrolled Udemy Business courses.
- Shows course videos with titles, thumbnails and quality info.
- Download a single video or select multiple videos to download sequentially.
- Saves each video under its chapter/section folder.
- Respects the `Downloads\Udemy Download\...` folder structure.

---

## Download folder structure

Videos are saved as:

```text
Downloads\
└── Udemy Download\
    └── INSTRUCTOR NAME\
        └── COURSE NAME\
            └── Section N - CHAPTER NAME\
                └── VIDEO TITLE.mp4
```

Example:

```text
Downloads\Udemy Download\
└── Stephane Maarek\
    └── Ultimate AWS Certified Solutions Architect Associate 2027\
        ├── Section 1 - Introduction - AWS Certified Solutions Architect Associate\
        │   └── 1 Course Introduction - AWS Certified Solutions Architect Associate.mp4
        ├── Section 3 - Getting started with AWS\
        │   └── 8 AWS Cloud Overview - Regions & AZ.mp4
        └── Section 8 - High Availability and Scalability - ELB & ASG\
            └── 70 High Availability and Scalability.mp4
```

Notes:

- If a course has no chapters, videos are saved directly in the course folder.
- Windows-invalid characters in chapter names are cleaned automatically (for example `:` becomes ` - `).
- Downloads go to your browser's default Downloads folder.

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

5. Pin the **Udemy Downloader** icon to your toolbar if needed.

---

## Usage

1. Sign in to <https://samsungu.udemy.com> in the same browser.
2. Click the **Udemy Downloader** extension icon to open its window.
3. Click **My Courses** and wait for your course list to load.
4. Find your course and click **Get Video List**.
5. Wait while the extension analyzes the course videos.
6. Download videos in either of these ways:
   - Click **Download** on a single video row.
   - Tick the videos you want, or click **Select All**, then click **Download Selected Videos**.

### Important

- Keep the downloader popup window open while a batch download is running.
- Chrome may ask where to save each file. For automatic downloads, turn off **"Ask where to save each file before downloading"** in your browser settings.
- Use **Re-Analyze Videos** if the video list looks outdated.
- Use **Re-Analyze course list** if a newly enrolled course is missing.

---

## Updating from an older version

1. Pull the latest code or download the latest files.
2. Go to your extensions page and click **Reload** on Udemy Downloader.
3. Open the downloader and click **Re-Analyze Videos** so the video list is rebuilt with chapter information.

Already-downloaded old files are not moved automatically. New downloads will use the chapter-wise folder structure.

---

## Troubleshooting

| Problem | What to try |
|---|---|
| Extension says "Please log in on Udemy..." | Log in at `https://samsungu.udemy.com`, then restart/reload the extension. |
| Courses or videos are missing | Click **Re-Analyze course list** or **Re-Analyze Videos**. |
| A row shows **ERROR** | The video details could not be fetched. Wait a bit and click **Re-Analyze Videos** to try again. |
| Download did not start or stopped | Make sure the popup window stays open, check your internet connection and disk space, then retry. |
| Files are still in the flat course folder | Reload the extension, click **Re-Analyze Videos**, and download again. |

---

## Project structure

```text
manifest.json          Chrome Manifest V3 configuration
createWindow.js        Opens the popup window from the extension icon
popup.html             Extension UI
background.js          Course/video fetching and download queue logic
curriculum.js          Maps videos to chapter folders and sanitizes names
tests/                 Unit tests for curriculum mapping
```

---

## Development

Run syntax checks and unit tests with Node.js:

```bash
node --check background.js
node --check curriculum.js
node --test tests/curriculum.test.js
```

---

## License

See [LICENSE](LICENSE).
