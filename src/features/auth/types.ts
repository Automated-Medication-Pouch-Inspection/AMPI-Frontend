// 인증·약국 선택(S-01·S-01R·S-02, V1-101~104) 계약 가정. 서버팀 확정 전 임시값이다(회의 안건 18~).

/** 역할. 명세는 '약사'만 정의하고 V1-106·108에 '관리약사'가 나온다(팀 결정 2). */
export type UserRole = 'manager' | 'pharmacist';

/**
 * 세션의 역할. 운영자는 약국에 소속되지 않고 여러 약국의 장비를 보는 계정이다(팀 결정 3).
 * 임시값(회의 안건 45): 약사와 같은 로그인 화면을 쓰고 서버가 역할을 정한다. 약국 계정 관리(S-09)에서는 줄 수 없다.
 */
export type SessionRole = UserRole | 'operator';

export interface SessionUser {
  id: string;
  /** 판정자 표시에 쓰는 이름. 판정 기록(judgedBy)과 같은 값이다. */
  name: string;
  email: string;
  role: SessionRole;
}

export interface Pharmacy {
  id: string;
  name: string;
}

/**
 * 로그인 세션(GET /auth/session 가정). 토큰은 응답에 없다.
 * 서버가 httpOnly 쿠키로 세션을 유지한다고 가정한다(저장 방식은 서버팀 결정).
 */
export interface Session {
  user: SessionUser;
  /** 소속 약국. 두 곳 이상이면 로그인 후 S-02에서 고른다(V1-104). */
  pharmacies: Pharmacy[];
  /** 지금 선택한 약국. 아직 고르지 않았거나 운영자면 null. 서버는 이 약국 데이터만 돌려준다(V1-101). */
  pharmacy: Pharmacy | null;
}

export interface Credentials {
  email: string;
  password: string;
}

/** 로그인 화면으로 보낸 이유. 로그인 화면 안내 문구를 고른다. */
export type SignOutReason = 'logged-out' | 'idle' | 'expired' | 'password-changed' | 'invite-accepted';
