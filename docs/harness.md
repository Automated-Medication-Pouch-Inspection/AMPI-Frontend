# 프론트엔드 하네스

개발 단계가 끝날 때마다 같은 방법으로 화면을 검증하기 위한 묶음입니다. 자동 검사와 Claude Code 스킬 검토, 두 부분으로 나뉩니다.

## 1. 자동 검사

| 순서 | 명령 | 확인하는 것 |
|---|---|---|
| 1 | `npm run typecheck` | 타입 오류 |
| 2 | `npm run lint` | 코드 규칙 |
| 3 | `npm run build` | 배포 빌드(antd 500 kB 청크 경고는 알려진 항목) |
| 4 | `npm run test:e2e` | 화면 흐름(Playwright)과 접근성(axe) |

`npm run test:e2e`는 개발 서버(5173 포트)를 직접 띄웁니다. 이미 떠 있으면 그 서버를 씁니다. 결과 보고서는 `npx playwright show-report`로 열 수 있습니다. 화면을 보면서 돌리려면 `npm run test:e2e:ui`를 씁니다.

### PR 자동 검사(CI)

PR을 올리거나 `main`·`develop`에 병합되면 GitHub Actions(`.github/workflows/ci.yml`)가 위 네 명령을 Node 22, 한국 시간대로 실행합니다. e2e가 실패하면 Actions 실행 화면의 `playwright-report` 파일(7일 보관)에서 화면과 trace를 볼 수 있습니다.

### 처음 한 번

```sh
npm install
npx playwright install chromium
```

`npx playwright install`이 어려운 환경에서는 `PW_CHROMIUM_PATH`에 기존 Chromium 실행 파일 경로를 넣고 실행합니다. 버전이 달라도 대부분 동작합니다.

### 파일

