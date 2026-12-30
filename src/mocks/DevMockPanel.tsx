import { Button, Checkbox, InputNumber } from 'antd';
import { useMatch } from 'react-router-dom';
import { useSyncExternalStore } from 'react';
import { setDevOptions } from './mockStore';
import { MockMailLink } from './DevAuthPanel';
import { expireMockInvites } from './mockAccounts';
import { getMockAdminFail, setMockAdminFail, subscribeMockAdmin } from './mockAdmin';
import { getMockDevicesFail, setMockDevicesFail, subscribeMockDevices } from './mockDevices';
import { DEMO_EXPIRES_ON, getSettingsDevOptions, setSettingsDevOptions, subscribeMockSettings } from './mockSettings';
import { getStatsDevOptions, setStatsDevOptions, subscribeMockStats } from './mockStats';
import { expireMockSession, getMockAuthSnapshot, setAuthDevOptions, subscribeMockAuth } from './mockAuth';
import { getIdleConfig, setIdleConfig, subscribeIdleConfig } from '../features/auth/idleConfig';
import { captureOnDevice, confirmLearning, endWithoutPattern, judgeAsOtherPharmacist, resendLastUpdate, setAutoCapture, setComponentStatus, setDeviceMasking, setEventDelay, setSessionStatus, startLearning, useMockServer } from './mockRealtime';
import { useInspectionStore } from '../features/inspections/useInspectionStore';
import { useAlerts } from '../features/alerts/alertStore';
import { componentLabels, componentStatusLabels, sessionStatusLabels } from '../features/inspections/constants';
import type { ComponentStatus, DeviceComponent, SessionStatus } from '../features/inspections/types';

const deviceIds = [['device-1', '1호기'], ['device-2', '2호기']] as const;
const componentKeys: DeviceComponent[] = ['camera', 'edge', 'server'];

