// InkSync — IndexedDB layer (offline-first local persistence).
// Slim promise wrapper. Data model: notebooks, folders, pages, strokes, meta.

const DB_NAME = "inksync";
const DB_VERSION = 1;

const STORES = {
  notebooks: { keyPath: "id", indexes: [["updatedAt", "updatedAt"], ["folderId", "folderId"]] },
  folders: { keyPath: "id", indexes: [["name", "name"]] },
  pages: { keyPath: "id", indexes: [["notebookId", "notebookId"]] },
  strokes: { keyPath: "id", indexes: [["pageId", "pageId"]] },
  meta: { keyPath: "key", indexes: [] },
};

let _db = null;

export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        let os;
        if (!db.objectStoreNames.contains(name)) {
          os = db.createObjectStore(name, { keyPath: cfg.keyPath });
        } else {
          os = e.target.transaction.objectStore(name);
        }
        for (const [idx, keyPath] of cfg.indexes) {
          if (!os.indexNames.contains(idx)) os.createIndex(idx, keyPath);
        }
      }
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

function tx(store, mode = "readonly") {
  return _db.transaction(store, mode).objectStore(store);
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function get(store, key) { return wrap(tx(store).get(key)); }
export async function getAll(store) { return wrap(tx(store).getAll()); }
export async function getAllByIndex(store, index, query) {
  return wrap(tx(store).index(index).getAll(query));
}
export async function put(store, value) { return wrap(tx(store, "readwrite").put(value)); }
export async function del(store, key) { return wrap(tx(store, "readwrite").delete(key)); }

export async function putMany(store, values) {
  if (!values.length) return;
  return new Promise((resolve, reject) => {
    const os = tx(store, "readwrite");
    let done = 0;
    values.forEach((v) => {
      const r = os.put(v);
      r.onsuccess = () => { if (++done === values.length) resolve(); };
      r.onerror = () => reject(r.error);
    });
  });
}

export async function delMany(store, keys) {
  if (!keys.length) return;
  return new Promise((resolve, reject) => {
    const os = tx(store, "readwrite");
    let done = 0;
    keys.forEach((k) => {
      const r = os.delete(k);
      r.onsuccess = () => { if (++done === keys.length) resolve(); };
      r.onerror = () => reject(r.error);
    });
  });
}

export async function count(store) { return wrap(tx(store).count()); }
