const STORE = 'snapshots';
const QUICK_SAVE = 'quick-save-v1';

/** One loopback/offline-friendly checkpoint. The memory copy survives storage denial or quota limits. */
export class CheckpointStore<T> {
  private connection?: Promise<IDBDatabase | null>;
  private memory: T | null = null;

  private open(): Promise<IDBDatabase | null> {
    if (!this.connection) this.connection = new Promise(resolve => {
      try {
        const request = indexedDB.open('waiver-bay-local-checkpoints', 1);
        request.onupgradeneeded = () => request.result.createObjectStore(STORE);
        request.onblocked = request.onerror = () => resolve(null);
        request.onsuccess = () => {
          request.result.onversionchange = () => { request.result.close(); this.connection = undefined; };
          resolve(request.result);
        };
      } catch { resolve(null); }
    });
    return this.connection;
  }

  async save(data: T): Promise<'disk' | 'memory'> {
    const snapshot = structuredClone(data);
    this.memory = snapshot;
    const db = await this.open();
    if (!db) return 'memory';
    return new Promise(resolve => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.oncomplete = () => resolve('disk');
        tx.onabort = tx.onerror = () => resolve('memory');
        tx.objectStore(STORE).put(snapshot, QUICK_SAVE);
      } catch { resolve('memory'); }
    });
  }

  async load(): Promise<T | null> {
    if (this.memory !== null) return structuredClone(this.memory);
    const db = await this.open();
    if (!db) return null;
    return new Promise(resolve => {
      try {
        const req = db.transaction(STORE).objectStore(STORE).get(QUICK_SAVE);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch { resolve(null); }
    });
  }

  async has(): Promise<boolean> {
    if (this.memory !== null) return true;
    const db = await this.open();
    if (!db) return false;
    return new Promise(resolve => {
      try {
        const req = db.transaction(STORE).objectStore(STORE).count(QUICK_SAVE);
        req.onsuccess = () => resolve(req.result > 0);
        req.onerror = () => resolve(false);
      } catch { resolve(false); }
    });
  }
}
