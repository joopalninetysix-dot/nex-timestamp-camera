// IndexedDB: "records" (metadata + thumbnail) and "blobs" (original + watermarked JPEGs).
const NAME = 'timestamp-camera';
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('blobs', { keyPath: 'id' });
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { dbp = null; reject(r.error); };
  });
  return dbp;
}

const done = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error || new Error('Transaction aborted'));
});
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export async function putPhoto(record, thumb, original, watermarked) {
  const db = await open();
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  tx.objectStore('records').put({ ...record, thumb, hasWatermark: !!watermarked });
  tx.objectStore('blobs').put({ id: record.id, original, watermarked: watermarked || null });
  await done(tx);
}

export async function listRecords() {
  const db = await open();
  const all = await req(db.transaction('records').objectStore('records').getAll());
  return all.sort((a, b) => b.capturedAt - a.capturedAt);
}

export async function getBlobs(id) {
  const db = await open();
  return req(db.transaction('blobs').objectStore('blobs').get(id));
}

export async function updateRecord(id, patch) {
  const db = await open();
  const tx = db.transaction('records', 'readwrite');
  const store = tx.objectStore('records');
  const cur = await req(store.get(id));
  if (!cur) return null;
  const next = { ...cur, ...patch };
  store.put(next);
  await done(tx);
  return next;
}

export async function deletePhoto(id) {
  const db = await open();
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  tx.objectStore('records').delete(id);
  tx.objectStore('blobs').delete(id);
  await done(tx);
}

export async function clearAll() {
  const db = await open();
  const tx = db.transaction(['records', 'blobs'], 'readwrite');
  tx.objectStore('records').clear();
  tx.objectStore('blobs').clear();
  await done(tx);
}
