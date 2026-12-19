(function () {
  "use strict";

  const QUEUE_KEY = "queue";
  const HISTORY_KEY = "history";
  const COURSES_CACHE_KEY = "coursesCache";
  const COURSES_CACHE_TTL = 10 * 60 * 1000;
  const ANALYSIS_CONCURRENCY = 4;

  const state = {
    settings: UdemySettings.normalizeSettings({}),
    courses: [],
    currentCourse: null,
    videos: [],
    sectionGroups: [],
    analyzing: false,
    selected: new Set(),
    history: {},
    queue: defaultQueue(),
    queueRenderSignature: "",
    queueRowEls: new Map(),
    currentTab: "courses",
    user: null,
  };

  let toastTimer = null;

  const $ = (id) => document.getElementById(id);

  function defaultQueue() {
    return { items: [], active: false, paused: false };
  }

  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.classList.remove("hidden");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), 3200);
  }

  function showStatus(el, text, isError) {
    el.textContent = text;
    el.classList.remove("hidden");
    el.classList.toggle("error", Boolean(isError));
  }

  function hideStatus(el) {
    el.classList.add("hidden");
    el.classList.remove("error");
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, (response) => {
        const err = chrome.runtime.lastError;
        if (err) {
          reject(new Error(err.message));
          return;
        }
        resolve(response || {});
      });
    });
  }

  function storageGet(keys) {
    return new Promise((resolve) => chrome.storage.local.get(keys, resolve));
  }

  function escapeHtmlNotNeeded(el, text) {
    el.textContent = text == null ? "" : String(text);
  }

  function setTab(tab) {
    state.currentTab = tab;
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    document.querySelectorAll(".tab").forEach((section) => {
      section.classList.toggle("active", section.id === "tab-" + tab);
    });
    if (tab === "queue") renderQueue(true);
    if (tab === "settings") refreshDirectoryDisplay();
  }

  async function refreshDirectoryDisplay() {
    const el = $("directory-name");
    try {
      const handle = await FsStore.getDirHandle();
      el.textContent = handle ? "Selected folder: " + handle.name : "No folder selected";
      el.classList.toggle("muted", true);
    } catch (e) {
      el.textContent = "No folder selected";
    }
  }

  function renderSettingsUI() {
    const s = state.settings;
    $("setting-domain").value = s.domain;
    $("setting-root").value = s.downloadRoot;
    $("setting-include-instructor").checked = s.includeInstructor;
    $("setting-include-course").checked = s.includeCourse;
    $("setting-zero-pad").checked = s.zeroPadSections;
    $("setting-quality").value = s.quality;
    $("setting-concurrency").value = String(s.concurrency);
    $("setting-include-resources").checked = s.includeResources;
    $("setting-include-subtitles").checked = s.includeSubtitles;
    $("setting-subtitle-language").value = s.subtitleLanguage;
    if (!Array.from($("setting-subtitle-language").options).some((o) => o.value === s.subtitleLanguage)) {
      const opt = document.createElement("option");
      opt.value = s.subtitleLanguage;
      opt.textContent = s.subtitleLanguage;
      $("setting-subtitle-language").appendChild(opt);
      $("setting-subtitle-language").value = s.subtitleLanguage;
    }
    $("setting-notify").checked = s.notifyOnComplete;
    document.querySelectorAll('input[name="download-mode"]').forEach((radio) => {
      radio.checked = radio.value === s.downloadMode;
    });
    const isDirectory = s.downloadMode === "directory";
    $("browser-folder-settings").classList.toggle("hidden", isDirectory);
    $("directory-folder-settings").classList.toggle("hidden", !isDirectory);
    refreshDirectoryDisplay();
  }

  function readSettingsForm() {
    const modeInput = document.querySelector('input[name="download-mode"]:checked');
    return UdemySettings.normalizeSettings({
      domain: $("setting-domain").value,
      downloadMode: modeInput ? modeInput.value : "browser",
      downloadRoot: $("setting-root").value,
      includeInstructor: $("setting-include-instructor").checked,
      includeCourse: $("setting-include-course").checked,
      zeroPadSections: $("setting-zero-pad").checked,
      quality: $("setting-quality").value,
      concurrency: parseInt($("setting-concurrency").value, 10) || 2,
      includeResources: $("setting-include-resources").checked,
      includeSubtitles: $("setting-include-subtitles").checked,
      subtitleLanguage: $("setting-subtitle-language").value,
      notifyOnComplete: $("setting-notify").checked,
    });
  }

  async function saveSettingsFromForm() {
    const previousDomain = state.settings.domain;
    const previousZeroPad = state.settings.zeroPadSections;
    const next = await UdemySettings.save(readSettingsForm());
    state.settings = next;
    renderSettingsUI();
    if (state.currentCourse && state.videos.length && previousZeroPad !== next.zeroPadSections) {
      renderSections();
    }
    if (previousDomain !== next.domain) {
      state.courses = [];
      await chrome.storage.local.remove(COURSES_CACHE_KEY);
      checkLoginAndLoad(true);
    }
    toast("Settings saved");
  }

  async function pickDirectory() {
    if (typeof window.showDirectoryPicker !== "function") {
      toast("Directory picker is not supported in this browser.");
      return;
    }
    try {
      const handle = await window.showDirectoryPicker({
        id: "udemy-downloader",
        mode: "readwrite",
      });
      await FsStore.setDirHandle(handle);
      state.settings = await UdemySettings.save({ downloadMode: "directory" });
      renderSettingsUI();
      toast("Folder selected: " + handle.name);
    } catch (err) {
      if (err && err.name === "AbortError") return;
      toast("Could not select folder: " + (err && err.message ? err.message : String(err)));
    }
  }

  async function clearDirectory() {
    await FsStore.clearDirHandle();
    state.settings = await UdemySettings.save({ downloadMode: "browser" });
    renderSettingsUI();
    toast("Selected folder cleared");
  }

  // ---------------------------------------------------------------------------
  // Login + courses
  // ---------------------------------------------------------------------------

  function renderUserCard() {
    const card = $("user-card");
    const user = state.user;
    if (!user) {
      card.classList.add("hidden");
      return;
    }
    card.classList.remove("hidden");
    $("user-name").textContent = user.name || "Udemy User";
    $("user-email").textContent = user.email || "";

    const avatar = $("user-avatar");
    avatar.innerHTML = "";
    const fallback =
      user.initials ||
      String(user.name || "U")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0].toUpperCase())
        .join("") ||
      "U";
    avatar.textContent = fallback;
    if (user.image) {
      const img = document.createElement("img");
      img.src = user.image;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      img.onerror = () => {
        avatar.textContent = fallback;
      };
      avatar.appendChild(img);
    }
  }

  async function loadCurrentUser() {
    try {
      const user = await UdemyApi.getCurrentUser(state.settings.domain);
      state.user = user;
    } catch (err) {
      state.user = null;
    }
    renderUserCard();
  }

  function clearDomainCookies(domain) {
    return new Promise((resolve) => {
      chrome.cookies.getAll({ url: "https://" + domain + "/" }, async (cookies) => {
        for (const cookie of cookies || []) {
          const scheme = cookie.secure ? "https" : "http";
          const host = String(cookie.domain || domain).replace(/^\./, "");
          const url = scheme + "://" + host + (cookie.path || "/");
          await new Promise((done) => {
            chrome.cookies.remove({ url: url, name: cookie.name }, () => done());
          });
        }
        resolve();
      });
    });
  }

  async function logout() {
    const domain = state.settings.domain;
    const activeWarning =
      state.queue && state.queue.active
        ? " Downloads are still running — logging out may cause queued downloads to fail."
        : "";
    if (!confirm("Log out of " + domain + "?" + activeWarning)) return;

    try {
      const logoutPath = await UdemyApi.getLogoutPath(domain);
      if (logoutPath) {
        chrome.tabs.create({ url: "https://" + domain + logoutPath });
      } else {
        await clearDomainCookies(domain);
        toast("Logged out locally. If Udemy still shows you signed in, use Udemy's Log out menu.");
      }
      state.user = null;
      renderUserCard();
      state.courses = [];
      state.currentCourse = null;
      state.videos = [];
      state.sectionGroups = [];
      state.selected.clear();
      await chrome.storage.local.remove(COURSES_CACHE_KEY);
      showLoginView("You have been logged out. Log in again to continue.");
    } catch (err) {
      toast("Could not log out: " + (err && err.message ? err.message : String(err)));
    }
  }

  function showLoginView(message) {
    $("login-view").classList.remove("hidden");
    $("courses-view").classList.add("hidden");
    $("videos-view").classList.add("hidden");
    if (message) {
      $("login-message").textContent = message;
    } else if (!state.settings.domain) {
      $("login-message").textContent =
        "Enter your organization's Udemy Business domain in Settings to get started.";
    } else {
      $("login-message").textContent =
        "Log in on " + state.settings.domain + " in this browser, then try again.";
    }
  }

  function showCoursesView() {
    $("login-view").classList.add("hidden");
    $("courses-view").classList.remove("hidden");
    $("videos-view").classList.add("hidden");
  }

  function showVideosView() {
    $("login-view").classList.add("hidden");
    $("courses-view").classList.add("hidden");
    $("videos-view").classList.remove("hidden");
  }

  async function checkLoginAndLoad(forceRetry) {
    if (!state.settings.domain) {
      state.user = null;
      renderUserCard();
      showLoginView("Enter your organization's Udemy Business domain in Settings to get started.");
      return;
    }
    const loggedIn = await UdemyApi.isLoggedIn(state.settings.domain, Boolean(forceRetry));
    if (!loggedIn) {
      state.user = null;
      renderUserCard();
      showLoginView();
      return;
    }
    showCoursesView();
    loadCurrentUser();
    await loadCourses(Boolean(forceRetry));
  }

  async function loadCourses(forceRefresh) {
    const statusEl = $("courses-status");
    if (!forceRefresh) {
      const data = await storageGet(COURSES_CACHE_KEY);
      const cache = data[COURSES_CACHE_KEY];
      if (
        cache &&
        cache.domain === state.settings.domain &&
        Array.isArray(cache.data) &&
        Date.now() - cache.fetchedAt < COURSES_CACHE_TTL
      ) {
        state.courses = cache.data;
        $("courses-subtitle").textContent =
          state.courses.length + " courses · " + state.settings.domain;
        renderCourses();
        return;
      }
    }

    showStatus(statusEl, "Loading courses...");
    try {
      const courses = await UdemyApi.getCourses(state.settings.domain);
      state.courses = courses;
      await chrome.storage.local.set({
        [COURSES_CACHE_KEY]: {
          domain: state.settings.domain,
          fetchedAt: Date.now(),
          data: courses,
        },
      });
      hideStatus(statusEl);
      $("courses-subtitle").textContent =
        courses.length + " courses · " + state.settings.domain;
      renderCourses();
    } catch (err) {
      if (err && (err.status === 401 || err.status === 403)) {
        showLoginView("Your session expired. Please log in again on " + state.settings.domain + ".");
        return;
      }
      showStatus(statusEl, "Could not load courses: " + (err && err.message ? err.message : String(err)), true);
    }
  }

  function renderCourses() {
    const list = $("courses-list");
    list.innerHTML = "";
    if (!state.courses.length) {
      const empty = document.createElement("div");
      empty.className = "card muted";
      empty.textContent = "No courses found. Click Refresh to load your Udemy Business courses.";
      list.appendChild(empty);
      return;
    }
    state.courses.forEach((course) => {
      const card = document.createElement("div");
      card.className = "course-card";

      if (course.image_125_H) {
        const img = document.createElement("img");
        img.src = course.image_125_H;
        img.alt = "";
        img.loading = "lazy";
        card.appendChild(img);
      } else {
        const placeholder = document.createElement("div");
        placeholder.className = "course-placeholder";
        card.appendChild(placeholder);
      }

      const body = document.createElement("div");
      body.className = "course-card-body";

      const title = document.createElement("h3");
      escapeHtmlNotNeeded(title, course.title);
      body.appendChild(title);

      const instructor = document.createElement("p");
      escapeHtmlNotNeeded(
        instructor,
        course.visible_instructors && course.visible_instructors[0]
          ? course.visible_instructors[0].display_name
          : "Unknown instructor"
      );
      body.appendChild(instructor);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn primary view-course-btn";
      btn.dataset.courseId = String(course.id);
      btn.textContent = "Get Video List";
      body.appendChild(btn);

      card.appendChild(body);
      list.appendChild(card);
    });
  }

  function selectCourse(course) {
    if (state.analyzing) {
      toast("Please wait for the current analysis to finish.");
      return;
    }
    state.currentCourse = course;
    state.videos = [];
    state.sectionGroups = [];
    state.selected.clear();
    $("videos-title").textContent = course.title;
    const instructor =
      course.visible_instructors && course.visible_instructors[0]
        ? course.visible_instructors[0].display_name
        : "Unknown instructor";
    $("videos-subtitle").textContent = instructor;
    $("sections-list").innerHTML = "";
    hideStatus($("videos-status"));
    $("video-search").value = "";
    showVideosView();
    analyzeCurrentCourse();
  }

  // ---------------------------------------------------------------------------
  // Course video analysis
  // ---------------------------------------------------------------------------

  async function analyzeCurrentCourse() {
    if (!state.currentCourse || state.analyzing) return;
    const course = state.currentCourse;
    state.analyzing = true;
    state.videos = [];
    state.sectionGroups = [];
    state.selected.clear();
    $("sections-list").innerHTML = "";
    $("reanalyze-videos-btn").disabled = true;
    $("download-selected-btn").disabled = true;
    $("select-all-videos").checked = false;

    const statusEl = $("videos-status");
    showStatus(statusEl, "Loading curriculum...");

    try {
      const curriculum = await UdemyApi.getCurriculum(state.settings.domain, course.id);
      const videos = UdemyCurriculum.mapVideosToChapters(curriculum.results || [], {
        zeroPadSections: state.settings.zeroPadSections,
      });
      const total = videos.length;
      if (!total) {
        showStatus(statusEl, "No video lectures found in this course.", true);
        state.analyzing = false;
        $("reanalyze-videos-btn").disabled = false;
        return;
      }

      let next = 0;
      let done = 0;
      let failed = 0;

      showStatus(statusEl, "Loading video details 0 / " + total + "...");

      async function worker() {
        while (true) {
          const idx = next;
          next += 1;
          if (idx >= total) return;
          const v = videos[idx];
          try {
            const details = await UdemyApi.getLectureDetails(state.settings.domain, course.id, v.id);
            const asset = details.asset || {};
            const drm = UdemyCurriculum.detectDrm(asset);
            const streams = asset.stream_urls && asset.stream_urls.Video;
            const stream = drm ? null : UdemyCurriculum.pickVideoStream(streams, state.settings.quality);
            v.VideoTitle = v.object_index + ". " + v.title;
            v.VideoThumbnail =
              asset.thumbnail_sprite
                ? asset.thumbnail_sprite.img_url
                : "";
            v.VideoQuality = stream ? stream.label : "";
            v.StreamUrl = stream && stream.file ? stream.file : "";
            v.Drm = drm;
            v.Resources = (details.supplementary_assets || [])
              .filter(
                (r) =>
                  r &&
                  r.id &&
                  r.asset_type !== "ExternalLink" &&
                  UdemyCurriculum.getAssetDownloadUrl(r)
              )
              .map((r) => ({
                id: r.id,
                title: r.title || "",
                filename: r.filename || "",
                asset_type: r.asset_type || "",
              }));
            v.Captions = ((details.asset && details.asset.captions) || []).map((c) => ({
              id: c.id,
              locale_id: c.locale_id,
              video_label: c.video_label || c.locale_id,
              title: c.title || "",
            }));
            v.Error = Boolean(drm || !stream || !stream.file);
            v.ErrorMessage = drm
              ? "DRM-protected video cannot be downloaded"
              : v.Error
                ? "No downloadable stream found"
                : "";
            if (v.Error) failed += 1;
          } catch (err) {
            v.Error = true;
            v.ErrorMessage = err && err.message ? err.message : String(err);
            failed += 1;
          }
          done += 1;
          showStatus(
            statusEl,
            "Loading video details " + done + " / " + total +
              (failed ? " · " + failed + " issue(s)" : "") + "..."
          );
        }
      }

      await Promise.all([
        worker(),
        worker(),
        worker(),
        worker(),
      ].slice(0, Math.min(ANALYSIS_CONCURRENCY, total)));

      state.videos = videos;
      state.analyzing = false;
      $("reanalyze-videos-btn").disabled = false;
      const drmCount = videos.filter((v) => v.Drm).length;
      const failedCount = videos.filter((v) => v.Error && !v.Drm).length;
      const statusMessages = [];
      if (failedCount) {
        statusMessages.push(
          failedCount + " video(s) could not be loaded completely. You can still download the rest, or click Re-Analyze Videos."
        );
      }
      if (drmCount) {
        statusMessages.push(drmCount + " DRM-protected video(s) cannot be downloaded.");
      }
      if (statusMessages.length) {
        showStatus(statusEl, statusMessages.join(" "), failedCount > 0);
      } else {
        hideStatus(statusEl);
      }
      renderSections();
      updateSelectionUI();
    } catch (err) {
      state.analyzing = false;
      $("reanalyze-videos-btn").disabled = false;
      if (err && (err.status === 401 || err.status === 403)) {
        showLoginView("Your session expired. Please log in again.");
        toast("Login session expired");
        return;
      }
      showStatus(statusEl, "Analysis failed: " + (err && err.message ? err.message : String(err)), true);
      toast("Analysis failed");
    }
  }

  function videoHistoryKey(video) {
    return state.currentCourse ? String(state.currentCourse.id) + ":" + video.id + ":video" : "";
  }

  function isVideoDownloaded(video) {
    if (!state.currentCourse) return false;
    const courseHistory = state.history[String(state.currentCourse.id)] || {};
    return Boolean(courseHistory[videoHistoryKey(video)]);
  }

  function getChapterFolderForVideo(video) {
    if (video.chapterTitle != null && video.chapterTitle !== "") {
      return UdemyCurriculum.getChapterFolderName(
        video.chapterIndex,
        video.chapterTitle,
        state.settings.zeroPadSections
      );
    }
    return video.chapterFolder || "Course Content";
  }

  function renderSections() {
    const container = $("sections-list");
    container.innerHTML = "";
    state.sectionGroups = [];

    if (!state.currentCourse || !state.videos.length) return;

    const groups = [];
    const groupIndex = new Map();
    state.videos.forEach((video) => {
      const folder = getChapterFolderForVideo(video);
      if (!groupIndex.has(folder)) {
        groupIndex.set(folder, groups.length);
        groups.push({ title: folder, videos: [] });
      }
      groups[groupIndex.get(folder)].videos.push(video);
    });
    state.sectionGroups = groups;

    const instructor =
      state.currentCourse.visible_instructors && state.currentCourse.visible_instructors[0]
        ? state.currentCourse.visible_instructors[0].display_name
        : "Unknown instructor";
    $("videos-subtitle").textContent =
      instructor + " · " + state.videos.length + " videos · " + groups.length + " sections";

    groups.forEach((group, groupIdx) => {
      const groupEl = document.createElement("div");
      groupEl.className = "section-group";
      groupEl.dataset.groupIndex = String(groupIdx);
      groupEl.dataset.searchTitle = group.title.toLowerCase();

      const header = document.createElement("div");
      header.className = "section-header";

      const sectionCheck = document.createElement("input");
      sectionCheck.type = "checkbox";
      sectionCheck.className = "section-check";
      header.appendChild(sectionCheck);

      const h3 = document.createElement("h3");
      escapeHtmlNotNeeded(h3, group.title);
      header.appendChild(h3);

      const count = document.createElement("span");
      count.className = "section-count";
      count.textContent = group.videos.length + (group.videos.length === 1 ? " video" : " videos");
      header.appendChild(count);

      const sectionBtn = document.createElement("button");
      sectionBtn.type = "button";
      sectionBtn.className = "btn secondary small section-download-btn";
      sectionBtn.dataset.groupIndex = String(groupIdx);
      sectionBtn.textContent = "Download Section";
      header.appendChild(sectionBtn);

      groupEl.appendChild(header);

      group.videos.forEach((video) => {
        const row = document.createElement("div");
        row.className = "video-row";
        row.dataset.videoId = String(video.id);
        row.dataset.search = (
          video.object_index + ". " + video.title + " " + group.title
        ).toLowerCase();

        const check = document.createElement("input");
        check.type = "checkbox";
        check.className = "video-check";
        check.dataset.videoId = String(video.id);
        check.disabled = Boolean(video.Error);
        check.checked = state.selected.has(String(video.id));
        if (video.Error && video.ErrorMessage) check.title = video.ErrorMessage;
        row.appendChild(check);

        const title = document.createElement("span");
        title.className = "video-title";
        const downloaded = isVideoDownloaded(video);
        title.classList.toggle("done", downloaded);
        escapeHtmlNotNeeded(title, video.object_index + ". " + video.title);
        row.appendChild(title);

        const meta = document.createElement("div");
        meta.className = "video-meta";

        if (video.Drm) {
          const drmTag = document.createElement("span");
          drmTag.className = "tag warning";
          drmTag.textContent = "DRM";
          drmTag.title = video.ErrorMessage || "DRM-protected video cannot be downloaded";
          meta.appendChild(drmTag);
        } else if (video.Error) {
          const errTag = document.createElement("span");
          errTag.className = "tag error";
          errTag.textContent = "ERROR";
          errTag.title = video.ErrorMessage || "Could not load video details";
          meta.appendChild(errTag);
        }
        if (downloaded) {
          const doneTag = document.createElement("span");
          doneTag.className = "tag success";
          doneTag.textContent = "Downloaded";
          meta.appendChild(doneTag);
        }
        if (video.VideoQuality) {
          const qTag = document.createElement("span");
          qTag.className = "tag";
          qTag.textContent = video.VideoQuality + "p";
          meta.appendChild(qTag);
        }
        if (video.Resources && video.Resources.length) {
          const rTag = document.createElement("span");
          rTag.className = "tag";
          rTag.textContent = video.Resources.length + " resource" + (video.Resources.length === 1 ? "" : "s");
          meta.appendChild(rTag);
        }

        const dlBtn = document.createElement("button");
        dlBtn.type = "button";
        dlBtn.className = "btn secondary small row-download-btn";
        dlBtn.dataset.videoId = String(video.id);
        dlBtn.disabled = Boolean(video.Error);
        if (video.Error && video.ErrorMessage) dlBtn.title = video.ErrorMessage;
        dlBtn.textContent = downloaded ? "Re-Download" : "Download";
        meta.appendChild(dlBtn);

        row.appendChild(meta);
        groupEl.appendChild(row);
      });

      container.appendChild(groupEl);
    });

    applySearchFilter();
    updateSelectionUI();
  }

  function applySearchFilter() {
    const q = $("video-search").value.trim().toLowerCase();
    document.querySelectorAll(".section-group").forEach((group) => {
      const groupMatch = !q || group.dataset.searchTitle.includes(q);
      let visibleRows = 0;
      group.querySelectorAll(".video-row").forEach((row) => {
        const match = groupMatch || row.dataset.search.includes(q);
        row.classList.toggle("hidden", !match);
        if (match) visibleRows += 1;
      });
      group.classList.toggle("hidden", visibleRows === 0);
    });
  }

  function getSelectedVideos() {
    return state.videos.filter((v) => state.selected.has(String(v.id)));
  }

  function updateSelectionUI() {
    const checks = Array.from(document.querySelectorAll(".video-check"));
    const selectedIds = new Set();
    checks.forEach((cb) => {
      if (cb.checked) selectedIds.add(String(cb.dataset.videoId));
    });
    state.selected = selectedIds;

    document.querySelectorAll(".section-group").forEach((group) => {
      const rowChecks = Array.from(group.querySelectorAll(".video-check")).filter(
        (cb) => !cb.disabled
      );
      const secCheck = group.querySelector(".section-check");
      if (!secCheck) return;
      const checkedCount = rowChecks.filter((cb) => cb.checked).length;
      secCheck.disabled = rowChecks.length === 0;
      secCheck.checked = rowChecks.length > 0 && checkedCount === rowChecks.length;
      secCheck.indeterminate = checkedCount > 0 && checkedCount < rowChecks.length;
      const sectionBtn = group.querySelector(".section-download-btn");
      if (sectionBtn) sectionBtn.disabled = rowChecks.length === 0;
    });

    const enabledChecks = checks.filter((cb) => !cb.disabled);
    const checkedEnabled = enabledChecks.filter((cb) => cb.checked).length;
    const selectAll = $("select-all-videos");
    selectAll.disabled = enabledChecks.length === 0;
    selectAll.checked = enabledChecks.length > 0 && checkedEnabled === enabledChecks.length;
    selectAll.indeterminate = checkedEnabled > 0 && checkedEnabled < enabledChecks.length;

    $("selected-count").textContent = state.selected.size + " selected";
    $("download-selected-btn").disabled = state.selected.size === 0;
  }

  async function enqueueVideos(videos) {
    if (!state.currentCourse) return;
    const items = UdemyCurriculum.buildQueueItems(
      videos,
      {
        courseId: state.currentCourse.id,
        courseTitle: state.currentCourse.title,
        instructorName:
          state.currentCourse.visible_instructors && state.currentCourse.visible_instructors[0]
            ? state.currentCourse.visible_instructors[0].display_name
            : "Unknown Instructor",
      },
      state.settings
    );
    if (!items.length) {
      toast("Nothing to download.");
      return;
    }
    try {
      const result = await sendRuntimeMessage({
        type: "QUEUE_ENQUEUE",
        items: items,
        start: true,
      });
      if (result.error) {
        toast("Queue error: " + result.error);
        return;
      }
      toast(
        "Added " + result.queued + " item(s) to the download queue" +
          (result.skipped ? " · " + result.skipped + " already queued" : "")
      );
    } catch (err) {
      toast("Could not add to queue: " + (err && err.message ? err.message : String(err)));
    }
  }

  // ---------------------------------------------------------------------------
  // Queue UI
  // ---------------------------------------------------------------------------

  function summarizeQueue(queue) {
    const items = queue.items || [];
    const summary = { total: items.length, done: 0, error: 0, skipped: 0, cancelled: 0, queued: 0, downloading: 0 };
    items.forEach((item) => {
      if (summary[item.status] !== undefined) summary[item.status] += 1;
    });
    return summary;
  }

  function updateQueueBadge() {
    const summary = summarizeQueue(state.queue);
    const badge = $("queue-badge");
    const pending = summary.queued + summary.downloading;
    const show = pending > 0 ? pending : summary.error;
    if (!show) {
      badge.classList.add("hidden");
      return;
    }
    badge.classList.remove("hidden");
    badge.textContent = summary.error && pending === 0 ? summary.error + "!" : String(show);
  }

  function statusClass(status) {
    if (status === "done") return "success";
    if (status === "error") return "error";
    if (status === "downloading" || status === "queued") return "warning";
    return "";
  }

  function updateQueueProgressUI(queue) {
    const items = queue.items || [];
    const summary = summarizeQueue(queue);
    let percent = 0;
    if (items.length) {
      let totalProgress = 0;
      items.forEach((item) => {
        if (item.status === "done" || item.status === "skipped") totalProgress += 100;
        else if (item.status === "downloading") totalProgress += Number(item.progress) || 0;
        else totalProgress += 0;
      });
      percent = Math.round(totalProgress / items.length);
    }
    $("queue-progress-bar").style.width = Math.max(0, Math.min(100, percent)) + "%";

    let label = "Idle";
    if (queue.active && queue.paused) label = "Paused";
    else if (queue.active) label = "Downloading";
    else if (summary.queued > 0) label = "Ready";
    else if (summary.total > 0) label = summary.error > 0 ? "Finished with errors" : "Finished";
    $("queue-state-label").textContent = label;

    if (!summary.total) {
      $("queue-counts").textContent = "No downloads yet.";
    } else {
      const parts = [summary.done + "/" + summary.total + " done"];
      if (summary.downloading) parts.push(summary.downloading + " downloading");
      if (summary.queued) parts.push(summary.queued + " queued");
      if (summary.error) parts.push(summary.error + " failed");
      if (summary.skipped) parts.push(summary.skipped + " skipped");
      $("queue-counts").textContent = parts.join(" · ") + " · " + percent + "%";
    }

    $("queue-pause-btn").disabled = !queue.active || queue.paused;
    $("queue-resume-btn").disabled = !queue.active || !queue.paused;
    $("queue-cancel-btn").disabled = !queue.active;
    $("queue-retry-btn").disabled = summary.error === 0;
    $("queue-clear-btn").disabled = summary.done + summary.skipped + summary.cancelled === 0;

    items.forEach((item) => {
      const row = state.queueRowEls.get(item.key);
      if (!row) return;
      if (row.fill) {
        const width = item.status === "done" || item.status === "skipped" ? 100 : Number(item.progress) || 0;
        row.fill.style.width = Math.max(0, Math.min(100, width)) + "%";
        row.fill.classList.toggle("success", item.status === "done" || item.status === "skipped");
      }
      if (row.sub) {
        row.sub.textContent = queueItemSubtitle(item);
      }
    });
  }

  function queueItemSubtitle(item) {
    const path = item.dirPath || item.browserPath || "";
    const attempt = item.attempts > 1 ? " · attempt " + item.attempts : "";
    if (item.status === "downloading") {
      return path + " · " + (Number(item.progress) || 0) + "%" + attempt;
    }
    return path + attempt;
  }

  function renderQueue(force) {
    const q = state.queue || defaultQueue();
    const items = q.items || [];
    const signature = items
      .map((i) => [i.key, i.status, i.error || "", i.attempts || 0].join("~"))
      .join("|");

    if (force || signature !== state.queueRenderSignature) {
      state.queueRenderSignature = signature;
      const list = $("queue-list");
      list.innerHTML = "";
      state.queueRowEls.clear();

      if (!items.length) {
        const empty = document.createElement("div");
        empty.className = "card muted";
        empty.textContent = "Your download queue is empty. Pick videos from a course to get started.";
        list.appendChild(empty);
      } else {
        items.forEach((item) => {
          const row = document.createElement("div");
          row.className = "queue-item";

          const top = document.createElement("div");
          top.className = "queue-item-top";

          const title = document.createElement("div");
          title.className = "queue-item-title";
          escapeHtmlNotNeeded(title, item.displayTitle || item.title || item.key);
          top.appendChild(title);

          const tag = document.createElement("span");
          tag.className = "tag " + statusClass(item.status);
          tag.textContent = item.status.toUpperCase();
          top.appendChild(tag);
          row.appendChild(top);

          const sub = document.createElement("div");
          sub.className = "queue-item-sub";
          escapeHtmlNotNeeded(sub, queueItemSubtitle(item));
          row.appendChild(sub);

          const track = document.createElement("div");
          track.className = "progress-track";
          const fill = document.createElement("div");
          fill.className = "progress-fill" + (item.status === "done" || item.status === "skipped" ? " success" : "");
          const width = item.status === "done" || item.status === "skipped" ? 100 : Number(item.progress) || 0;
          fill.style.width = Math.max(0, Math.min(100, width)) + "%";
          track.appendChild(fill);
          row.appendChild(track);

          if (item.error) {
            const err = document.createElement("div");
            err.className = "queue-error";
            escapeHtmlNotNeeded(err, item.error);
            row.appendChild(err);
          }

          list.appendChild(row);
          state.queueRowEls.set(item.key, { row: row, fill: fill, sub: sub });
        });
      }
    }

    updateQueueProgressUI(q);
    updateQueueBadge();
  }

  async function queueAction(type, extra) {
    try {
      const result = await sendRuntimeMessage(Object.assign({ type: type }, extra || {}));
      if (result.error) toast(result.error);
      return result;
    } catch (err) {
      toast("Queue error: " + (err && err.message ? err.message : String(err)));
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Storage changes
  // ---------------------------------------------------------------------------

  function onStorageChanged(changes, area) {
    if (area !== "local") return;
    if (changes[QUEUE_KEY]) {
      state.queue = changes[QUEUE_KEY].newValue || defaultQueue();
      if (!Array.isArray(state.queue.items)) state.queue.items = [];
      renderQueue(false);
    }
    if (changes[HISTORY_KEY]) {
      state.history = changes[HISTORY_KEY].newValue || {};
      if (state.currentCourse && state.videos.length) renderSections();
    }
    if (changes[UdemySettings.STORAGE_KEY]) {
      const next = UdemySettings.normalizeSettings(changes[UdemySettings.STORAGE_KEY].newValue);
      if (JSON.stringify(next) !== JSON.stringify(state.settings)) {
        state.settings = next;
        renderSettingsUI();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Event binding + init
  // ---------------------------------------------------------------------------

  function bindEvents() {
    document.querySelectorAll(".nav-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });

    $("login-btn").addEventListener("click", () => {
      if (!state.settings.domain) {
        setTab("settings");
        toast("Enter your Udemy Business domain in Settings first.");
        return;
      }
      chrome.tabs.create({ url: "https://" + state.settings.domain + "/join/login-popup/" });
    });
    $("login-retry-btn").addEventListener("click", () => checkLoginAndLoad(true));
    $("refresh-courses-btn").addEventListener("click", () => checkLoginAndLoad(true));
    $("logout-btn").addEventListener("click", logout);

    $("courses-list").addEventListener("click", (event) => {
      const btn = event.target.closest(".view-course-btn");
      if (!btn) return;
      const course = state.courses.find((c) => String(c.id) === btn.dataset.courseId);
      if (course) selectCourse(course);
    });

    $("back-to-courses-btn").addEventListener("click", () => {
      if (state.analyzing) {
        toast("Please wait for the analysis to finish.");
        return;
      }
      state.currentCourse = null;
      state.videos = [];
      state.sectionGroups = [];
      state.selected.clear();
      showCoursesView();
    });

    $("video-search").addEventListener("input", applySearchFilter);

    $("select-all-videos").addEventListener("change", (event) => {
      const checked = event.target.checked;
      document.querySelectorAll(".video-check").forEach((cb) => {
        if (!cb.disabled) cb.checked = checked;
      });
      updateSelectionUI();
    });

    $("sections-list").addEventListener("change", (event) => {
      const target = event.target;
      if (target.classList.contains("section-check")) {
        const group = target.closest(".section-group");
        if (!group) return;
        group.querySelectorAll(".video-check").forEach((cb) => {
          if (!cb.disabled) cb.checked = target.checked;
        });
        updateSelectionUI();
      } else if (target.classList.contains("video-check")) {
        updateSelectionUI();
      }
    });

    $("sections-list").addEventListener("click", (event) => {
      const rowBtn = event.target.closest(".row-download-btn");
      if (rowBtn) {
        const video = state.videos.find((v) => String(v.id) === rowBtn.dataset.videoId);
        if (video) enqueueVideos([video]);
        return;
      }
      const sectionBtn = event.target.closest(".section-download-btn");
      if (sectionBtn) {
        const group = state.sectionGroups[Number(sectionBtn.dataset.groupIndex)];
        if (!group) return;
        const videos = group.videos.filter((v) => !v.Error);
        if (!videos.length) return;
        enqueueVideos(videos);
      }
    });

    $("download-selected-btn").addEventListener("click", () => {
      const videos = getSelectedVideos();
      if (!videos.length) {
        toast("Select at least one video first.");
        return;
      }
      enqueueVideos(videos);
    });

    $("download-missing-btn").addEventListener("click", () => {
      if (!state.videos.length) return;
      const missing = state.videos.filter((v) => !v.Error && !isVideoDownloaded(v));
      if (!missing.length) {
        toast("All videos are already marked as downloaded.");
        return;
      }
      enqueueVideos(missing);
    });

    $("reanalyze-videos-btn").addEventListener("click", () => analyzeCurrentCourse());

    $("queue-pause-btn").addEventListener("click", () => queueAction("QUEUE_PAUSE"));
    $("queue-resume-btn").addEventListener("click", () => queueAction("QUEUE_RESUME"));
    $("queue-cancel-btn").addEventListener("click", () => {
      if (confirm("Cancel all active and queued downloads?")) queueAction("QUEUE_CANCEL");
    });
    $("queue-retry-btn").addEventListener("click", () => queueAction("QUEUE_RETRY_FAILED"));
    $("queue-clear-btn").addEventListener("click", () => queueAction("QUEUE_CLEAR_FINISHED"));
    $("open-downloads-folder-btn").addEventListener("click", () => {
      chrome.downloads.showDefaultFolder();
    });

    const settingIds = [
      "setting-domain",
      "setting-root",
      "setting-include-instructor",
      "setting-include-course",
      "setting-zero-pad",
      "setting-quality",
      "setting-concurrency",
      "setting-include-resources",
      "setting-include-subtitles",
      "setting-subtitle-language",
      "setting-notify",
    ];
    settingIds.forEach((id) => {
      const el = $(id);
      el.addEventListener("change", () => saveSettingsFromForm());
    });
    document.querySelectorAll('input[name="download-mode"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        const isDirectory = radio.value === "directory" && radio.checked;
        $("browser-folder-settings").classList.toggle("hidden", isDirectory);
        $("directory-folder-settings").classList.toggle("hidden", !isDirectory);
        if (isDirectory) {
          FsStore.getDirHandle().then((handle) => {
            if (!handle) {
              toast("No folder selected yet. Click Choose Folder...");
            }
          }).catch(() => {});
        }
        saveSettingsFromForm();
      });
    });
    $("pick-directory-btn").addEventListener("click", pickDirectory);
    $("clear-directory-btn").addEventListener("click", clearDirectory);

    document.addEventListener("click", (event) => {
      const link = event.target.closest("a.external-link");
      if (!link) return;
      event.preventDefault();
      const url = link.dataset.external || link.href;
      if (url) chrome.tabs.create({ url: url });
    });
  }

  async function init() {
    const version = chrome.runtime.getManifest().version;
    $("version").textContent = "v" + version;
    if ($("about-version")) $("about-version").textContent = "v" + version;
    if ($("about-version-2")) $("about-version-2").textContent = version;
    bindEvents();
    chrome.storage.onChanged.addListener(onStorageChanged);

    const [settings, stored] = await Promise.all([
      UdemySettings.get(),
      storageGet([HISTORY_KEY, QUEUE_KEY]),
    ]);
    state.settings = settings;
    state.history = stored[HISTORY_KEY] || {};
    state.queue = stored[QUEUE_KEY] || defaultQueue();
    if (!Array.isArray(state.queue.items)) state.queue.items = [];

    renderSettingsUI();
    renderQueue(true);
    updateQueueBadge();
    await checkLoginAndLoad(false);
  }

  init().catch((err) => {
    console.error("Popup init failed", err);
    const el = $("courses-status");
    if (el) showStatus(el, "Initialization failed: " + (err && err.message ? err.message : String(err)), true);
  });
})();