| 파일 | 내용 |
|---|---|
| `playwright.config.ts` | 개발 서버 실행(가상 데이터 5173, 서버 모드 5183), PC 1440 폭 프로젝트 |
| `e2e/fixtures.ts` | 공용 도우미(로딩 대기, antd Select 고르기, 개발용 시연 설정), 모든 테스트의 콘솔 오류 검사, 로그인 세션 미리 넣기(`signedIn`) |
| `e2e/history.spec.ts` | S-05 검수 이력 시나리오 |
| `e2e/judgment-archive.spec.ts` | 이력에서 연 지난 기록 상세 |
| `e2e/live-judgment.spec.ts` | 1단계 실시간 검수 → 판정 회귀 |
| `e2e/device-alerts.spec.ts` | 3단계 장비·장애 상태와 이상 알림(가상 실시간 이벤트를 개발용 패널로 조작) |
| `e2e/anomaly-rules.spec.ts` | 서버 연결 2단계 이상 판단 규칙(D-021): 기준을 배우는 중은 알림·미확인 0건, 뒤늦게 이상으로 바뀌면 알림·미확인 1건, 같은 이벤트·판정 전 내용이 다시 와도 중복 알림 없음, 기준 미확정 문구, 1440·768·390 폭 |
| `e2e/rejudgment.spec.ts` | 4-1단계 재판정·판정 기록, 동시 판정 충돌, 다른 약사 판정 실시간 반영, 권한 없음(403) |
| `e2e/auth.spec.ts` | 4-2단계 로그인·비밀번호 재설정·약국 선택·사용자 메뉴·로그아웃, 401 재로그인·403 안내, 자동 로그아웃, 로그인한 뒤 뒤로 가기(로그인 화면과 30초 안내, 계속 사용, 다음 사람의 로그인) |
| `e2e/accounts.spec.ts` | 4-3단계 계정 관리(S-09): 목록, 초대·재전송·취소·만료, 초대 수락 후 로그인, 역할 변경·마지막 관리약사, 비활성화·다시 활성화, 비활성 계정 로그인, 약사 403 |
| `e2e/devices.spec.ts` | 4-4단계 장비 상태(S-06): 탭 진입, 장비 추가 비활성, 끊김·복구·주의·연결 대기, 마스킹 경고, 마지막 촬영 갱신, 상세·이력 이동, 장비 정보 요청 실패, 없는 장비, 약사 조회 |
| `e2e/stats.spec.ts` | 5-2단계 통계(S-11): 상단 탭 진입, 일·주·월 전환과 주소 복원(새로고침·뒤로 가기), 잘못된 날짜 정리, 판정 후 오검출 비율 반영, 0건 기간, 불러오기 실패·오프라인, CSV(BOM·열·메모 제외)·PDF 내려받기와 실패 후 다시 시도 |
| `e2e/settings.spec.ts` | 5-1단계 설정(S-10·S-12): 사용자 메뉴 진입·복귀, 알림음·팝업 켜고 끄기(다른 탭 반영, 미저장 판정 확인), 보관 기간 읽기 전용·실패, 마스킹 실시간 상태, 요금제·장비 수·만료 안내, 약사 403 |
| `e2e/admin.spec.ts` | 6단계 운영자 콘솔(S-13): 운영자 로그인·이동, 약사·관리약사 403, 전체 장비 현황과 필터(주소 복원), 원격 점검 읽기 전용, 비활성 기능 안내, 새로고침 반영·실패·오프라인, 세션 만료 뒤 복귀 |
| `e2e/topbar.spec.ts` | 상단바: AMPI로 처음 화면 가기(뒤로 가기·이미 그 화면·미저장 판정·키보드·누르는 높이), 미확인 배지로 미확인 목록 바로 가기(다른 화면·실시간 검수·미저장 판정·0건), 알림음 켜짐·꺼짐 색 구분과 대비 |
| `e2e/live-layout.spec.ts` | S-03 배치: PC 첫 화면에 미확인 목록과 첫 확인 버튼, 왼쪽 목록·오른쪽 최신 촬영과 최근 판정, 키보드 순서, 사진 높이, 버튼 크기와 가로 넘침. 고른 장비 기억(다른 화면·새로고침 유지, 다른 약사는 첫 장비) |
| `e2e/time-format.spec.ts` | 시각 표기: 같은 약포지의 시각이 화면마다 같은지, 오전·오후 표기가 섞이지 않는지 |
| `e2e/screen-start.spec.ts` | 화면 이동 공통: 새 화면은 맨 위·제목 포커스에서 시작, 저장 안내 보임, 뒤로 가기·새로고침은 보던 위치 복원, 이력 쪽 넘김은 위치 유지 |
| `e2e/word-wrap.spec.ts` | 낱말 단위 줄바꿈: 모든 화면과 주요 창에서 한글 낱말 가운데가 끊기지 않는지, 긴 글자가 칸을 넘치지 않는지 |
| `e2e/server-mode.spec.ts` | 서버 모드(D-020): 로그인·새로고침 복원·약국 선택·로그아웃과 실패 안내, 탭 두 개가 로그인을 함께 쓸 때(자동 로그아웃·만료·약국 변경·다른 사람의 로그인), 뒤로 가기로 로그인 화면에 나왔을 때(30초 뒤 서버 로그아웃, 다른 탭 사용, 탭 닫기), 로그인·약국 선택의 답이 늦게 올 때(로그아웃·다른 사람의 로그인·뒤로 가기), 연결 전 화면의 안내, 1440·768·390 폭의 가로 넘침과 접근성. 백엔드 응답을 흉내 내므로 실제 서버 확인을 대신하지 않음 |
| `e2e/server-live.spec.ts` | 서버 모드 실시간 검수(D-022): 스냅샷·이벤트 반영, 뒤늦은 이상 알림 1건, 끊김·복구, 409·hasMore·중복·형식 오류, 약국 변경과 늦은 응답, 로그인 만료, 이미지 차단과 다시 받기, 더 불러온 미확인 유지와 알림, 1440·768·390 폭 |
| `e2e/server-judgment.spec.ts` | 서버 모드 판정·이력(D-023): 저장 뒤 건수·목록·알림, 중복 전송, 동시 판정, 저장 실패 원인별 안내, 답을 받지 못한 저장, 저장 중 약국 변경·로그아웃·로그인 화면으로 뒤로 가기 막기, 다른 탭의 약국 변경과 늦은 응답, 카메라별 이미지 차단과 복구, 직후 약포지, 이력 조건·쪽·복원·실패, 1440·768·390 폭 |
| `e2e/a11y.spec.ts` | 화면 상태별 axe 검사(WCAG 2.2 AA + best-practice) |

