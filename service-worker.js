/* Central download queue manager + popup window opener. */
importScripts("curriculum.js", "settings.js", "api.js");

const QUEUE_KEY = "queue";
const HISTORY_KEY = "history";
const MAX_ATTEMPTS = 3;
const OFFSCREEN_URL = "offscreen.html";

let popupWindowId = null;
let lockChain = Promise.resolve();
let pumping = false;
let pumpAgain = false;

function withLock(fn) {
  const next = lockChain.then(fn, fn);
  lockChain = next.catch(() => {});
  return next;
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadQueue() {
  const data = await chrome.storage.local.get(QUEUE_KEY);
  const q = data[QUEUE_KEY];
  if (!q || !Array.isArray(q.items)) {
    return { items: [], active: false, paused: false, updatedAt: 0 };
  }
  return q;
}

async function saveQueue(queue) {
  queue.updatedAt = Date.now();
  await chrome.storage.local.set({ [QUEUE_KEY]: queue });
}

async function addHistoryEntry(item) {
  const data = await chrome.storage.local.get(HISTORY_KEY);
  const history = data[HISTORY_KEY] || {};
  const courseKey = String(item.courseId);
  if (!history[courseKey]) history[courseKey] = {};
  history[courseKey][item.key] = {
    title: item.displayTitle,
    fileName: item.fileName,
    dirPath: item.dirPath,
    kind: item.kind,
    lectureId: item.lectureId,
    completedAt: Date.now(),
  };
  await chrome.storage.local.set({ [HISTORY_KEY]: history });
}

function summarizeQueue(queue) {
  const summary = { total: queue.items.length, done: 0, error: 0, skipped: 0, cancelled: 0, queued: 0, downloading: 0 };
  queue.items.forEach((item) => {
    if (summary[item.status] !== undefined) summary[item.status] += 1;
  });
  return summary;
}

function notifyComplete(queue) {
  const summary = summarizeQueue(queue);
  if (!summary.total) return;
  let message = summary.done + " downloaded";
  if (summary.error) message += ", " + summary.error + " failed";
  if (summary.skipped) message += ", " + summary.skipped + " skipped";
  chrome.notifications.create("udemy-downloader-complete", {
    type: "basic",
    iconUrl: "icon128.png",
    title: "Udemy Business Downloader",
    message: message,
    priority: 1,
  }, () => void chrome.runtime.lastError);
}

async function ensureOffscreen() {
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: ["BLOBS"],
      justification: "Write downloaded video streams to the user-selected directory.",
    });
  } catch (err) {
    const message = err && err.message ? err.message : String(err);
    if (!/single offscreen document/i.test(message)) throw err;
  }
}

async function sendOffscreen(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch (err) {
    throw new Error("Directory writer unavailable: " + (err && err.message ? err.message : String(err)));
  }
}

function newJobId() {
  return "job_" + Date.now() + "_" + Math.random().toString(36).slice(2, 10);
}

function searchDownload(downloadId) {
  return new Promise((resolve) => {
    chrome.downloads.search({ id: downloadId }, (items) => {
      resolve(items && items.length ? items[0] : null);
    });
  });
}

async function resolveItemUrl(item, settings) {
  const details = await UdemyApi.getLectureDetails(settings.domain, item.courseId, item.lectureId);
  if (!details) throw new Error("No lecture details returned");

  if (item.kind === "video") {
    if (UdemyCurriculum.detectDrm(details.asset)) {
      const drmErr = new Error("DRM-protected video cannot be downloaded");
      drmErr.skip = true;
      throw drmErr;
    }
    const streams = details.asset && details.asset.stream_urls && details.asset.stream_urls.Video;
    const stream = UdemyCurriculum.pickVideoStream(streams, settings.quality);
    if (!stream || !stream.file) throw new Error("No downloadable MP4 stream found");
    return { url: stream.file, quality: stream.label };
  }

  if (item.kind === "resource") {
    const assets = details.supplementary_assets || [];
    const asset = assets.find((a) => String(a.id) === String(item.assetId));
    if (!asset) throw new Error("Resource is no longer available");
    const url = UdemyCurriculum.getAssetDownloadUrl(asset);
    if (!url) throw new Error("Resource has no downloadable file URL");
    return { url: url };
  }

  if (item.kind === "caption") {
    const captions = (details.asset && details.asset.captions) || [];
    const url = UdemyCurriculum.pickCaptionUrl(captions, item.locale);
    if (!url) {
      const skipErr = new Error("No caption available for " + item.locale);
      skipErr.skip = true;
      throw skipErr;
    }
    return { url: url };
  }

  throw new Error("Unknown queue item kind: " + item.kind);
}

