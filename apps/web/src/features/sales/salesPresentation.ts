import type { SalesFilters } from './salesApi';

export function businessToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function initialSalesFilters(seller: boolean, now = new Date()): SalesFilters {
  const today = businessToday(now);
  const [year, month] = today.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year!, month!, 0)).toISOString().slice(0, 10);
  return { source: 'system', from: seller ? today : `${today.slice(0, 7)}-01`, to: seller ? today : lastDay, state: 'all', customer: '', seller: '', number: '' };
}
export function salesMoney(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return 'Sin dato';
  return `ARS ${match[1]}${match[2]!.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${(match[3] ?? '').padEnd(2, '0')}`;
}
export function salesDate(value: string): string { return value.split('-').reverse().join('/'); }
