const test = require("node:test");
const assert = require("node:assert/strict");
const curriculum = require("../curriculum.js");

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