async function startItem(item) {
  const jobId = item.jobId;
  const settings = await UdemySettings.get();
  const mode = item.mode || settings.downloadMode;
  try {
    const resolved = await resolveItemUrl(item, settings);

    if (mode === "directory") {
      await ensureOffscreen();
      await sendOffscreen({
        type: "OFFSCREEN_DOWNLOAD",
        job: {
          jobId: jobId,
          url: resolved.url,
          relativePath: item.dirPath,
          fileName: item.fileName,
          kind: item.kind,
        },
      });
      return;
    }

    const downloadId = await new Promise((resolve, reject) => {
      chrome.downloads.download(
        {
          url: resolved.url,
          filename: item.browserPath,
          saveAs: false,
          conflictAction: "overwrite",
        },
        (id) => {
          if (chrome.runtime.lastError || id === undefined) {
            reject(new Error(chrome.runtime.lastError ? chrome.runtime.lastError.message : "Download failed to start"));
            return;
          }
          resolve(id);
        }
      );
    });

    await withLock(async () => {
      const q = await loadQueue();
      const current = q.items.find((i) => i.jobId === jobId);
      if (!current || current.status !== "downloading") return;
      current.downloadId = downloadId;
      if (resolved.quality) current.quality = resolved.quality;
      await saveQueue(q);
    });

    // Reconcile in case the download finished before we stored its id.
    const download = await searchDownload(downloadId);
    if (download) {
      if (download.state === "complete") {
        await finalizeJob(jobId, { ok: true, bytes: download.fileSize || download.bytesReceived || 0 });
      } else if (download.state === "interrupted") {
        await finalizeJob(jobId, { ok: false, error: download.error || "Download interrupted" });
      }
    }
  } catch (err) {
    if (err && err.skip) {
      await finalizeJob(jobId, { ok: false, skipped: true, error: err.message });
    } else {
      await finalizeJob(jobId, { ok: false, error: err && err.message ? err.message : String(err) });
    }
  }
}

async function finalizeJob(jobId, outcome) {
  let shouldPump = false;
  let finishedQueue = null;

  await withLock(async () => {
    const q = await loadQueue();
    let item = q.items.find((i) => i.jobId === jobId);
    if (!item && outcome.ok) {
      // A startup-recovery check may have requeued this job just before its
      // success message arrived. Accept the completed job instead of redoing it.
      item = q.items.find(
        (i) => i.lastJobId === jobId && (i.status === "queued" || i.status === "error")
      );
      if (item) {
        item.jobId = jobId;
        item.status = "downloading";
      }
    }
    if (!item || item.status !== "downloading") return;

    if (outcome.ok) {
      item.status = "done";
      item.progress = 100;
      item.error = "";
      item.completedAt = Date.now();
      item.bytes = outcome.bytes || item.bytes || 0;
      item.lastJobId = null;
      item.jobId = null;
      item.downloadId = null;
      await addHistoryEntry(item);
    } else if (outcome.skipped) {
      item.status = "skipped";
      item.progress = 100;
      item.error = outcome.error || "Skipped";
      item.lastJobId = null;
      item.jobId = null;
      item.downloadId = null;
    } else if ((item.attempts || 1) < MAX_ATTEMPTS) {
      item.status = "queued";
      item.error = "Retry " + item.attempts + "/" + MAX_ATTEMPTS + ": " + (outcome.error || "Download failed");
      item.progress = 0;
      item.nextAttemptAt = Date.now() + 1500 * (item.attempts || 1);
      item.lastJobId = jobId;
      item.jobId = null;
      item.downloadId = null;
    } else {
      item.status = "error";
      item.error = outcome.error || "Download failed";
      item.progress = 0;
      item.lastJobId = jobId;
      item.jobId = null;
      item.downloadId = null;
    }

    const stillWorking = q.items.some((i) => i.status === "queued" || i.status === "downloading");
    if (!stillWorking) {
      q.active = false;
      q.paused = false;
      q.completedAt = Date.now();
      finishedQueue = clone(q);
    }
    await saveQueue(q);
    shouldPump = q.active && !q.paused;
  });

  if (finishedQueue) {
    const settings = await UdemySettings.get();
    if (settings.notifyOnComplete) notifyComplete(finishedQueue);
  }
  if (shouldPump) pump();
}

