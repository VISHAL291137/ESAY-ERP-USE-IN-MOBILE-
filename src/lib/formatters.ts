export const INDIAN_STATES = [
  'Maharashtra',
  'Gujarat',
  'Karnataka',
  'Tamil Nadu',
  'Delhi',
  'Uttar Pradesh',
  'Haryana',
  'Rajasthan',
  'Telangana',
  'West Bengal',
  'Madhya Pradesh',
  'Punjab',
  'Kerala',
  'Andhra Pradesh',
  'Bihar',
  'Odisha',
];

export const GST_RATES = [0, 5, 12, 18, 28];

export function formatINR(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
}

export function formatNumber(value: number): string {
  const num = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
  }).format(num);
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function makeDocNo(prefix: string): string {
  const now = new Date();
  const yr = String(now.getFullYear()).slice(-2);
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${yr}${mo}-${rand}`;
}

export function sanitizeString(value: string, maxLen: number): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

export function safeNonNegNumber(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

export function computeGSTBreakup(
  taxable: number,
  gstRate: number,
  companyState: string,
  partyState: string
): { cgst: number; sgst: number; igst: number; totalGst: number; isIntraState: boolean } {
  const totalGst = Math.round(((taxable * gstRate) / 100) * 100) / 100;
  const isIntraState =
    companyState.trim().toLowerCase() === partyState.trim().toLowerCase();
  if (isIntraState) {
    const half = Math.round((totalGst / 2) * 100) / 100;
    return { cgst: half, sgst: Math.round((totalGst - half) * 100) / 100, igst: 0, totalGst, isIntraState: true };
  }
  return { cgst: 0, sgst: 0, igst: totalGst, totalGst, isIntraState: false };
}

export function computePayrollRow(emp: {
  basicSalary: number;
  hra: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  daysInMonth: number;
  daysPresent: number;
}) {
  const daysInMonth = Math.max(1, emp.daysInMonth || 30);
  const factor = Math.min(1, Math.max(0, emp.daysPresent / daysInMonth));
  const earnedBasic = Math.round(emp.basicSalary * factor);
  const earnedHra = Math.round(emp.hra * factor);
  const gross = earnedBasic + earnedHra;
  // Indian statutory rates: PF 12% of basic (capped at 15000 wage ceiling), ESI 0.75% of gross if <= 21000
  const pfBase = Math.min(earnedBasic, 15000);
  const pfEmployee = emp.pfApplicable ? Math.round(pfBase * 0.12) : 0;
  const esiEmployee = emp.esiApplicable && gross <= 21000 ? Math.round(gross * 0.0075) : 0;
  const net = Math.max(0, gross - pfEmployee - esiEmployee);
  return { earnedBasic, earnedHra, gross, pfEmployee, esiEmployee, net };
}

export function formatShortDate(dateValue: unknown): string {
  if (!dateValue) return '—';
  if (typeof dateValue === 'string') return dateValue.slice(0, 10);
  if (typeof dateValue === 'object' && dateValue !== null && 'toDate' in dateValue) {
    const d = (dateValue as { toDate: () => Date }).toDate();
    return d.toISOString().slice(0, 10);
  }
  return '—';
}

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v ?? '');
    return s.includes(',') || s.includes('"') || s.includes('\n')
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
