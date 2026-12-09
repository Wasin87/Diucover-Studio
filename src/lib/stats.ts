const ABACUS_BASE = 'https://abacus.jasoncameron.dev';
const NAMESPACE = 'diu-cover-lovable';

async function fetchCounter(path: string): Promise<number | null> {
  try {
    const res = await fetch(`${ABACUS_BASE}/${path}`, { cache: 'no-store' });
    if (res.status === 404) return 0;
    if (!res.ok) return null;
    const data = await res.json();
    return typeof data.value === 'number' ? data.value : null;
  } catch {
    return null;
  }
}

export function getStat(key: string): Promise<number | null> {
  return fetchCounter(`get/${NAMESPACE}/${key}`);
}

export function hitStat(key: string): Promise<number | null> {
  return fetchCounter(`hit/${NAMESPACE}/${key}`);
}

export async function trackVisitOnce(): Promise<number | null> {
  if (typeof window === 'undefined') return null;
  try {
    if (sessionStorage.getItem('diu-cover-visited')) {
      return getStat('visits');
    }
    sessionStorage.setItem('diu-cover-visited', '1');
  } catch {
    // Ignore sessionStorage restrictions
  }
  return hitStat('visits');
}
