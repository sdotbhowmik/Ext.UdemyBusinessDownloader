const test = require("node:test");
const assert = require("node:assert/strict");
const curriculum = require("../curriculum.js");
const settingsModule = require("../settings.js");
const apiModule = require("../api.js");

test("sanitizes chapter folder names for Windows", () => {
  assert.equal(
    curriculum.getChapterFolderName(
      8,
      "High Availability and Scalability: ELB & ASG"
    ),
    "Section 8 - High Availability and Scalability - ELB & ASG"
  );
  assert.equal(
    curriculum.getChapterFolderName(1, "Introduction - AWS Certified Solutions Architect Associate"),
    "Section 1 - Introduction - AWS Certified Solutions Architect Associate"
  );
  assert.equal(
    curriculum.getChapterFolderName(26, "Security: KMS/SSM? <test>. "),
    "Section 26 - Security - KMS SSM test"
  );
  assert.equal(curriculum.getChapterFolderName(2, ""), "Section 2");
  assert.equal(curriculum.getChapterFolderName(2, "Intro", true), "Section 02 - Intro");
});

test("maps video lectures to their chapters and preserves order", () => {
  const items = [
    { _class: "chapter", id: 10, object_index: 1, title: "Introduction" },
    { _class: "lecture", id: 101, object_index: 1, title: "Intro video", asset: { asset_type: "Video" } },
    { _class: "lecture", id: 102, object_index: 2, title: "Read me", asset: { asset_type: "Article" } },
    { _class: "lecture", id: 103, object_index: 3, title: "Second video", asset: { asset_type: "Video" } },
    { _class: "quiz", id: 104, object_index: 4, title: "Quiz" },
    { _class: "chapter", id: 20, object_index: 2, title: "Advanced: S3 & CDN" },
    { _class: "lecture", id: 201, object_index: 5, title: "S3 video", asset: { asset_type: "Video" } },
  ];

  const videos = curriculum.mapVideosToChapters(items);
  assert.deepEqual(
    videos.map((v) => [v.id, v.object_index, v.chapterFolder]),
    [
      [101, 1, "Section 1 - Introduction"],
      [103, 3, "Section 1 - Introduction"],
      [201, 5, "Section 2 - Advanced - S3 & CDN"],
    ]
  );
});

test("courses without chapters keep the original flat course folder", () => {
  const items = [
    { _class: "lecture", id: 1, object_index: 1, title: "A", asset: { asset_type: "Video" } },
    { _class: "lecture", id: 2, object_index: 2, title: "B", asset: { asset_type: "Video" } },
  ];
  const videos = curriculum.mapVideosToChapters(items);
  assert.equal(videos.length, 2);
  assert.equal(videos[0].chapterFolder, "");
  assert.equal(videos[1].chapterFolder, "");
});

test("videos before the first chapter go to an Uncategorized folder", () => {
  const items = [
    { _class: "lecture", id: 1, object_index: 1, title: "A", asset: { asset_type: "Video" } },
    { _class: "chapter", id: 10, object_index: 1, title: "First" },
    { _class: "lecture", id: 2, object_index: 2, title: "B", asset: { asset_type: "Video" } },
  ];
  const videos = curriculum.mapVideosToChapters(items);
  assert.equal(videos[0].chapterFolder, "Section 0 - Uncategorized");
  assert.equal(videos[1].chapterFolder, "Section 1 - First");
});

test("picks the right video stream quality with fallback", () => {
  const streams = [
    { label: "1080", file: "v1080", type: "video/mp4" },
    { label: "720", file: "v720", type: "video/mp4" },
    { label: "360", file: "v360", type: "video/mp4" },
    { label: "Auto", file: "hls", type: "application/x-mpegURL" },
  ];
  assert.equal(curriculum.pickVideoStream(streams, "auto").file, "v1080");
  assert.equal(curriculum.pickVideoStream(streams, "720").file, "v720");
  assert.equal(curriculum.pickVideoStream(streams, "1440").file, "v1080");
  assert.equal(curriculum.pickVideoStream([streams[1], streams[2]], "1080").file, "v720");
  assert.equal(curriculum.pickVideoStream([streams[1], streams[2]], "360").file, "v360");
});

test("picks caption URL by locale with English fallback", () => {
  const captions = [
    { locale_id: "en_GB", url: "gb.vtt" },
    { locale_id: "fr_FR", url: "fr.vtt" },
  ];
  assert.equal(curriculum.pickCaptionUrl(captions, "fr_FR"), "fr.vtt");
  assert.equal(curriculum.pickCaptionUrl(captions, "en_US"), "gb.vtt");
  assert.equal(curriculum.pickCaptionUrl(captions, "de_DE"), "");
});

test("extracts asset download URLs from supplementary resources", () => {
  assert.equal(
    curriculum.getAssetDownloadUrl({
      download_urls: { File: [{ label: "download", file: "https://cdn/file.pdf" }] },
    }),
    "https://cdn/file.pdf"
  );
  assert.equal(curriculum.getAssetDownloadUrl({ download_urls: null }), "");
});

