const DB_NAME = "nanded_grievance_offline_db";
const STORE_NAME = "pending_submissions";
const FALLBACK_KEY = "hackfusion_offline_grievance_queue";

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "clientRequestId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadOfflineQueue() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      return JSON.parse(localStorage.getItem(FALLBACK_KEY) || "[]");
    } catch {
      return [];
    }
  }
}

export async function saveOfflineItem(item) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = JSON.parse(localStorage.getItem(FALLBACK_KEY) || "[]");
    const filtered = existing.filter((x) => x.clientRequestId !== item.clientRequestId);
    filtered.push(item);
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(filtered));
  }
}

export async function removeOfflineItem(clientRequestId) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(clientRequestId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = JSON.parse(localStorage.getItem(FALLBACK_KEY) || "[]");
    localStorage.setItem(
      FALLBACK_KEY,
      JSON.stringify(existing.filter((x) => x.clientRequestId !== clientRequestId))
    );
  }
}
