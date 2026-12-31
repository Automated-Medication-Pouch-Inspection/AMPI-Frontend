import { serverMode } from '../lib/api/mode';

const time = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });
const shortTime = new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' });

const day = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'medium', timeZone: 'Asia/Seoul' });
const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' });
/** 한국 날짜(YYYY-MM-DD). 같은 날인지 비교할 때 쓴다. */
export function koreanDay(value: string | Date) { return isoDay.format(new Date(value)); }

/** 날짜만(예: 2026. 10. 15.). YYYY-MM-DD는 한국 날짜로 본다. */
export function formatDay(value: string) { return day.format(new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00+09:00` : value)); }
/** 날짜와 시각(예: 2026. 10. 15. 14:32:02). 같은 약포지를 화면끼리 맞춰 볼 수 있게 formatTime과 같은 24시간제로 쓴다. */
export function formatDate(value: string) { return `${formatDay(value)} ${formatTime(value)}`; }
/**
 * 오늘(한국 날짜)이면 시각만, 아니면 날짜까지. 지난 촬영이나 며칠째 끊긴 장비가 오늘 일로 보이지 않게 한다.
 * 가상 데이터는 정해진 날짜의 하루치라 항상 시각만 적는다.
 */
export function formatRecent(value: string) { return !serverMode || formatDay(value) === formatDay(new Date().toISOString()) ? formatTime(value) : formatDate(value); }
export function formatTime(value: string | Date) { return time.format(new Date(value)); }
export function formatShortTime(value: string | Date) { return shortTime.format(new Date(value)); }
