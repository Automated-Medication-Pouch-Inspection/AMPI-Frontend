import { Link } from 'react-router-dom';
import { formatRecent, formatTime } from '../../../utils/formatDate';
import { AiResultTag } from '../../inspections/components/AiResultTag';
import { MaskedImage } from '../../inspections/components/MaskedImage';
import { sessionStatusMessages } from '../../inspections/constants';
import { countText } from '../../inspections/inspectionRules';
import { disconnectedText, sessionNote } from '../../inspections/deviceStatus';
import { feedProblemText } from '../../inspections/feedProblem';
import type { FeedProblem } from '../../inspections/feedStore';
import type { RealtimeLinkStatus } from '../../inspections/realtimeEvents';
import type { Device, Inspection } from '../../inspections/types';
import { fromLive } from '../liveSelectors';

interface Props {
  device: Device;
  latest: Inspection | undefined;
  link: RealtimeLinkStatus;
  lastEventAt: string | null;
  /** 서버 모드에서 갱신이 멈춘 이유 */
  problem: FeedProblem | null;
  /** 이 장비의 약포지가 하나도 없을 때의 안내 */
  emptyText: string;
}

/**
 * 선택 장비의 최신 촬영. 갱신이 멈췄으면 마지막 성공 데이터임을 시각·중단 상태와 함께 밝힌다(Figma E-01 공통 원칙:
 * 오래된 데이터를 실시간처럼 보이지 않음). 중단 원인은 장비 끊김과 브라우저 끊김을 구분해 적는다.
 */
export function LatestCapture({ device, latest, link, lastEventAt, problem, emptyText }: Props) {
  const offline = device.connection === 'offline';
  const browserCut = link === 'reconnecting';
  const { session } = device;
  const waiting = session.status === 'waiting-capture' && !offline;

  let status: { text: string; tone: 'ok' | 'warn' | 'danger' };
  if (offline) {
    status = { text: `검수 중단 · ${device.offlineSince ? formatRecent(device.offlineSince) : '—'} ${disconnectedText(device)}부터 갱신 중단`, tone: 'danger' };
  } else if (browserCut) {
    status = { text: `실시간 갱신 중단 · ${problem ? feedProblemText[problem].short : '이 브라우저의 네트워크 연결 끊김'} · 마지막 수신 ${lastEventAt ? formatTime(lastEventAt) : '접속 시점'}`, tone: 'danger' };
  } else if (device.connection === 'connecting') {
    status = { text: '장비 연결 대기 · 아직 촬영 결과가 들어오지 않습니다', tone: 'warn' };
  } else if (session.status !== 'inspecting') {
    status = { text: sessionNote(session), tone: 'warn' };
  } else {
    status = { text: sessionStatusMessages.inspecting, tone: 'ok' };
  }
  const stale = offline || browserCut;
  const stalePrefix = offline ? '마지막 성공' : browserCut ? '마지막 수신' : session.status === 'paused' ? '일시정지 전 마지막 촬영' : session.status === 'idle' ? '지난 검수 마지막 촬영' : null;

  return (
    <section className="panel" aria-labelledby="latest-capture-title">
      <div className="panel-heading">
        <h2 id="latest-capture-title">{device.name} · 최신 촬영</h2>
      </div>
      <p className={`capture-status ${status.tone}`} data-testid="capture-status">{status.text}</p>
      {waiting ? (
        <div className="image-placeholder">
          새 세션 {session.sessionNo} · 첫 약포지를 기다리고 있습니다.
          {latest && <small>이전 세션 마지막 촬영 {latest.sequenceNo} · {formatRecent(latest.capturedAt)}</small>}
        </div>
      ) : latest ? (
        <>
          <div className={stale ? 'capture-stale' : undefined}>
            <MaskedImage item={latest} device={device} />
          </div>
          <div className="capture-meta" data-testid="capture-meta">
            <AiResultTag item={latest} />
            <span>
              {stalePrefix && <strong>{stalePrefix} · </strong>}
              {latest.sequenceNo} · {formatRecent(latest.capturedAt)} 촬영 · {countText(latest)}
            </span>
            <Link to={`/inspections/${latest.id}`} state={fromLive}>판정 화면 열기</Link>
          </div>
        </>
      ) : (
        <div className="image-placeholder">{emptyText}</div>
      )}
    </section>
  );
}
