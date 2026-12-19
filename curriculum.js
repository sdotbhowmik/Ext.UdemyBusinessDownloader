(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.UdemyCurriculum = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  function sanitizeFolderName(name) {
    return String(name == null ? "" : name)
      .replace(/:/g, " - ")
      .replace(/[\/\\]/g, " ")
      .replace(/[<>"|?*\x00-\x1f]/g, "")
      .replace(/\s+/g, " ")
      .replace(/^[\s.]+|[\s.]+$/g, "");
  }

  // Keeps compatibility with the original extension's filename behavior:
  // removes Windows-invalid characters and all periods.
  function sanitizeLegacyName(str) {
    return String(str == null ? "" : str)
      .replace(/[\\/:*?"<>|.]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function sanitizeResourceFileName(str) {
    var name = String(str == null ? "" : str)
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, "")
      .replace(/\s+/g, " ")
      .replace(/^[\s.]+|[\s.]+$/g, "");
    return name || "resource";
  }

  function getChapterFolderName(chapterIndex, chapterTitle, zeroPad) {
    var cleanTitle = sanitizeFolderName(chapterTitle);
    var hasIndex =
      chapterIndex !== null &&
      chapterIndex !== undefined &&
      chapterIndex !== "";
    var idx = chapterIndex;
    if (hasIndex && zeroPad && /^\d+$/.test(String(chapterIndex))) {
      idx = String(chapterIndex).padStart(2, "0");
    }
    var prefix = hasIndex ? "Section " + idx : "Section";
    return cleanTitle ? prefix + " - " + cleanTitle : prefix;
  }

  /**
   * Udemy returns curriculum items as a flat list: each chapter is followed
   * by its lectures/quizzes until the next chapter. Attach the current
   * chapter to every video lecture so downloads can be grouped by section.
   */
  function mapVideosToChapters(curriculumItems, options) {
    var items = Array.isArray(curriculumItems) ? curriculumItems : [];
    var zeroPad = Boolean(options && options.zeroPadSections);
    var hasChapters = items.some(function (item) {
      return item && item._class === "chapter";
    });
    var currentChapter = null;
    var chapterSeq = 0;
    var videos = [];

    items.forEach(function (item) {
      if (!item) return;

      if (item._class === "chapter") {
        chapterSeq += 1;
        var idx =
          item.object_index !== null &&
          item.object_index !== undefined &&
          item.object_index !== ""
            ? item.object_index
            : chapterSeq;
        currentChapter = {
          index: idx,
          title: item.title || "",
          id: item.id,
        };
        return;
      }

      if (item.asset && item.asset.asset_type === "Video") {
        var chapterIndex = null;
        var chapterTitle = "";
        var chapterFolder = "";

        if (hasChapters) {
          if (currentChapter) {
            chapterIndex = currentChapter.index;
            chapterTitle = currentChapter.title;
            chapterFolder = getChapterFolderName(chapterIndex, chapterTitle, zeroPad);
          } else {
            chapterFolder = "Section 0 - Uncategorized";
          }
        }

        videos.push(
          Object.assign({}, item, {
            chapterIndex: chapterIndex,
            chapterTitle: chapterTitle,
            chapterFolder: chapterFolder,
          })
        );
      }
    });

    return videos;
  }

  function getAssetDownloadUrl(asset) {
    if (!asset || !asset.download_urls || typeof asset.download_urls !== "object") {
      return "";
    }
    var keys = Object.keys(asset.download_urls);
    for (var i = 0; i < keys.length; i++) {
      var arr = asset.download_urls[keys[i]];
      if (Array.isArray(arr)) {
        for (var j = 0; j < arr.length; j++) {
          if (arr[j] && arr[j].file) return arr[j].file;
        }
      }
    }
    return "";
  }

  function isEncryptedStreamUrl(url) {
    return /\/encrypted-files\//i.test(String(url || ""));
  }

  function detectDrm(asset) {
    if (!asset) return false;
    if (asset.media_license_token) return true;
    var videoStreams = (asset.stream_urls && asset.stream_urls.Video) || [];
    var urls = videoStreams
      .filter(function (s) { return s && s.file; })
      .map(function (s) { return s.file; });
    if (urls.length && urls.every(isEncryptedStreamUrl)) return true;
    if (asset.course_is_drmed && !urls.some(function (u) { return !isEncryptedStreamUrl(u); })) {
      return true;
    }
    return false;
  }

  function pickVideoStream(streams, preferredQuality) {
    var list = Array.isArray(streams) ? streams : [];
    var mp4 = list.filter(function (s) {
      if (!s || !s.file) return false;
      if (isEncryptedStreamUrl(s.file)) return false;
      if (s.type && /mpegurl/i.test(String(s.type))) return false;
      return /^\d+$/.test(String(s.label || ""));
    });
    if (!mp4.length) {
      // Fallback for unusual courses that only expose a single stream.
      return list.find(function (s) {
        return s && s.file && !isEncryptedStreamUrl(s.file);
      }) || null;
    }
    mp4.sort(function (a, b) {
      return Number(b.label) - Number(a.label);
    });
    var preferred = String(preferredQuality || "auto");
    if (preferred === "auto") return mp4[0];
    var exact = mp4.find(function (s) { return String(s.label) === preferred; });
    if (exact) return exact;
    var lower = mp4.find(function (s) { return Number(s.label) <= Number(preferred); });
    return lower || mp4[mp4.length - 1];
  }

  function pickCaptionUrl(captions, locale) {
    var list = Array.isArray(captions) ? captions : [];
    if (!locale) return "";
    var exact = list.find(function (c) { return c && c.locale_id === locale && c.url; });
    if (exact) return exact.url;
    if (locale === "en_US") {
      var english = list.find(function (c) {
        return c && c.url && /^en_/i.test(String(c.locale_id || ""));
      });
      if (english) return english.url;
    }
    return "";
  }

  function uniquePath(path, used) {
    if (!used.has(path.toLowerCase())) {
      used.add(path.toLowerCase());
      return path;
    }
    var slash = path.lastIndexOf("/");
    var dir = slash >= 0 ? path.slice(0, slash + 1) : "";
    var file = slash >= 0 ? path.slice(slash + 1) : path;
    var dot = file.lastIndexOf(".");
    var base = dot > 0 ? file.slice(0, dot) : file;
    var ext = dot > 0 ? file.slice(dot) : "";
    var n = 2;
    var candidate;
    do {
      candidate = dir + base + " (" + n + ")" + ext;
      n += 1;
    } while (used.has(candidate.toLowerCase()));
    used.add(candidate.toLowerCase());
    return candidate;
  }

  /**
   * Build the persistent download queue entries for the selected videos.
   * Stream URLs are intentionally not stored; the service worker resolves a
   * fresh signed URL when each item starts downloading.
   */
  function buildQueueItems(videos, context, rawSettings) {
    var settings = Object.assign(
      {
        downloadRoot: "Udemy Download",
        includeInstructor: true,
        includeCourse: true,
        zeroPadSections: false,
        includeResources: true,
        includeSubtitles: false,
        subtitleLanguage: "en_US",
      },
      rawSettings || {}
    );
    var ctx = context || {};
    var courseId = ctx.courseId != null ? ctx.courseId : "course";
    var rootFolder = sanitizeFolderName(settings.downloadRoot) || "Udemy Download";
    var instructorFolder = sanitizeLegacyName(ctx.instructorName || "Unknown Instructor").trim() || "Unknown Instructor";
    var courseFolder = sanitizeLegacyName(ctx.courseTitle || "Course").trim() || "Course";

    var baseBase = [];
    if (settings.includeInstructor) baseBase.push(instructorFolder);
    if (settings.includeCourse) baseBase.push(courseFolder);

    var items = [];
    var usedDirPaths = new Set();
    var usedBrowserPaths = new Set();

    (Array.isArray(videos) ? videos : []).forEach(function (v) {
      if (!v) return;
      var chapterFolder =
        v.chapterTitle != null && v.chapterTitle !== ""
          ? getChapterFolderName(v.chapterIndex, v.chapterTitle, settings.zeroPadSections)
          : v.chapterFolder || "";
      var base = baseBase.slice();
      if (chapterFolder) base.push(chapterFolder);

      var displayTitle = v.object_index + ". " + v.title;
      var videoBase = sanitizeLegacyName(displayTitle).trim() || String(v.id);
      var videoFile = videoBase + ".mp4";
      var videoDirPath = uniquePath(base.concat(videoFile).join("/"), usedDirPaths);
      var videoBrowserPath = uniquePath([rootFolder].concat(base, [videoFile]).join("/"), usedBrowserPaths);
      var videoFileName = videoDirPath.split("/").pop();
      var browserFileName = videoBrowserPath.split("/").pop();

      items.push({
        key: courseId + ":" + v.id + ":video",
        kind: "video",
        courseId: courseId,
        lectureId: v.id,
        title: v.title,
        displayTitle: displayTitle,
        chapter: chapterFolder,
        fileName: videoFileName,
        browserFileName: browserFileName,
        dirPath: videoDirPath,
        browserPath: videoBrowserPath,
      });

      if (settings.includeResources && Array.isArray(v.Resources)) {
        var seenResource = new Set();
        v.Resources.forEach(function (r) {
          if (!r || !r.id || r.asset_type === "ExternalLink") return;
          var rawName = sanitizeResourceFileName(r.filename || r.title || "resource-" + r.id);
          var resName = rawName;
          if (seenResource.has(resName.toLowerCase())) {
            resName = v.object_index + "-" + rawName;
          }
          seenResource.add(resName.toLowerCase());
          var resBase = base.concat("_resources");
          var resDirPath = uniquePath(resBase.concat(resName).join("/"), usedDirPaths);
          var resBrowserPath = uniquePath([rootFolder].concat(resBase, [resName]).join("/"), usedBrowserPaths);
          items.push({
            key: courseId + ":" + v.id + ":resource:" + r.id,
            kind: "resource",
            courseId: courseId,
            lectureId: v.id,
            assetId: r.id,
            title: r.title || resName,
            displayTitle: displayTitle + " — " + (r.title || resName),
            chapter: chapterFolder,
            fileName: resDirPath.split("/").pop(),
            browserFileName: resBrowserPath.split("/").pop(),
            dirPath: resDirPath,
            browserPath: resBrowserPath,
          });
        });
      }

      if (
        settings.includeSubtitles &&
        settings.subtitleLanguage &&
        Array.isArray(v.Captions) &&
        v.Captions.length
      ) {
        var locale = settings.subtitleLanguage;
        var caption = v.Captions.find(function (c) {
          return c && c.locale_id === locale;
        });
        if (!caption && locale === "en_US") {
          caption = v.Captions.find(function (c) {
            return c && /^en_/i.test(String(c.locale_id || ""));
          });
        }
        if (caption && caption.locale_id) {
          var captionFile = videoBase + "." + caption.locale_id + ".vtt";
          var capDirPath = uniquePath(base.concat(captionFile).join("/"), usedDirPaths);
          var capBrowserPath = uniquePath([rootFolder].concat(base, [captionFile]).join("/"), usedBrowserPaths);
          items.push({
            key: courseId + ":" + v.id + ":caption:" + caption.locale_id,
            kind: "caption",
            courseId: courseId,
            lectureId: v.id,
            locale: caption.locale_id,
            title: "Subtitles: " + (caption.video_label || caption.locale_id),
            displayTitle: displayTitle + " — " + (caption.video_label || caption.locale_id),
            chapter: chapterFolder,
            fileName: capDirPath.split("/").pop(),
            browserFileName: capBrowserPath.split("/").pop(),
            dirPath: capDirPath,
            browserPath: capBrowserPath,
          });
        }
      }
    });

    return items;
  }

  return {
    sanitizeFolderName: sanitizeFolderName,
    sanitizeLegacyName: sanitizeLegacyName,
    sanitizeResourceFileName: sanitizeResourceFileName,
    getChapterFolderName: getChapterFolderName,
    mapVideosToChapters: mapVideosToChapters,
    getAssetDownloadUrl: getAssetDownloadUrl,
    isEncryptedStreamUrl: isEncryptedStreamUrl,
    detectDrm: detectDrm,
    pickVideoStream: pickVideoStream,
    pickCaptionUrl: pickCaptionUrl,
    buildQueueItems: buildQueueItems,
  };
});
