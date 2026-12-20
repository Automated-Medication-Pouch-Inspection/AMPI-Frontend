# Medilux Frontend

약품 검수 B2B 웹앱을 위한 **프런트엔드 전용 개발 시작 프로젝트**입니다.
React + TypeScript + Vite + React Router + Ant Design을 사용합니다.
서버·데이터베이스·AI 모델·장비 제어 코드는 포함하지 않습니다.

## 진행 상황 (2026-12-02 기준)

| 단계 | 내용 | 상태 |
| --- | --- | --- |
| 준비 | 프로젝트 뼈대, 가상 검수 목록·상세 | 완료 |
| 준비 | S-03·S-04·S-05 화면 흐름·상태 규칙·패키지 계획 | 완료 → [계획 문서](docs/plan-s03-s05.md) |
| 준비 | 1단계 착수 전 팀 결정 4건(검수 ID, 저장 버튼, 저장 후 복귀, 직접 접속 복귀) | 확정 → [결정 기록](docs/decisions.md) D-001~D-004 |
| 1단계 | 가상 데이터로 S-03 미확인 건 선택 → S-04 판정 저장 → 이전 화면 복귀 → 미확인 건수 갱신 | PR 검토 중(`feat/step1-live-judgment`) |
| 2단계 | S-05 검수 이력 필터·페이지·URL 복원 | PR 검토 중(`feat/step2-history`) |
| 3단계 | 장비·장애 상태(상단 요약, 구성 요소, 끊김·복구 안내, 세션 상태), 이상 알림·알림음, 가상 실시간 이벤트 | PR 준비(`feat/step3-device-alerts`). 팀 결정 12·17·18은 임시값 |
| 4-1단계 | S-04 재판정(V1-410)·판정 기록 보존, 동시 판정 충돌(409·version, 먼저 저장된 판정 우선) | PR 준비(`feat/step4-1-rejudgment`). 회의 안건 1·14~17은 임시값 |
| 4-2단계 | 로그인(S-01)·비밀번호 재설정(S-01R)·약국 선택(S-02), 자동 로그아웃, 상단바 약국명·사용자 메뉴·로그아웃, 401 재로그인·403 안내 | PR 준비(`feat/step4-2-auth`). 회의 안건 18~25는 임시값 |
| 4-3단계 | 계정 관리(S-09): 계정 목록, 이메일 초대·재전송·취소·초대 수락, 역할 지정, 비활성화(삭제 대신, 마지막 관리약사 보호) | PR 준비(`feat/step4-3-accounts`). 회의 안건 26~31은 임시값 |
| 4-4단계 | 장비 상태(S-06): 장비 목록·상세(구성 요소 상태, 마지막 촬영, 버전, 마스킹 경고), 상단 탭 활성화. 장비 추가는 비활성 | PR 준비(`feat/step4-4-devices`). 회의 안건 32~36은 임시값 |
| 5단계 이후 | 설정·통계, 운영자 콘솔 | 서버 계약·팀 결정 후 |

모든 단계는 가상 데이터로만 동작합니다. 실제 서버·장비·AI 연동은 하지 않았습니다.

## 처음 합류했다면 이 순서로 읽기

1. 이 README: 실행 방법과 진행 상황
2. [docs/frontend-guide.md](docs/frontend-guide.md): 코드 작성 기준
3. [docs/decisions.md](docs/decisions.md): 확정·예정 결정과 이유(D-001~D-010)
4. [docs/plan-s03-s05.md](docs/plan-s03-s05.md): 화면별 점검표, 진입·복귀 경로, 상태표, 파일 계획, 1단계 완료 조건
5. [SaaS_command1.md](SaaS_command1.md): UI 리뷰 체크리스트(접근성·포커스·폼·URL 상태)

결정을 바꿀 때는 `docs/decisions.md`의 기존 항목을 지우지 않고 새 항목을 추가합니다.

## 근거 자료

- 기능 기준: 「MEDILUX 자동포장약검수팀 기능명세서 V1」의 기능 ID(V1-xxx)
- 디자인: Figma 「MEDILUX · 약포장 검수 UI·UX v1」, 「약포장검수_와이어프레임-초안」
- 디자인·명세가 서로 다를 때의 차이와 구현 영향은 계획 문서 §1에 정리했습니다.

