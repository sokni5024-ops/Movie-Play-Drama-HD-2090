import type { ChannelSettings, QuotaAlertLevel } from '../types/models';

export const SPARK_LIMITS = {
  READS_PER_DAY: 50_000,
  WRITES_PER_DAY: 20_000,
  DELETES_PER_DAY: 20_000,
  STORAGE_BYTES: 1_073_741_824, // 1 GiB
} as const;

export interface DailyQuotaUsage {
  dateKey: string;
  reads: number;
  writes: number;
  deletes: number;
  estimatedStorageBytes: number;
}

export interface QuotaSummary {
  usage: DailyQuotaUsage;
  readsPct: number;
  writesPct: number;
  deletesPct: number;
  storagePct: number;
  maxPct: number;
  alertLevel: QuotaAlertLevel;
  autoSafeModeTriggered: boolean;
}

const QUOTA_STORAGE_KEY = 'cinestream_spark_quota_v1';
const CACHE_PREFIX = 'cinestream_cache_v1_';

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function getQuotaUsage(): DailyQuotaUsage {
  const today = getTodayDateKey();
  try {
    const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyQuotaUsage;
      if (parsed && parsed.dateKey === today) {
        return {
          dateKey: today,
          reads: Number(parsed.reads) || 0,
          writes: Number(parsed.writes) || 0,
          deletes: Number(parsed.deletes) || 0,
          estimatedStorageBytes: Number(parsed.estimatedStorageBytes) || 0,
        };
      }
    }
  } catch {
    // ignore storage errors
  }
  return {
    dateKey: today,
    reads: 0,
    writes: 0,
    deletes: 0,
    estimatedStorageBytes: 0,
  };
}

function saveQuotaUsage(usage: DailyQuotaUsage): void {
  try {
    localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(usage));
    window.dispatchEvent(new CustomEvent('cinestream-quota-updated', { detail: usage }));
  } catch {
    // ignore quota exceeded on localStorage
  }
}

export function trackFirestoreOps(delta: {
  reads?: number;
  writes?: number;
  deletes?: number;
  estimatedStorageBytes?: number;
}): DailyQuotaUsage {
  const current = getQuotaUsage();
  const next: DailyQuotaUsage = {
    dateKey: current.dateKey,
    reads: current.reads + (delta.reads ?? 0),
    writes: current.writes + (delta.writes ?? 0),
    deletes: current.deletes + (delta.deletes ?? 0),
    estimatedStorageBytes:
      delta.estimatedStorageBytes !== undefined
        ? delta.estimatedStorageBytes
        : current.estimatedStorageBytes,
  };
  saveQuotaUsage(next);
  return next;
}

export function setQuotaUsageForTestingOrSync(next: Partial<DailyQuotaUsage>): DailyQuotaUsage {
  const current = getQuotaUsage();
  const merged: DailyQuotaUsage = {
    dateKey: getTodayDateKey(),
    reads: next.reads ?? current.reads,
    writes: next.writes ?? current.writes,
    deletes: next.deletes ?? current.deletes,
    estimatedStorageBytes: next.estimatedStorageBytes ?? current.estimatedStorageBytes,
  };
  saveQuotaUsage(merged);
  return merged;
}

export function resetDailyQuotaCounters(): DailyQuotaUsage {
  const fresh: DailyQuotaUsage = {
    dateKey: getTodayDateKey(),
    reads: 0,
    writes: 0,
    deletes: 0,
    estimatedStorageBytes: getQuotaUsage().estimatedStorageBytes,
  };
  saveQuotaUsage(fresh);
  return fresh;
}

export function computeQuotaSummary(
  usage: DailyQuotaUsage,
  autoThreshold = 85
): QuotaSummary {
  const readsPct = Math.min(100, (usage.reads / SPARK_LIMITS.READS_PER_DAY) * 100);
  const writesPct = Math.min(100, (usage.writes / SPARK_LIMITS.WRITES_PER_DAY) * 100);
  const deletesPct = Math.min(100, (usage.deletes / SPARK_LIMITS.DELETES_PER_DAY) * 100);
  const storagePct = Math.min(100, (usage.estimatedStorageBytes / SPARK_LIMITS.STORAGE_BYTES) * 100);
  const maxPct = Math.max(readsPct, writesPct, deletesPct, storagePct);

  let alertLevel: QuotaAlertLevel = 'normal';
  if (maxPct >= 95) alertLevel = 'critical_95';
  else if (maxPct >= 85) alertLevel = 'urgent_85';
  else if (maxPct >= 70) alertLevel = 'warn_70';

  const autoSafeModeTriggered = maxPct >= Math.min(95, Math.max(50, autoThreshold));

  return {
    usage,
    readsPct,
    writesPct,
    deletesPct,
    storagePct,
    maxPct,
    alertLevel,
    autoSafeModeTriggered,
  };
}

export function isEffectiveSafeMode(
  settings: Pick<ChannelSettings, 'safeModeEnabled' | 'safeModeAutoThreshold'>,
  usage = getQuotaUsage()
): boolean {
  if (settings.safeModeEnabled) return true;
  const summary = computeQuotaSummary(usage, settings.safeModeAutoThreshold);
  return summary.autoSafeModeTriggered || summary.alertLevel === 'critical_95';
}

export function estimateJsonByteSize(obj: unknown): number {
  try {
    return new Blob([JSON.stringify(obj)]).size;
  } catch {
    return 0;
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// ==================== SMART LOCALSTORAGE CACHE ====================
interface CachedPayload<T> {
  savedAtMs: number;
  data: T;
}

export function readCachedCollection<T>(key: string, ttlMinutes = 20): T | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPayload<T>;
    if (!parsed || typeof parsed.savedAtMs !== 'number') return null;
    const maxAgeMs = Math.max(1, ttlMinutes) * 60 * 1000;
    if (Date.now() - parsed.savedAtMs > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export function writeCachedCollection<T>(key: string, data: T): void {
  try {
    const payload: CachedPayload<T> = {
      savedAtMs: Date.now(),
      data,
    };
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(payload));
  } catch {
    // If localStorage is full, prune old cache entries silently
    clearAllCachedCollections();
  }
}

export function clearAllCachedCollections(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) toRemove.push(k);
    }
    toRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}
