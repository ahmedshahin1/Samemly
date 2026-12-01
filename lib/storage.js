function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("samemly", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("studio");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
export async function storage(key, value) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const write = value !== undefined;
      const tx = db.transaction("studio", write ? "readwrite" : "readonly");
      const store = tx.objectStore("studio");
      const request = write ? store.put(value, key) : store.get(key);
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