## 실행

Node.js 22.12 이상 권장.

```sh
npm install
npm run dev
```

`npm run build`: 타입 검사 후 배포 파일 생성, `npm run preview`: 빌드 결과 확인.
`npm run lint`: 코드 규칙 검사, `npm run typecheck`: 타입 검사.
`npm run test:e2e`: 화면 흐름·접근성 자동 검사(처음 한 번 `npx playwright install chromium`). 자세한 내용은 [docs/harness.md](docs/harness.md).
잠금 파일이 있는 상태에서 동일한 의존성을 설치하려면 `npm ci`를 사용합니다.

## 작업 방식

- GitHub 저장소에 처음 올리는 한 번만 `main`에 직접 push합니다. 그 이후로는 `main`에 직접 올리지 않고 작업 브랜치를 만든 뒤 PR로 합칩니다.
- PR을 올리기 전에 `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test:e2e`를 통과시킵니다. 단계가 끝나면 [하네스](docs/harness.md) 순서대로 검토합니다. PR에서는 같은 검사가 GitHub Actions(CI, D-009)로 다시 돌아갑니다.
- 화면 동작을 바꾸면 PR 설명에 관련 화면 ID(S-xx)와 기능 ID(V1-xxx), 브라우저에서 확인한 시나리오를 적습니다.
- 가상 데이터로 확인한 결과와 실제 서버·장비 연동 결과를 구분해 적습니다.

### 브랜치와 PR (D-011)

`main`·`develop` 두 브랜치를 상시 두고, 작업 브랜치는 `develop`에서 만들어 `develop`으로 PR을 올립니다.

| 브랜치 | 용도 | 만드는 곳 → 합치는 곳 |
| --- | --- | --- |
| `main` | 시연·배포 버전. 직접 push하지 않음 | `develop`에서 시연·배포 시점에만 병합하고 버전 태그(예: `v0.1-demo`)를 붙임 |
| `develop` | 개발 기준. 직접 push하지 않음 | 작업 브랜치 PR을 병합 |
| `종류/짧은-설명` | 작업 하나 | `develop` → `develop` |
| `fix/짧은-설명`(긴급) | 시연 버전의 급한 버그 | `main` → `main`과 `develop` 둘 다 |

- 작업 브랜치 이름은 `종류/짧은-설명`입니다. 종류는 `feat`(기능), `fix`(버그), `refactor`(동작 그대로 구조 정리), `docs`(문서), `test`(테스트), `chore`(설정·의존성)입니다. 예: `feat/step5-settings`, `fix/history-page-reset`.
- 개발 단계 하나 = 기능 단위 PR 하나입니다. 단계가 크면 4단계처럼 하위 단계로 나누고, 하위 단계마다 PR을 하나씩 올립니다.
- PR은 `develop`을 base로 올리고, 준비된 것부터 병합합니다. 앞 PR의 코드가 꼭 필요할 때만 앞 PR 브랜치 위에 쌓고, 쌓는 PR은 최대 2~3개로 둡니다. 쌓인 PR은 아래(`develop`에 가까운 것)부터 병합합니다.
- 작업 브랜치는 원격에 push합니다. 진행 상황을 브랜치와 PR로 볼 수 있게 하기 위해서입니다.
- 병합은 **Create a merge commit**으로 합니다. 쌓인 PR이 모두 정리될 때까지 Squash·Rebase 병합은 쓰지 않습니다.
- 병합하면 작업 브랜치는 자동으로 지워집니다. 쌓인 다음 PR의 base는 GitHub이 `develop`으로 바꿉니다.
- 병합하려면 CI(D-009)의 검사 두 개를 통과해야 합니다. 리뷰 승인은 필수가 아닙니다(2026-12-20 변경, D-011).
- release 브랜치는 두지 않습니다. 실제 배포와 QA 단계가 생기면 다시 정합니다.

## 파일 구조