async function pump() {
  if (pumping) {
    pumpAgain = true;
    return;
  }
  pumping = true;
  let started = [];
  let finishedQueue = null;
  let nextWakeDelay = 0;

  try {
    await withLock(async () => {
      const q = await loadQueue();
      if (!q.active || q.paused) return;
      const settings = await UdemySettings.get();
      const concurrency = Math.max(1, Math.min(3, Number(settings.concurrency) || 1));
      let downloading = q.items.filter((i) => i.status === "downloading").length;
      const now = Date.now();

      while (downloading < concurrency) {
        const next = q.items.find((i) => i.status === "queued" && (!i.nextAttemptAt || i.nextAttemptAt <= now));
        if (!next) break;
        next.status = "downloading";
        next.progress = 0;
        next.error = "";
        next.startedAt = Date.now();
        next.attempts = (next.attempts || 0) + 1;
        next.mode = settings.downloadMode;
        next.jobId = newJobId();
        next.downloadId = null;
        next.nextAttemptAt = 0;
        started.push(clone(next));
        downloading += 1;
      }

      const hasQueued = q.items.some((i) => i.status === "queued");
      const stillWorking = downloading > 0 || hasQueued;
      if (!stillWorking) {
        q.active = false;
        q.paused = false;
        q.completedAt = Date.now();
        finishedQueue = clone(q);
      } else if (!started.length) {
        const futureTimes = q.items
          .filter((i) => i.status === "queued" && i.nextAttemptAt && i.nextAttemptAt > now)
          .map((i) => i.nextAttemptAt);
        if (futureTimes.length) {
          nextWakeDelay = Math.max(50, Math.min.apply(null, futureTimes) - now);
        }
      }
      await saveQueue(q);
    });
  } finally {
    pumping = false;
  }

  for (const item of started) {
    startItem(item).catch((err) => finalizeJob(item.jobId, { ok: false, error: err && err.message ? err.message : String(err) }));
  }
  if (finishedQueue) {
    const settings = await UdemySettings.get();
    if (settings.notifyOnComplete) notifyComplete(finishedQueue);
  } else if (nextWakeDelay > 0) {
    setTimeout(() => pump(), nextWakeDelay + 50);
  }
  if (pumpAgain) {
    pumpAgain = false;
    pump();
  }
}

async function handleBrowserDownloadChanged(delta) {
  if (!delta || typeof delta.id !== "number") return;

  const stateChange = delta.state && delta.state.current !== "in_progress" ? delta.state.current : null;
  if (delta.bytesReceived || delta.totalBytes || stateChange) {
    let foundJobId = null;
    await withLock(async () => {
      const q = await loadQueue();
      const item = q.items.find((i) => i.downloadId === delta.id && i.status === "downloading");
      if (!item) return;
      foundJobId = item.jobId;
      if (delta.bytesReceived && delta.totalBytes && delta.totalBytes.current) {
        item.progress = Math.min(99, Math.floor((delta.bytesReceived.current / delta.totalBytes.current) * 100));
        await saveQueue(q);
      }
    });
    if (stateChange && foundJobId) {
      const download = await searchDownload(delta.id);
      if (!download) return;
      if (download.state === "complete") {
        await finalizeJob(foundJobId, { ok: true, bytes: download.fileSize || download.bytesReceived || 0 });
      } else if (download.state === "interrupted") {
        await finalizeJob(foundJobId, { ok: false, error: download.error || "Download interrupted" });
      }
    }
  }
}

