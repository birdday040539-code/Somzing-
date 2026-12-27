export const BANGKOK_TIMEZONE = 'Asia/Bangkok';

export function formatTHB(value: number): string {
  const num = Math.round(Number(value) || 0);
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function formatExactTHB(value: number): string {
  const num = Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
  const isWhole = Math.abs(num - Math.round(num)) < 0.001;
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency: 'THB',
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: isWhole ? 0 : 2,
  }).format(isWhole ? Math.round(num) : num);
}

export function formatNumber(value: number): string {
  const num = Math.round(Number(value) || 0);
  return new Intl.NumberFormat('th-TH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(num);
}

export function getTodayISO(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BANGKOK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function addDaysBangkokISO(baseIso: string, deltaDays: number): string {
  const parts = baseIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return getTodayISO();
  }
  const utc = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + deltaDays));
  const y = utc.getUTCFullYear();
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayISO(): string {
  return addDaysBangkokISO(getTodayISO(), -1);
}

export function getMonthStartISO(): string {
  return `${getTodayISO().slice(0, 7)}-01`;
}

export function formatThaiDate(dateStr: string): string {
  if (!dateStr) return '-';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  // Use midday UTC so conversion to Asia/Bangkok (+07) always stays on the exact calendar date
  const date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 5, 0, 0));
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('th-TH', {
    timeZone: BANGKOK_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatThaiDateTime(isoStr: string): string {
  if (!isoStr) return '-';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return isoStr;
  return `${date.toLocaleString('th-TH', {
    timeZone: BANGKOK_TIMEZONE,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })} น.`;
}

export function makeClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}
