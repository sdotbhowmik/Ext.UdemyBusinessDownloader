/* Runs in an offscreen document so the download queue can keep writing to
 * a user-selected directory even when the popup window is closed. */
const activeJobs = new Map();

function sendRuntimeMessage(message) {
  return chrome.runtime.sendMessage(message).catch(() => {});
}

function notifyResult(jobId, ok, error, bytes) {
  sendRuntimeMessage({
    type: "OFFSCREEN_RESULT",
    jobId: jobId,
    ok: ok,
    error: error || "",
    bytes: bytes || 0,
  });
}

async function ensurePermission(dirHandle) {
  let permission = await dirHandle.queryPermission({ mode: "readwrite" });
  if (permission === "granted") return;
  try {
    permission = await dirHandle.requestPermission({ mode: "readwrite" });
  } catch (e) {
    permission = "denied";
  }
  if (permission !== "granted") {
    throw new Error("Folder permission denied. Re-select the download folder in Settings.");
  }
}

async function resolveParentDirectory(rootHandle, relativePath) {
  const parts = String(relativePath || "").split("/").filter(Boolean);
  if (!parts.length) throw new Error("Invalid destination path");
  const fileName = parts.pop();
  let dir = rootHandle;
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create: true });
  }
  return { dir: dir, fileName: fileName };
}

async function runJob(job) {
  const jobId = job.jobId;
  const controller = new AbortController();
  activeJobs.set(jobId, { controller: controller });
  let bytes = 0;
  let writable = null;
  let parentInfo = null;
  try {
    const rootHandle = await FsStore.getDirHandle();
    if (!rootHandle) {
      throw new Error("No download folder selected. Choose a folder in Settings.");
    }
    await ensurePermission(rootHandle);
    parentInfo = await resolveParentDirectory(rootHandle, job.relativePath);
    const fileHandle = await parentInfo.dir.getFileHandle(parentInfo.fileName, { create: true });
    writable = await fileHandle.createWritable();

    const response = await fetch(job.url, {
      credentials: "include",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error("HTTP " + response.status + " while downloading " + job.fileName);
    }
    if (!response.body) {
      throw new Error("Empty response body");
    }

    const total = Number(response.headers.get("content-length")) || 0;
    const reader = response.body.getReader();
    let lastProgressAt = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      if (controller.signal.aborted) {
        throw new DOMException("Download cancelled", "AbortError");
      }
      const value = chunk.value;
      await writable.write(value);
      bytes += value.byteLength;
      const now = Date.now();
      if (now - lastProgressAt >= 400) {
        lastProgressAt = now;
        sendRuntimeMessage({
          type: "OFFSCREEN_PROGRESS",
          jobId: jobId,
          received: bytes,
          total: total,
          percent: total ? Math.min(99, Math.floor((bytes / total) * 100)) : 0,
        });
      }
    }
    await writable.close();
    writable = null;
    sendRuntimeMessage({
      type: "OFFSCREEN_PROGRESS",
      jobId: jobId,
      received: bytes,
      total: total || bytes,
      percent: 100,
    });
    notifyResult(jobId, true, "", bytes);
  } catch (err) {
    if (writable) {
      try { await writable.abort(); } catch (e) {}
    }
    if (parentInfo) {
      try { await parentInfo.dir.removeEntry(parentInfo.fileName); } catch (e) {}
    }
    const aborted = err && err.name === "AbortError";
    notifyResult(jobId, false, aborted ? "Cancelled" : (err && err.message ? err.message : String(err)), bytes);
  } finally {
    activeJobs.delete(jobId);
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || !message.type) return;
  if (message.type === "OFFSCREEN_DOWNLOAD") {
    const job = message.job || {};
    sendResponse({ accepted: true });
    runJob(job);
    return;
  }
  if (message.type === "OFFSCREEN_CANCEL") {
    const entry = activeJobs.get(message.jobId);
    if (entry) {
      try { entry.controller.abort(); } catch (e) {}
    }
    sendResponse({ ok: true });
    return;
  }
  if (message.type === "OFFSCREEN_QUERY") {
    sendResponse({ jobs: Array.from(activeJobs.keys()) });
    return;
  }
});
