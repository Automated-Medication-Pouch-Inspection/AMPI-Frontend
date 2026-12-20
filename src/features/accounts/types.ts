import type { UserRole } from '../auth/types';

// 계정 관리(S-09, V1-105~108) 계약 가정. 서버팀 확정 전 임시값이다(회의 안건 26~).

/** 계정 상태(V1-105). 대기 = 초대를 보냈고 아직 비밀번호를 정하지 않음. */
export type AccountStatus = 'active' | 'invited' | 'inactive';

/** 선택한 약국의 계정 한 줄(GET /accounts 가정). 초대 대기도 같은 목록에 들어온다. */
export interface Account {
  /** 계정 ID. 초대 대기면 초대 ID. */
  id: string;
  /** 초대 대기는 아직 이름이 없다(초대받은 사람이 수락할 때 넣는다). */
  name: string | null;
  email: string;
  /** 이 약국에서의 역할. 역할은 약국마다 따로다(회의 안건 27). */
  role: UserRole;
  status: AccountStatus;
  /** 초대 대기만: 링크 만료 시각(ISO). 지났으면 다시 보내야 한다. */
  inviteExpiresAt?: string;
}

export interface InviteInput {
  email: string;
  role: UserRole;
}

/** 초대 링크를 열었을 때 보여 줄 정보(GET /invitations/:token 가정). */
export interface Invitation {
  email: string;
  role: UserRole;
  pharmacyName: string;
}

export interface AcceptInviteInput {
  name: string;
  password: string;
}

/** 409 응답의 이유. 화면은 이유별 문구를 고른다. */
export type AccountConflictReason = 'exists' | 'already-invited' | 'last-manager' | 'self';
