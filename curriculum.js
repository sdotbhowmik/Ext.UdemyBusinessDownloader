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

  function getChapterFolderName(chapterIndex, chapterTitle) {
    var cleanTitle = sanitizeFolderName(chapterTitle);
    var hasIndex =
      chapterIndex !== null &&
      chapterIndex !== undefined &&
      chapterIndex !== "";
    var prefix = hasIndex ? "Section " + chapterIndex : "Section";
    return cleanTitle ? prefix + " - " + cleanTitle : prefix;
  }

  /**
   * Udemy returns curriculum items as a flat list: each chapter is followed
   * by its lectures/quizzes until the next chapter. Attach the current
   * chapter to every video lecture so downloads can be grouped by section.
   */
  function mapVideosToChapters(curriculumItems) {
    var items = Array.isArray(curriculumItems) ? curriculumItems : [];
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
            chapterFolder = getChapterFolderName(chapterIndex, chapterTitle);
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

  return {
    sanitizeFolderName: sanitizeFolderName,
    getChapterFolderName: getChapterFolderName,
    mapVideosToChapters: mapVideosToChapters,
  };
});
