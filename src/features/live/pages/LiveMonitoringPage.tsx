import { Button, Grid, Tooltip } from 'antd';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { feedProblemText } from '../../inspections/feedProblem';
import { selectDeviceTimeline, selectUnconfirmed, useLiveData } from '../../inspections/useInspectionStore';
import { DeviceCard } from '../components/DeviceCard';
import { LatestCapture } from '../components/LatestCapture';
import { RecentTimeline } from '../components/RecentTimeline';
import { SummaryCards } from '../components/SummaryCards';
import { UnconfirmedList } from '../components/UnconfirmedList';
import { useSelectedDevice } from '../useSelectedDevice';

// S-03 실시간 검수. 장비 실제 제어는 장비 연동 후 제공한다(계획 §4-3).
export function LiveMonitoringPage() {
  usePageTitle('실시간 검수');
  const { counts, inspections, completeSince, hasMoreUnconfirmed, devices, realtime } = useLiveData();
  const [device, selectDevice] = useSelectedDevice(devices);
  const mobile = Grid.useBreakpoint().xl === false;

  const heading = (
    <div className="screen-heading">
      <div>
        <h1>실시간 검수</h1>
        <p className="muted">장비별 촬영 현황과 약사 확인이 필요한 약포지를 살펴보세요.</p>
      </div>
    </div>
  );
  // 아직 받지 못한 것을 0건이나 빈 목록으로 보이지 않게 한다.
  if (!counts) {
    return (
      <div className="screen-stack">
        {heading}
        <section className="panel" role="status" data-testid="live-waiting">
          {realtime.problem
            ? <p className="empty-state">{feedProblemText[realtime.problem].title}. 검수한 약포지나 이상이 없다는 뜻이 아닙니다.</p>
            : <p className="empty-state">검수 상태를 불러오는 중…</p>}
        </section>
      </div>
    );
  }

  const timeline = device ? selectDeviceTimeline(inspections, device.id, completeSince).reverse() : [];
  const unconfirmed = selectUnconfirmed(inspections);
  // 서버는 약국 전체의 최근 촬영만 준다. 그 안에 이 장비가 없다고 촬영한 적이 없는 것은 아니다.
  const emptyText = completeSince === null ? '첫 약포지를 기다리고 있습니다.' : '최근 촬영 목록에 이 장비의 약포지가 없습니다.';

  const queue = <UnconfirmedList items={unconfirmed} total={counts.total.unconfirmed} hasMore={hasMoreUnconfirmed} />;
  const deviceSection = (
    <section aria-labelledby="devices-title" className="screen-stack tight">
      <div className="section-heading">
        <h2 id="devices-title">장비 현황</h2>
        <div className="device-controls">
          {device && <span className="muted">선택 장비: {device.name}</span>}
          <Tooltip title="장비 연동 후 제공">
            <Button disabled>판독 일시정지</Button>
          </Tooltip>
          <Tooltip title="장비 연동 후 제공">
            <Button disabled>새 처방 시작</Button>
          </Tooltip>
          <span className="muted small">장비 조작은 장비 연동 후 제공</span>
        </div>
      </div>
      <div className="device-grid">
        {devices.map(item => {
          const ordered = selectDeviceTimeline(inspections, item.id, completeSince);
          return (
            <DeviceCard
              key={item.id}
              device={item}
              latest={ordered[ordered.length - 1]}
              todayCount={counts.devices[item.id]?.today ?? 0}
              selected={item.id === device?.id}
              onSelect={() => selectDevice(item.id)}
            />
          );
        })}
      </div>
      {!devices.length && <p className="panel empty-state">등록된 장비가 없습니다. 장비를 등록해야 검수 결과가 들어옵니다.</p>}
    </section>
  );

  return (
    <div className="screen-stack">
      {heading}

      <SummaryCards counts={counts.total} noPattern={hasMoreUnconfirmed ? null : unconfirmed.filter(item => item.status === 'pattern_unconfirmed').length} />

      {!mobile && deviceSection}

      {/* Figma S-03: 할 일(미확인 목록)을 왼쪽 첫 화면에 둔다. 키보드 순서도 목록이 먼저다. */}
      <div className="live-grid">
        {mobile ? (
          <div className="screen-stack">
            {queue}
            {deviceSection}
          </div>
        ) : queue}
        <div className="live-side">
          {device && <LatestCapture device={device} latest={timeline[0]} link={realtime.link} lastEventAt={realtime.lastEventAt} problem={realtime.problem} emptyText={emptyText} />}
          {device && <RecentTimeline device={device} items={timeline.slice(0, 8)} emptyText={emptyText} />}
        </div>
      </div>
    </div>
  );
}
