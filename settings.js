(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.UdemySettings = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  var STORAGE_KEY = "settings";

  var DEFAULTS = {
    domain: "samsungu.udemy.com",
    downloadMode: "browser", // "browser" (Downloads folder) or "directory" (File System Access API)
    downloadRoot: "Udemy Download",
    includeInstructor: true,
    includeCourse: true,
    zeroPadSections: false,
    quality: "auto", // auto | 1080 | 720 | 360
    concurrency: 2,
    includeResources: true,
    includeSubtitles: false,
    subtitleLanguage: "en_US",
    notifyOnComplete: true,
  };

  function normalizeSettings(raw) {
    var s = Object.assign({}, DEFAULTS, raw || {});
    s.domain = String(s.domain || DEFAULTS.domain)
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/.*$/, "")
      .toLowerCase();
    if (!s.domain) s.domain = DEFAULTS.domain;
    s.downloadMode = s.downloadMode === "directory" ? "directory" : "browser";
    s.downloadRoot = String(s.downloadRoot || DEFAULTS.downloadRoot).trim() || DEFAULTS.downloadRoot;
    s.includeInstructor = Boolean(s.includeInstructor);
    s.includeCourse = Boolean(s.includeCourse);
    s.zeroPadSections = Boolean(s.zeroPadSections);
    s.quality = ["auto", "1080", "720", "360"].indexOf(String(s.quality)) >= 0 ? String(s.quality) : "auto";
    s.concurrency = Math.max(1, Math.min(3, parseInt(s.concurrency, 10) || DEFAULTS.concurrency));
    s.includeResources = Boolean(s.includeResources);
    s.includeSubtitles = Boolean(s.includeSubtitles);
    s.subtitleLanguage = String(s.subtitleLanguage || "en_US");
    s.notifyOnComplete = Boolean(s.notifyOnComplete);
    return s;
  }

  async function get() {
    if (typeof chrome === "undefined" || !chrome.storage || !chrome.storage.local) {
      return normalizeSettings({});
    }
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    return normalizeSettings(stored[STORAGE_KEY]);
  }

  async function save(patch) {
    const current = await get();
    const next = normalizeSettings(Object.assign({}, current, patch || {}));
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
    return next;
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    DEFAULTS: DEFAULTS,
    normalizeSettings: normalizeSettings,
    get: get,
    save: save,
  };
});
