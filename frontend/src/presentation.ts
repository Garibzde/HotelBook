import type { Status } from './api';

export const destinations = [
  { city: 'Baku', name: 'Bakı', description: 'Xəzər sahili və İçərişəhər', photo: '/images/baku.webp', position: '50% 55%' },
  { city: 'Gabala', name: 'Qəbələ', description: 'Dağlar, meşələr və göllər', photo: '/images/gabala.webp', position: '50% 50%' },
  { city: 'Sheki', name: 'Şəki', description: 'Karvansaraylar və qədim küçələr', photo: '/images/sheki.webp', position: '50% 60%' },
];

export const destination = (city: string) => destinations.find((item) => item.city.toLowerCase() === city.toLowerCase());
export const cityName = (city: string) => destination(city)?.name ?? city;
export const money = (value: string) => `${new Intl.NumberFormat('az-AZ', { maximumFractionDigits: 2 }).format(Number(value))} ₼`;
const months = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
export function dateLabel(value: string) {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? `${date.getUTCDate()} ${months[date.getUTCMonth()]}` : 'Tarix seç';
}
export function daysFromToday(offset: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}
export function nextDay(value: string) {
  const day = new Date(`${value}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}
export const statuses: Record<Status, string> = { PENDING: 'Gözləyir', CONFIRMED: 'Təsdiqlənib', CANCELLED: 'Ləğv edilib', CHECKED_IN: 'Giriş edilib', COMPLETED: 'Tamamlanıb' };
export const roomTypes: Record<string, string> = { SINGLE: 'Birnəfərlik', DOUBLE: 'İkinəfərlik', TWIN: 'İki ayrı çarpayı', SUITE: 'Suit', FAMILY: 'Ailə otağı' };
