// This is temporary recovery for unacknowledged edits. A server receipt
// remains authoritative. The opaque scope changes on a teacher-approved move.
const prefix = 'neuroclass:exam-queue:v2:';
const lifetime = 24 * 60 * 60 * 1000;

export function expireRetryBuffers() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      try {
        const record = JSON.parse(localStorage.getItem(key) || 'null');
        if (!Number.isFinite(record?.until) || record.until <= Date.now()) localStorage.removeItem(key);
      } catch { /* Never remove another application's storage on a parse failure. */ }
    }
  } catch { /* Storage may be disabled. Cloud saves still work. */ }
}

export function retryStorage(id: string | null, scope?: string) {
  const legacy = 'neuroclass:exam-queue:' + id;
  const key = scope ? prefix + id + ':' + scope : legacy;
  const migrate = scope?.endsWith('.0');
  return {
    read() {
      if (!id) return null;
      const raw = localStorage.getItem(key);
      if (!scope) return raw;
      if (!raw) return migrate ? localStorage.getItem(legacy) : null;
      const record = JSON.parse(raw);
      return record?.until > Date.now() ? record.payload : null;
    },
    write(data: string | null) {
      if (!id) return;
      if (data === null) localStorage.removeItem(key);
      else localStorage.setItem(key, scope ? JSON.stringify({ until: Date.now() + lifetime, payload: data }) : data);
      if (migrate) localStorage.removeItem(legacy);
    },
  };
}