test("builds chapter-wise video, resource and caption queue paths", () => {
  const videos = [
    {
      id: 101,
      object_index: 8,
      title: "AWS Cloud: Overview / Part 1?",
      chapterIndex: 3,
      chapterTitle: "Getting started: AWS",
      Resources: [
        {
          id: 501,
          title: "Slides PDF",
          filename: "slides:part1?.pdf",
          asset_type: "File",
        },
        {
          id: 502,
          title: "Website",
          filename: "external",
          asset_type: "ExternalLink",
        },
      ],
      Captions: [
        { id: 1, locale_id: "en_US", video_label: "English" },
        { id: 2, locale_id: "fr_FR", video_label: "French" },
      ],
    },
  ];
  const context = {
    courseId: 2196488,
    courseTitle: "Ultimate AWS Course 2027",
    instructorName: "Stephane Maarek",
  };

  const items = curriculum.buildQueueItems(videos, context, {
    downloadRoot: "Udemy Download",
    includeInstructor: true,
    includeCourse: true,
    zeroPadSections: false,
    includeResources: true,
    includeSubtitles: true,
    subtitleLanguage: "en_US",
  });

  assert.equal(items.length, 3);
  assert.equal(items[0].kind, "video");
  assert.equal(items[0].key, "2196488:101:video");
  assert.equal(
    items[0].browserPath,
    "Udemy Download/Stephane Maarek/Ultimate AWS Course 2027/Section 3 - Getting started - AWS/8 AWS Cloud Overview Part 1.mp4"
  );

  assert.equal(items[1].kind, "resource");
  assert.equal(items[1].assetId, 501);
  assert.equal(
    items[1].dirPath,
    "Stephane Maarek/Ultimate AWS Course 2027/Section 3 - Getting started - AWS/_resources/slidespart1.pdf"
  );

  assert.equal(items[2].kind, "caption");
  assert.equal(items[2].locale, "en_US");
  assert.equal(
    items[2].dirPath,
    "Stephane Maarek/Ultimate AWS Course 2027/Section 3 - Getting started - AWS/8 AWS Cloud Overview Part 1.en_US.vtt"
  );

  const flat = curriculum.buildQueueItems(
    [{ id: 1, object_index: 1, title: "Only video", chapterTitle: "", Resources: [], Captions: [] }],
    { courseId: 5, courseTitle: "Course", instructorName: "Teacher" },
    { includeInstructor: false, includeCourse: false, includeResources: false, includeSubtitles: false }
  );
  assert.equal(flat.length, 1);
  assert.equal(flat[0].dirPath, "1 Only video.mp4");
  assert.equal(flat[0].browserPath, "Udemy Download/1 Only video.mp4");
});

test("normalizes settings defaults and bounds concurrency", () => {
  const s = settingsModule.normalizeSettings({
    domain: "https://Example.Udemy.com/path",
    concurrency: 99,
    quality: "4k",
    downloadMode: "weird",
  });
  assert.equal(s.domain, "example.udemy.com");
  assert.equal(s.concurrency, 3);
  assert.equal(s.quality, "auto");
  assert.equal(s.downloadMode, "browser");
  assert.equal(settingsModule.normalizeSettings({}).domain, "");
});

test("detects DRM-protected assets and filters encrypted streams", () => {
  assert.equal(
    curriculum.detectDrm({ media_license_token: "abc", stream_urls: { Video: [] } }),
    true
  );
  assert.equal(
    curriculum.detectDrm({
      media_license_token: null,
      course_is_drmed: false,
      stream_urls: {
        Video: [
          { label: "1080", file: "https://mp4-c.udemycdn.com/encrypted-files/video.mp4", type: "video/mp4" },
        ],
      },
    }),
    true
  );
  assert.equal(
    curriculum.detectDrm({
      media_license_token: null,
      course_is_drmed: true,
      stream_urls: {
        Video: [
          { label: "1080", file: "https://mp4-c.udemycdn.com/mp4/video.mp4", type: "video/mp4" },
        ],
      },
    }),
    false
  );
  assert.equal(
    curriculum.detectDrm({
      media_license_token: null,
      course_is_drmed: false,
      stream_urls: {
        Video: [
          { label: "1080", file: "https://mp4-c.udemycdn.com/encrypted-files/a.mp4", type: "video/mp4" },
          { label: "720", file: "https://mp4-c.udemycdn.com/mp4/b.mp4", type: "video/mp4" },
        ],
      },
    }),
    false
  );
  assert.equal(
    curriculum.pickVideoStream(
      [{ label: "1080", file: "https://mp4-c.udemycdn.com/encrypted-files/a.mp4", type: "video/mp4" }],
      "auto"
    ),
    null
  );
});

test("extracts the logout path from the Udemy contexts response", () => {
  const sample = JSON.stringify({
    header: '<a href="/user/logout/?h=abc%40def%2Fghi">Log out</a>',
  });
  assert.equal(
    apiModule.extractLogoutPath(sample),
    "/user/logout/?h=abc%40def%2Fghi"
  );
  const escaped = '{"header":"<a href=\\"\\/user\\/logout\\/?h=xyz123\\">Log out<\\/a>"}';
  assert.equal(apiModule.extractLogoutPath(escaped), "/user/logout/?h=xyz123");
  assert.equal(apiModule.extractLogoutPath("{}"), "");
});
