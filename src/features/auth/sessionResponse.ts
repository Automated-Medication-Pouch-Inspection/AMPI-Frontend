import { list, nullable, oneOf, record, text } from '../../lib/api/parse';
import type { Pharmacy, Session, UserRole } from './types';

// 서버 세션 응답({ user, pharmacies, pharmacy }) 확인. 형식이 다르면 로그인된 것으로 보지 않고 오류로 다룬다.

/** 서버가 주는 역할. 운영자(operator)는 아직 서버에 없다. */
const roles: readonly UserRole[] = ['manager', 'pharmacist'];

function toPharmacy(value: unknown): Pharmacy {
  const pharmacy = record(value);
  return { id: text(pharmacy.id), name: text(pharmacy.name) };
}

export function toSession(value: unknown): Session {
  const session = record(value);
  const user = record(session.user);
  return {
    user: { id: text(user.id), name: text(user.name), email: text(user.email), role: oneOf(roles, user.role) },
    pharmacies: list(session.pharmacies, toPharmacy),
    pharmacy: nullable(session.pharmacy, toPharmacy),
  };
}
