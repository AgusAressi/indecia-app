import type { SalesFilters } from './salesApi';

export function businessToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Cordoba', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
/** Semana calendario de Córdoba: lunes incluido a domingo incluido. */
export function currentSalesWeek(now = new Date()): { from: string; to: string } {
  const monday = new Date(`${businessToday(now)}T00:00:00.000Z`);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return { from: monday.toISOString().slice(0, 10), to: sunday.toISOString().slice(0, 10) };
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