async function queryOffscreenJobs() {
  try {
    const response = await chrome.runtime.sendMessage({ type: "OFFSCREEN_QUERY" });
    return (response && response.jobs) || [];
  } catch (e) {
    return [];
  }
}

async function recoverOnStartup() {
  let shouldPump = false;
  let recoverActions = [];

  await withLock(async () => {
    const q = await loadQueue();
    if (!q.active) return;

    for (const item of q.items) {
      if (item.status === "queued" && item.nextAttemptAt) item.nextAttemptAt = 0;
    }

    const downloading = q.items.filter((i) => i.status === "downloading");
    let activeOffscreenJobs = null;
    for (const item of downloading) {
      if (item.mode === "browser" && item.downloadId) {
        const download = await searchDownload(item.downloadId);
        if (!download) {
          recoverActions.push({ jobId: item.jobId, ok: false, error: "Download record disappeared" });
        } else if (download.state === "complete") {
          recoverActions.push({ jobId: item.jobId, ok: true, bytes: download.fileSize || download.bytesReceived || 0 });
        } else if (download.state === "interrupted") {
          recoverActions.push({ jobId: item.jobId, ok: false, error: download.error || "Download interrupted" });
        }
      } else if (item.mode === "directory") {
        if (activeOffscreenJobs === null) activeOffscreenJobs = await queryOffscreenJobs();
        if (!activeOffscreenJobs.includes(item.jobId)) {
          recoverActions.push({ jobId: item.jobId, ok: false, error: "Directory writer job was interrupted" });
        }
      } else {
        recoverActions.push({ jobId: item.jobId, ok: false, error: "Download job was interrupted" });
      }
    }
    const hasQueued = q.items.some((i) => i.status === "queued");
    shouldPump = q.active && !q.paused;
    await saveQueue(q);
  });

  for (const action of recoverActions) {
    await finalizeJob(action.jobId, action.ok ? { ok: true, bytes: action.bytes } : { ok: false, error: action.error });
  }
  if (shouldPump) pump();
}

async function enqueueItems(items, start) {
  let queued = 0;
  let skipped = 0;
  await withLock(async () => {
    const q = await loadQueue();
    for (const raw of items || []) {
      if (!raw || !raw.key) continue;
      const existing = q.items.find((i) => i.key === raw.key);
      if (existing) {
        if (existing.status === "queued" || existing.status === "downloading") {
          skipped += 1;
          continue;
        }
        existing.status = "queued";
        existing.attempts = 0;
        existing.progress = 0;
        existing.error = "";
        existing.jobId = null;
        existing.downloadId = null;
        existing.nextAttemptAt = 0;
        existing.completedAt = 0;
        existing.startedAt = 0;
        queued += 1;
        continue;
      }
      q.items.push(Object.assign({}, raw, {
        status: "queued",
        attempts: 0,
        progress: 0,
        error: "",
        jobId: null,
        downloadId: null,
        nextAttemptAt: 0,
      }));
      queued += 1;
    }
    if (start !== false && queued > 0) {
      q.active = true;
      q.paused = false;
    }
    await saveQueue(q);
  });
  if (start !== false) pump();
  return { queued, skipped };
}

async function cancelQueue() {
  const actions = [];
  await withLock(async () => {
    const q = await loadQueue();
    q.active = false;
    q.paused = false;
    q.completedAt = Date.now();
    for (const item of q.items) {
      if (item.status === "queued") {
        item.status = "cancelled";
        item.error = "Cancelled";
      } else if (item.status === "downloading") {
        actions.push({ mode: item.mode, downloadId: item.downloadId, jobId: item.jobId });
        item.status = "cancelled";
        item.error = "Cancelled";
        item.downloadId = null;
        item.jobId = null;
      }
    }
    await saveQueue(q);
  });
  for (const action of actions) {
    if (action.mode === "browser" && action.downloadId) {
      try { chrome.downloads.cancel(action.downloadId); } catch (e) {}
    } else if (action.mode === "directory" && action.jobId) {
      try { await chrome.runtime.sendMessage({ type: "OFFSCREEN_CANCEL", jobId: action.jobId }); } catch (e) {}
    }
  }
  return { ok: true };
}