// 개발 전용 패널(계획 §8 "지연과 실패 주입"). 빌드 결과물에는 포함되지 않는다(import.meta.env.DEV).
// 실시간 항목은 가상 서버(mockRealtime)의 값을 바꾸고 이벤트를 보낸다. 화면에는 이벤트 지연 뒤에 반영된다.
export function DevMockPanel() {
  const { dev, saveRequestCount, realtime } = useInspectionStore();
  const server = useMockServer();
  const { soundPlays } = useAlerts();
  const d2 = server.devices['device-2'];
  const openedId = useMatch('/inspections/:id')?.params.id;
  const idle = useSyncExternalStore(subscribeIdleConfig, getIdleConfig, getIdleConfig);
  const auth = useSyncExternalStore(subscribeMockAuth, getMockAuthSnapshot, getMockAuthSnapshot);
  const failDevices = useSyncExternalStore(subscribeMockDevices, getMockDevicesFail, getMockDevicesFail);
  const failAdmin = useSyncExternalStore(subscribeMockAdmin, getMockAdminFail, getMockAdminFail);
  const settings = useSyncExternalStore(subscribeMockSettings, getSettingsDevOptions, getSettingsDevOptions);
  const stats = useSyncExternalStore(subscribeMockStats, getStatsDevOptions, getStatsDevOptions);
  return (
    <details className="dev-panel">
      <summary>개발용 시연 설정</summary>
      <div className="dev-panel-body">
        <label className="dev-row">
          저장 지연(ms)
          <InputNumber min={0} max={10000} step={100} value={dev.saveDelayMs} onChange={value => setDevOptions({ saveDelayMs: value ?? 0 })} aria-label="저장 지연(밀리초)" />
        </label>
        <Checkbox checked={dev.failSave} onChange={event => setDevOptions({ failSave: event.target.checked })}>판정 저장을 서버 오류로 실패시키기</Checkbox>
        <Checkbox checked={d2.components.server === 'disconnected'} onChange={event => setComponentStatus('device-2', 'server', event.target.checked ? 'disconnected' : 'ok')}>2호기 장비 오프라인</Checkbox>
        <Checkbox checked={d2.masking === 'failed'} onChange={event => setDeviceMasking('device-2', event.target.checked ? 'failed' : 'ok')}>2호기 장비 마스킹 실패</Checkbox>
        <label className="dev-row">
          이력 조회 지연(ms)
          <InputNumber min={0} max={10000} step={100} value={dev.historyDelayMs} onChange={value => setDevOptions({ historyDelayMs: value ?? 0 })} aria-label="이력 조회 지연(밀리초)" />
        </label>
        <Checkbox checked={dev.failHistory} onChange={event => setDevOptions({ failHistory: event.target.checked })}>이력 조회를 서버 오류로 실패시키기</Checkbox>
        <p className="muted" data-testid="save-request-count">서버에 도달한 저장 요청 {saveRequestCount}회</p>

        <h3 className="dev-subtitle">판정 충돌·권한(가상)</h3>
        <Checkbox checked={dev.raceNextSave} onChange={event => setDevOptions({ raceNextSave: event.target.checked })}>다음 저장 직전에 박약사가 먼저 판정(동시 저장)</Checkbox>
        <Checkbox checked={dev.loseNextSaveResponse} onChange={event => setDevOptions({ loseNextSaveResponse: event.target.checked })}>다음 저장은 서버에 반영하고 응답만 끊기(네트워크 오류)</Checkbox>
        <Checkbox checked={dev.forbidRejudge} onChange={event => setDevOptions({ forbidRejudge: event.target.checked })}>재판정을 권한 없음(403)으로 거부</Checkbox>
        <div className="dev-row wrap">
          <Button size="small" disabled={!openedId} onClick={() => openedId && judgeAsOtherPharmacist(openedId)}>열린 약포지를 박약사가 판정(실시간)</Button>
          {!openedId && <span className="muted small">약포지 판정 화면에서 사용할 수 있습니다.</span>}
        </div>

        <h3 className="dev-subtitle">인증(가상)</h3>
        <div className="dev-row wrap">
          <Button size="small" onClick={expireMockSession}>서버 세션 만료(다음 요청부터 401)</Button>
        </div>
        <Checkbox checked={auth.dev.forbidPharmacy} onChange={event => setAuthDevOptions({ forbidPharmacy: event.target.checked })}>약국 선택을 권한 없음(403)으로 거부</Checkbox>
        <label className="dev-row">
          자동 로그아웃(초)
          <InputNumber min={2} max={3600} value={Math.round(idle.timeoutMs / 1000)} onChange={value => setIdleConfig({ ...idle, timeoutMs: (value ?? 900) * 1000 })} aria-label="자동 로그아웃 시간(초)" />
        </label>
        <label className="dev-row">
          경고 표시(초)
          <InputNumber min={1} max={600} value={Math.round(idle.warningMs / 1000)} onChange={value => setIdleConfig({ ...idle, warningMs: (value ?? 60) * 1000 })} aria-label="자동 로그아웃 경고 시간(초)" />
        </label>

        <h3 className="dev-subtitle">계정 관리(가상)</h3>
        <Checkbox checked={auth.dev.failAccounts} onChange={event => setAuthDevOptions({ failAccounts: event.target.checked })}>계정 요청을 서버 오류로 실패시키기</Checkbox>
        <div className="dev-row wrap">
          <Button size="small" onClick={expireMockInvites}>대기 중인 초대 링크 모두 만료</Button>
        </div>
        <div className="dev-mail" data-testid="dev-mail">
          <strong>가상 메일함</strong>
          {auth.lastMail ? <MockMailLink mail={auth.lastMail} /> : <span className="muted small">보낸 메일이 없습니다.</span>}
        </div>

        <h3 className="dev-subtitle">장비 정보(가상)</h3>
        <Checkbox checked={failDevices} onChange={event => setMockDevicesFail(event.target.checked)}>장비 정보 요청을 서버 오류로 실패시키기</Checkbox>

        <h3 className="dev-subtitle">운영자 콘솔(가상)</h3>
        <Checkbox checked={failAdmin} onChange={event => setMockAdminFail(event.target.checked)}>전체 약국 장비 요청을 서버 오류로 실패시키기</Checkbox>
        <p className="muted small">아래 1호기·2호기의 상태는 메디약국 장비로 들어갑니다. 콘솔에서 “새로고침”을 누르면 반영됩니다.</p>

        <h3 className="dev-subtitle">통계(가상)</h3>
        <Checkbox checked={stats.failStats} onChange={event => setStatsDevOptions({ failStats: event.target.checked })}>통계 요청을 서버 오류로 실패시키기</Checkbox>
        <Checkbox checked={stats.failExport} onChange={event => setStatsDevOptions({ failExport: event.target.checked })}>내보내기를 서버 오류로 실패시키기</Checkbox>
        <label className="dev-row">
          통계 응답 지연(ms)
          <InputNumber min={0} max={10000} step={100} value={stats.delayMs} onChange={value => setStatsDevOptions({ delayMs: value ?? 0 })} aria-label="통계 응답 지연(밀리초)" />
        </label>

        <h3 className="dev-subtitle">설정·구독(가상)</h3>
        <Checkbox checked={settings.failPrivacy} onChange={event => setSettingsDevOptions({ failPrivacy: event.target.checked })}>보관 기간 요청을 서버 오류로 실패시키기</Checkbox>
        <Checkbox checked={settings.failSubscription} onChange={event => setSettingsDevOptions({ failSubscription: event.target.checked })}>구독 요청을 서버 오류로 실패시키기</Checkbox>
        <Checkbox checked={settings.retentionDays !== null} onChange={event => setSettingsDevOptions({ retentionDays: event.target.checked ? 90 : null })}>보관 기간을 90일로 받기(화면 확인용 값)</Checkbox>
        <Checkbox checked={settings.planName !== null} onChange={event => setSettingsDevOptions({ planName: event.target.checked ? 'Standard' : null })}>요금제 이름을 Standard로 받기(화면 확인용 값)</Checkbox>
        <label className="dev-row">
          라이선스 만료일
          <select aria-label="라이선스 만료일" value={settings.expiresOn ?? ''} onChange={event => setSettingsDevOptions({ expiresOn: event.target.value || null })}>
            <option value={DEMO_EXPIRES_ON}>36일 남음(기본)</option>
            <option value="2026-12-25">30일 남음</option>
            <option value="2026-11-25">오늘까지</option>
            <option value="2026-11-24">1일 지남</option>
            <option value="">정보 없음</option>
          </select>
        </label>
        <p className="muted small">설정·구독 값은 화면에 다시 들어가면 반영됩니다.</p>

        <h3 className="dev-subtitle">실시간 이벤트(가상)</h3>
        <label className="dev-row">
          이벤트 전달 지연(ms)
          <InputNumber min={0} max={10000} step={100} value={server.eventDelayMs} onChange={value => setEventDelay(value ?? 0)} aria-label="이벤트 전달 지연(밀리초)" />
        </label>
        <p className="muted" data-testid="realtime-status">
          발행 {server.publishedSeq}건 · 화면 수신 #{realtime.lastSeq} · 연결 {realtime.link === 'connected' ? '정상' : '재연결 중'} · 알림음 재생 <span data-testid="sound-plays">{soundPlays}</span>회
        </p>
        {deviceIds.map(([id, name]) => {
          const device = server.devices[id];
          return (
            <fieldset key={id} className="dev-device">
              <legend>{name}</legend>
              {componentKeys.map(key => (
                <label key={key} className="dev-row">
                  {componentLabels[key]}
                  <select aria-label={`${name} ${componentLabels[key]}`} value={device.components[key]} onChange={event => setComponentStatus(id, key, event.target.value as ComponentStatus)}>
                    {(Object.keys(componentStatusLabels) as ComponentStatus[]).map(value => <option key={value} value={value}>{componentStatusLabels[value]}</option>)}
                  </select>
                </label>
              ))}
              <label className="dev-row">
                세션
                <select aria-label={`${name} 세션`} value={device.session.status} onChange={event => setSessionStatus(id, event.target.value as SessionStatus)}>
                  {(Object.keys(sessionStatusLabels) as SessionStatus[]).filter(value => value !== 'idle').map(value => <option key={value} value={value}>{sessionStatusLabels[value]}</option>)}
                </select>
              </label>
              <Checkbox checked={device.masking === 'failed'} onChange={event => setDeviceMasking(id, event.target.checked ? 'failed' : 'ok')}>{name} 마스킹 실패</Checkbox>
              <div className="dev-row wrap">
                <Button size="small" onClick={() => captureOnDevice(id, 'match')}>{name} 촬영: 개수 일치</Button>
                <Button size="small" onClick={() => captureOnDevice(id, 'suspected')}>{name} 촬영: 이상 가능성</Button>
                <Button size="small" onClick={() => captureOnDevice(id, 'unreadable')}>{name} 촬영: 판독 불가</Button>
              </div>
              <div className="dev-row wrap">
                <Button size="small" disabled={device.learning !== null} onClick={() => startLearning(id)}>{name} 새 검수: 기준 배우기 시작</Button>
                <Button size="small" disabled={device.learning === null} onClick={() => confirmLearning(id)}>{name} 기준 정해짐</Button>
                <Button size="small" disabled={device.learning === null} onClick={() => endWithoutPattern(id)}>{name} 기준 없이 검수 끝남</Button>
              </div>
            </fieldset>
          );
        })}
        <div className="dev-row wrap">
          <Button size="small" onClick={() => { captureOnDevice('device-1', 'suspected'); captureOnDevice('device-2', 'suspected'); captureOnDevice('device-1', 'unreadable'); }}>이상 3건 연속 촬영</Button>
          <Checkbox checked={server.autoCapture} onChange={event => setAutoCapture(event.target.checked)}>자동 촬영(4초마다)</Checkbox>
          <Button size="small" onClick={resendLastUpdate}>마지막 결과 변경 다시 보내기(중복)</Button>
        </div>
        <p className="muted small">기준을 배우는 동안 “개수 일치”·“이상 가능성”으로 촬영하면 비교 결과 없이 들어오고, “기준 정해짐”을 누르면 그때 판정됩니다.</p>
        <p className="muted small">끊긴 장비·일시정지 장비는 촬영하지 않습니다. 브라우저가 오프라인이면 이벤트가 쌓였다가 다시 연결될 때 순서대로 들어옵니다.</p>
      </div>
    </details>
  );
}
