const dateTime = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'short', timeStyle: 'medium', timeZone: 'Asia/Seoul' });
const time = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });
const shortTime = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });

const day = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' });
/** 날짜만(예: 2026. 10. 15.). YYYY-MM-DD는 한국 날짜로 본다. */
export function formatDay(value: string) { return day.format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+09:00` : value)); }
export function formatDate(value: string) { return dateTime.format(new Date(value)); }
export function formatTime(value: string | Date) { return time.format(new Date(value)); }
export function formatShortTime(value: string | Date) { return shortTime.format(new Date(value)); }