`server-`로 시작하는 세 파일을 뺀 모든 테스트는 가상 데이터 기준입니다. 4-2단계부터 업무 화면은 로그인이 필요하므로, `fixtures.ts`가 테스트마다 김약사·메디약국 세션을 가상 인증 서버에 한 번 넣어 둡니다. 로그인 화면을 시험할 때는 `test.use({ signedIn: false })`를 씁니다. 새로고침하면 개발용 시연 설정이 초기화되므로, 설정을 켠 뒤에는 앱 안에서 이동합니다(`softNavigate`).

### 접근성 검사의 알려진 항목

`e2e/a11y.spec.ts`의 `KNOWN`에 적힌 항목만 통과시키고, 새로 생긴 위반은 실패로 봅니다.

| 규칙 | 대상 | 이유 |
|---|---|---|
| color-contrast | 비활성 Select | 비활성 컨트롤은 WCAG 대비 기준 예외 |
| color-contrast | 열린 Select의 선택값 | antd가 드롭다운이 열린 동안 흐리게 그림 |
| aria-allowed-attr, region | antd 드롭다운 | 라이브러리 내부 마크업 |

알려진 항목을 고치면 `KNOWN`에서도 지웁니다.

모달이 나타나거나 사라지는 애니메이션 중에는 색 대비와 대상 크기를 잘못 재므로, 검사 전에 antd 애니메이션 클래스가 없어질 때까지 기다립니다.

### 새 화면을 추가할 때

- 화면마다 `e2e/<화면>.spec.ts`를 만들고, 완료 조건(계획 문서)을 테스트 이름으로 옮깁니다.
- 주요 상태(기본, 빈 결과, 실패, 비활성)를 `a11y.spec.ts`의 `states`에 추가합니다.
- 태블릿·모바일 화면을 만들 때 `playwright.config.ts`에 프로젝트를 추가합니다.

## 2. Claude Code 스킬 검토

자동 검사가 잡지 못하는 부분을 Claude Code 스킬로 검토합니다. 결과는 PR 코멘트로 남깁니다.

| 스킬 | 출처 | 검토 내용 |
|---|---|---|
| `/code-review` | Claude Code 내장 | 변경분의 버그와 규칙 위반 |
| `web-design-guidelines` | [vercel-labs/agent-skills](https://skills.sh/vercel-labs/agent-skills/web-design-guidelines) | 웹 인터페이스 규칙(포커스, 폼, 문구, 상태 표시) |
| `accessibility` | [addyosmani/web-quality-skills](https://skills.sh/addyosmani/web-quality-skills/accessibility) | WCAG 2.2 수동 감사(키보드, 화면 읽기 프로그램) |
| `vercel-react-best-practices` | vercel-labs/agent-skills | 재렌더링, 번들 크기. Next.js 전용 규칙(RSC 등)은 이 프로젝트에 해당하지 않는다 |

설치(사용자 전역):

```sh
npx skills add vercel-labs/agent-skills@web-design-guidelines -g -y -a claude-code
npx skills add vercel-labs/agent-skills@vercel-react-best-practices -g -y -a claude-code
npx skills add addyosmani/web-quality-skills@accessibility -g -y -a claude-code
```

## 단계가 끝날 때 순서

1. 자동 검사 1~4를 통과시킨다.
2. 이번 단계 변경분에 `/code-review`를 돌린다.
3. 바뀐 화면 파일에 `web-design-guidelines`와 `accessibility` 검토를 돌린다. 성능이 걸리는 변경이면 `vercel-react-best-practices` 검토도 돌린다.
4. 고친 것과 남긴 것(팀 결정이 필요한 것 포함)을 PR 코멘트로 남긴다.
