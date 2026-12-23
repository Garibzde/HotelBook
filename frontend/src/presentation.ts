import type { Status } from './api';

export const destinations = [
  { city: 'Baku', name: 'Bakı', description: 'Xəzər sahili və İçərişəhər', photo: '/images/baku.webp', position: '50% 55%' },
  { city: 'Gabala', name: 'Qəbələ', description: 'Dağlar, meşələr və göllər', photo: '/images/gabala.webp', position: '50% 50%' },
  { city: 'Sheki', name: 'Şəki', description: 'Karvansaraylar və qədim küçələr', photo: '/images/sheki.webp', position: '50% 60%' },
  { city: 'Lankaran', name: 'Lənkəran', description: 'Xəzər sahili və çay bağları', photo: '/images/lankaran.webp', position: '65% 50%' },
  { city: 'Shusha', name: 'Şuşa', description: 'Qala divarları və Cıdır düzü', photo: '/images/shusha.webp', position: '50% 55%' },
  { city: 'Ismayilli', name: 'İsmayıllı', description: 'Dağ meşələri və Lahıc', photo: '/images/ismayilli.webp', position: '50% 50%' },
  { city: 'Qakh', name: 'Qax', description: 'İlisu vadisi və şəlalələr', photo: '/images/qakh.webp', position: '50% 55%' },
  { city: 'Quba', name: 'Quba', description: 'Alma bağları və Xınalıq', photo: '/images/quba.webp', position: '50% 50%' },
];

const commons = 'https://commons.wikimedia.org/wiki/File:';
const license = 'https://creativecommons.org/licenses/';
export const photoCredits = [
  { place: 'Lənkəran', author: 'Aliyev1', source: `${commons}Lankon,_Kaspi_d%C9%99nizi_sahili.jpg`, license: 'CC BY-SA 3.0', licenseUrl: `${license}by-sa/3.0/` },
  { place: 'Şuşa', author: 'Vugar Amrullayev', source: `${commons}Fortress_of_Shusha.jpg`, license: 'CC BY-SA 4.0', licenseUrl: `${license}by-sa/4.0/` },
  { place: 'İsmayıllı', author: 'Emin Bashirov', source: `${commons}Ismailli_Azerbaijan_00.jpg`, license: 'CC BY-SA 3.0', licenseUrl: `${license}by-sa/3.0/` },
  { place: 'Qax', author: 'NorthernCaucasusStud…', source: `${commons}ILiSU_Village_-_iLiSU_kendi_sekilleri_2_-_panoramio.jpg`, license: 'CC BY 3.0', licenseUrl: `${license}by/3.0/` },
  { place: 'Quba', author: 'Grandmaster', source: `${commons}Khinaliqmountain.JPG`, license: 'CC BY 2.5', licenseUrl: `${license}by/2.5/` },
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