async function handleQueueMessage(message) {
  switch (message.type) {
    case "QUEUE_ENQUEUE":
      return enqueueItems(message.items || [], message.start !== false);
    case "QUEUE_PAUSE":
      await withLock(async () => {
        const q = await loadQueue();
        q.paused = true;
        await saveQueue(q);
      });
      return { ok: true };
    case "QUEUE_RESUME":
      await withLock(async () => {
        const q = await loadQueue();
        q.paused = false;
        if (q.items.some((i) => i.status === "queued" || i.status === "downloading")) q.active = true;
        await saveQueue(q);
      });
      pump();
      return { ok: true };
    case "QUEUE_CANCEL":
      return cancelQueue();
    case "QUEUE_RETRY_FAILED": {
      let count = 0;
      await withLock(async () => {
        const q = await loadQueue();
        for (const item of q.items) {
          if (item.status === "error") {
            item.status = "queued";
            item.attempts = 0;
            item.progress = 0;
            item.error = "";
            item.nextAttemptAt = 0;
            count += 1;
          }
        }
        if (count > 0) {
          q.active = true;
          q.paused = false;
        }
        await saveQueue(q);
      });
      if (count > 0) pump();
      return { ok: true, count: count };
    }
    case "QUEUE_CLEAR_FINISHED":
      await withLock(async () => {
        const q = await loadQueue();
        q.items = q.items.filter((i) => ["queued", "downloading", "error"].includes(i.status));
        await saveQueue(q);
      });
      return { ok: true };
    case "QUEUE_GET":
      return loadQueue();
    default:
      return null;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;
  if (message.type === "OFFSCREEN_PROGRESS") {
    (async () => {
      await withLock(async () => {
        const q = await loadQueue();
        const item = q.items.find((i) => i.jobId === message.jobId && i.status === "downloading");
        if (!item) return;
        item.progress = Math.max(0, Math.min(100, Number(message.percent) || 0));
        item.bytes = message.received || item.bytes || 0;
        await saveQueue(q);
      });
    })().catch(() => {});
    return;
  }
  if (message.type === "OFFSCREEN_RESULT") {
    finalizeJob(message.jobId, {
      ok: Boolean(message.ok),
      error: message.error || "",
      bytes: message.bytes || 0,
    }).catch(() => {});
    return;
  }
  if (message.type && message.type.indexOf("QUEUE_") === 0) {
    handleQueueMessage(message)
      .then((result) => sendResponse(result))
      .catch((err) => sendResponse({ error: err && err.message ? err.message : String(err) }));
    return true;
  }
});

chrome.downloads.onChanged.addListener((delta) => {
  handleBrowserDownloadChanged(delta).catch((err) => console.error("download change error", err));
});

chrome.action.onClicked.addListener(async () => {
  if (popupWindowId !== null) {
    try {
      await chrome.windows.update(popupWindowId, { focused: true });
      return;
    } catch (e) {
      popupWindowId = null;
    }
  }
  const win = await chrome.windows.create({
    url: "popup.html",
    type: "popup",
    width: 1140,
    height: 780,
    focused: true,
  });
  popupWindowId = win.id;
});

chrome.windows.onRemoved.addListener((winId) => {
  if (winId === popupWindowId) popupWindowId = null;
});

chrome.runtime.onInstalled.addListener(() => {
  recoverOnStartup().catch((err) => console.error("recover error", err));
});
chrome.runtime.onStartup.addListener(() => {
  recoverOnStartup().catch((err) => console.error("recover error", err));
});

// Also run recovery when the service worker wakes up.
recoverOnStartup().catch((err) => console.error("recover error", err));