```text
src/
  app/                 # 라우팅·앱 화면 연결
  assets/              # 코드에서 불러오는 이미지·아이콘
  components/          # 공통 UI·레이아웃·입력 칸(form)
  constants/           # 공통 메뉴·상수
  contexts/            # 앱 전역 Provider
  features/
    auth/              # 로그인·재설정·약국 선택·세션(S-01·S-01R·S-02)
    accounts/          # 계정 관리·초대 수락(S-09)
    inspections/       # 검수 기능: pages·components·api·types
  hooks/               # 공통 React 훅
  lib/api/             # 공통 API 클라이언트
  mocks/               # 개발용 가상 데이터
  styles/              # 공통 CSS·디자인 토큰
  types/               # 공통 데이터 타입
  utils/               # 표시 형식 등 공통 함수
public/                # 공개 정적 파일
```

새로운 약품·장비·이력 화면은 필요할 때 `features/medications`, `features/devices`, `features/history`로 추가합니다. 쓰지 않는 상태관리 라이브러리나 비어 있는 업무 모듈은 먼저 추가하지 않았습니다.

## 현재 화면

- `/login`: S-01 로그인. 로그인하지 않고 다른 주소를 열면 여기로 오고, 로그인하면 원래 주소로 돌아갑니다
- `/password-reset`, `/password-reset/new?token=…`: S-01R 비밀번호 재설정 요청·새 비밀번호 설정
- `/select-pharmacy`: S-02 약국 선택(소속 약국이 두 곳 이상일 때, 사용자 메뉴 "약국 변경")
- `/`: `/live`로 이동
- `/live`: S-03 실시간 검수(장비 카드·구성 요소·세션 상태, 최신 촬영, 최근 판정, 미확인 목록)
- `/inspections/:id`: S-04 약포지 판정과 재판정(`/inspections/DEMO-001` 유지). 판정된 건은 "판정 변경"으로 다시 판정하고, 이전 판정은 "판정 기록"에 남습니다
- `/history`: S-05 검수 이력
- 전 화면 공통: 상단 약국명·장비 요약·알림음·미확인 배지·사용자 메뉴(로그아웃), 자동 로그아웃 경고·로그인 만료 창, 브라우저 끊김 배너(화면 맨 위), 장비 끊김·복구 안내(본문 위), 이상 알림(오른쪽 아래)
- 없는 주소·검수 ID: 안내 화면

개발 모드 시연 계정은 `kim@medilux.test`(약국 2곳), `choi@medilux.test`(약국 1곳)이고 비밀번호는 `medilux123`입니다(가상 인증 서버 `src/mocks/mockAuth.ts`의 테스트 값). 로그인 화면 아래 "개발용 시연 설정"에 가상 메일함(재설정 링크)이 있습니다.

개발 모드에서는 화면 아래 "개발용 시연 설정"으로 저장 실패, 조회 지연, 장비 구성 요소·세션·마스킹 상태, 새 촬영, 동시 판정(다른 약사가 먼저 저장), 재판정 권한 없음(403), 서버 세션 만료(401), 약국 접근 권한 없음(403), 짧은 자동 로그아웃 시간, 계정 요청 실패, 초대 링크 만료를 재현합니다. 가상 메일함에서 재설정·초대 링크를 열 수 있습니다. 실시간 이벤트는 `src/mocks/mockRealtime.ts`가 만들고, 실제 연결로 바꿀 곳은 `src/features/inspections/realtime.ts` 하나입니다.

모든 데이터는 시연 전용입니다. 이미지·분석 결과·결과 저장은 구현되지 않았고, 인증은 가상 서버로만 동작합니다(실제 연결은 `src/features/auth/api.ts`, 계정 관리는 `src/features/accounts/api.ts`에서 바꿉니다). 두 약국은 같은 가상 검수 데이터를 씁니다.
실제 서버 연결은 `src/features/inspections/api.ts`에서 시작합니다. API 응답의 런타임 검증은 실제 연동 시 추가해야 합니다. 권한은 서버가 검사하고 화면은 401·403을 안내만 합니다. `VITE_` 환경 변수에는 비밀키를 넣지 마세요.
