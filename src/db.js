const DB_NAME = "budadiri_pharmacy_db";
const DB_VERSION = 2;

const DB_STORES = [
  "users",
  "suppliers",
  "medicines",
  "sales",
  "purchases",
  "expenses",
  "auditLogs"
];

let db = null;

const dbReady = new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, DB_VERSION);

  request.onupgradeneeded = event => {
    db = event.target.result;

    DB_STORES.forEach(storeName => {
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, {
          keyPath: "id",
          autoIncrement: true
        });
      }
    });
  };

  request.onsuccess = event => {
    db = event.target.result;

    db.onversionchange = () => {
      db.close();
      alert("Database updated. Please refresh the app.");
    };

    resolve(db);
  };

  request.onerror = event => {
    console.error("IndexedDB error:", event.target.error);
    reject(event.target.error);
  };

  request.onblocked = () => {
    alert("Please close all other tabs of this app, then refresh.");
  };
});

function getStore(storeName, mode = "readonly") {
  if (!db) {
    throw new Error("Database is not ready.");
  }

  const transaction = db.transaction(storeName, mode);
  return transaction.objectStore(storeName);
}

function getAll(storeName) {
  return new Promise((resolve, reject) => {
    const request = getStore(storeName).getAll();

    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

// IndexedDB autoIncrement keys are numbers.
// Convert numeric-looking IDs (including IDs coming from HTML select values,
// which are always strings) back to numbers before looking them up.
function normalizeDbKey(id) {
  if (id === undefined || id === null || id === "") {
    return id;
  }

  const value = String(id);

  // IMPORTANT: use \d, not \\d.
  if (/^\d+$/.test(value)) {
    return Number(value);
  }

  return id;
}

function generateLocalId() {
  return Date.now() * 1000 + Math.floor(Math.random() * 1000);
}

function getById(storeName, id) {
  return new Promise((resolve, reject) => {
    const key = normalizeDbKey(id);
    const request = getStore(storeName).get(key);

    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}

function addRecord(storeName, record) {
  return new Promise((resolve, reject) => {
    const cleanRecord = { ...record };

    if (
      cleanRecord.id === undefined ||
      cleanRecord.id === null ||
      cleanRecord.id === ""
    ) {
      cleanRecord.id = generateLocalId();
    }

    const request = getStore(storeName, "readwrite").add(cleanRecord);

    request.onsuccess = () => resolve(cleanRecord.id);
    request.onerror = () => reject(request.error);
  });
}

function deleteRecord(storeName, id) {
  return new Promise((resolve, reject) => {
    const request = getStore(storeName, "readwrite").delete(normalizeDbKey(id));

    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
  });
}

function putRecord(storeName, record) {
  return new Promise((resolve, reject) => {
    const request = getStore(storeName, "readwrite").put(record);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function clearStore(storeName) {
  return new Promise((resolve, reject) => {
    const request = getStore(storeName, "readwrite").clear();

    request.onsuccess = () => resolve(true);
    request.onerror = () => reject(request.error);
  });
}

async function exportAllData() {
  await dbReady;

  const stores = {};
  for (const storeName of DB_STORES) {
    stores[storeName] = await getAll(storeName);
  }

  return {
    app: "Budadiri People's Pharmacy",
    dbName: DB_NAME,
    dbVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    data: stores
  };
}

async function importAllData(backup) {
  await dbReady;

  const payload = backup && typeof backup === "object"
    ? (backup.data && typeof backup.data === "object" ? backup.data : backup)
    : null;

  if (!payload) {
    throw new Error("Invalid backup file format.");
  }

  window.__budadiriApplyingRemote = true;

  try {
    for (const storeName of DB_STORES) {
      if (!Array.isArray(payload[storeName])) continue;

      await clearStore(storeName);

      for (const rawRecord of payload[storeName]) {
        if (!rawRecord || typeof rawRecord !== "object") continue;
        const record = { ...rawRecord };
        if (record.id === undefined || record.id === null || record.id === "") {
          record.id = generateLocalId();
        } else {
          record.id = normalizeDbKey(record.id);
        }
        await putRecord(storeName, record);
      }
    }
  } finally {
    window.__budadiriApplyingRemote = false;
  }
}

// Load the inventory stock editor after the page scripts are available.
document.addEventListener("DOMContentLoaded", () => {
  const stockEditor = document.createElement("script");
  stockEditor.src = "./src/inventory-stock.js";
  document.head.appendChild(stockEditor);
}, { once: true });
