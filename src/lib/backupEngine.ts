import type { BackupFrequency, BackupSnapshot } from '../types/models';

const DB_NAME = 'cinestream_auto_backups_v1';
const STORE_NAME = 'snapshots';
const LAST_AUTO_BACKUP_KEY = 'cinestream_last_auto_backup_ms_v1';

function openBackupDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB.'));
  });
}

export async function saveSnapshotToIndexedDb(snapshot: BackupSnapshot): Promise<void> {
  const db = await openBackupDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(snapshot);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save backup snapshot.'));
  });
  // Keep only the 12 most recent snapshots so browser storage stays lean
  const all = await listIndexedDbSnapshots();
  if (all.length > 12) {
    const oldest = all.slice(12);
    const delTx = db.transaction(STORE_NAME, 'readwrite');
    oldest.forEach((item) => delTx.objectStore(STORE_NAME).delete(item.id));
  }
  db.close();
}

export async function listIndexedDbSnapshots(): Promise<BackupSnapshot[]> {
  try {
    const db = await openBackupDb();
    const list = await new Promise<BackupSnapshot[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as BackupSnapshot[]) || []);
      req.onerror = () => reject(req.error || new Error('Failed to list snapshots.'));
    });
    db.close();
    return list.sort((a, b) => b.exportedAt.localeCompare(a.exportedAt));
  } catch {
    return [];
  }
}

export async function deleteIndexedDbSnapshot(id: string): Promise<void> {
  const db = await openBackupDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete snapshot.'));
  });
  db.close();
}

export function downloadSnapshotAsJson(snapshot: BackupSnapshot): void {
  const dateTag = snapshot.exportedAt.replace(/[:.]/g, '-').slice(0, 19);
  const filename = `movie-play-drama-hd-backup-${dateTag}.json`;
  const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getLastAutoBackupMs(): number {
  try {
    return Number(localStorage.getItem(LAST_AUTO_BACKUP_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function markAutoBackupCompleted(nowMs = Date.now()): void {
  try {
    localStorage.setItem(LAST_AUTO_BACKUP_KEY, String(nowMs));
  } catch {
    // ignore
  }
}

export function isScheduledBackupDue(frequency: BackupFrequency): boolean {
  const last = getLastAutoBackupMs();
  if (!last) return true;
  const intervalDays = frequency === 'daily' ? 1 : frequency === 'every_3_days' ? 3 : 7;
  const intervalMs = intervalDays * 24 * 60 * 60 * 1000;
  return Date.now() - last >= intervalMs;
}
