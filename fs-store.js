(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FsStore = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const DB_NAME = "udemy_downloader_fs";
  const DB_VERSION = 1;
  const STORE = "handles";
  const DIR_KEY = "downloadDirectory";

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) {
          req.result.createObjectStore(STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
    });
  }

  async function withStore(mode, fn) {
    const db = await openDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        const req = fn(store);
        tx.oncomplete = () => resolve(req && "result" in req ? req.result : undefined);
        tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
        tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
      });
    } finally {
      db.close();
    }
  }

  async function setDirHandle(handle) {
    return withStore("readwrite", (store) => store.put(handle, DIR_KEY));
  }

  async function getDirHandle() {
    return withStore("readonly", (store) => store.get(DIR_KEY));
  }

  async function clearDirHandle() {
    return withStore("readwrite", (store) => store.delete(DIR_KEY));
  }

  return {
    setDirHandle,
    getDirHandle,
    clearDirHandle,
  };
});
