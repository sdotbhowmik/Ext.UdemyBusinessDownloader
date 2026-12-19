# UdemyDownloader
Download SamsungU Udemy Courses Video using browser Extension

## Features
- Downloads videos chapter-wise into section folders:
  `Downloads\Udemy Download\INSTRUCTORNAME\COURSENAME\Section N - CHAPTERNAME\VIDEONAME.mp4`
- Falls back to the course folder directly if a course has no chapters.
- Retries lecture API requests up to 3 times so temporary API errors do not silently skip videos.
- Skips unavailable/ERROR rows instead of stalling the download queue.

## Installation
- Download the file
- Go to Browser Settings
- Navigate to extensions
- Click Manage extensions
- Switch on Developer mode
- Load unpacked then find the downloaded file
- Load the whole folder
- enjoy

## After updating
- Reload the extension from `chrome://extensions` (or `edge://extensions`).
- Open the downloader and click **Re-Analyze Videos** if you still have an old cached video list.
