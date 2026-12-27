import { ApiError } from '../../lib/api/client';
import type { Pharmacy, Session, UserRole } from './types';

// 서버 세션 응답({ user, pharmacies, pharmacy }) 확인. 형식이 다르면 로그인된 것으로 보지 않고 서버 오류로 다룬다.

/** 서버가 주는 역할. 운영자(operator)는 아직 서버에 없다. */
const roles: readonly UserRole[] = ['manager', 'pharmacist'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function invalid(): never { throw new ApiError('server', null); }

function text(value: unknown): string { return typeof value === 'string' ? value : invalid(); }

function toPharmacy(value: unknown): Pharmacy {
  return isRecord(value) ? { id: text(value.id), name: text(value.name) } : invalid();
}

export function toSession(value: unknown): Session {
  if (!isRecord(value) || !isRecord(value.user) || !Array.isArray(value.pharmacies)) return invalid();
  const { user } = value;
  return {
    user: {
      id: text(user.id),
      name: text(user.name),
      email: text(user.email),
      role: roles.find(role => role === user.role) ?? invalid(),
    },
    pharmacies: value.pharmacies.map(toPharmacy),
    pharmacy: value.pharmacy === null ? null : toPharmacy(value.pharmacy),
  };
}
