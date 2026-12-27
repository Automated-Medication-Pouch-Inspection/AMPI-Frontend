import { ApiError } from './client';

// 서버 응답의 형식 확인. 약속과 다르면 값을 추측하지 않고 invalid-response 오류로 끝낸다.

export function invalid(): never { throw new ApiError('invalid-response', null); }

export function record(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : invalid();
}

export function text(value: unknown): string { return typeof value === 'string' ? value : invalid(); }

export function flag(value: unknown): boolean { return typeof value === 'boolean' ? value : invalid(); }

/** 건수·수량·순번. 0 이상의 정수만 받는다. */
export function count(value: unknown): number { return Number.isSafeInteger(value) && (value as number) >= 0 ? value as number : invalid(); }

/** 시각. 서버는 소수 자릿수가 일정하지 않은 UTC로 보내므로, 글자로 비교해도 순서가 맞게 한 형식으로 맞춘다. */
export function time(value: unknown): string {
  const date = new Date(text(value));
  return Number.isNaN(date.getTime()) ? invalid() : date.toISOString();
}

export function oneOf<T extends string>(allowed: readonly T[], value: unknown): T {
  return allowed.find(item => item === value) ?? invalid();
}

export function list<T>(value: unknown, item: (value: unknown) => T): T[] {
  return Array.isArray(value) ? value.map(item) : invalid();
}

/** null을 허용하는 값. 항목이 아예 없으면(undefined) 형식 오류다. */
export function nullable<T>(value: unknown, item: (value: unknown) => T): T | null {
  return value === null ? null : item(value);
}
