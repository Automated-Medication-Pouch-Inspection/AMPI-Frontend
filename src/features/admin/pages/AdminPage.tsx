import { Button, Select, Table } from 'antd';
import { Link, useSearchParams } from 'react-router-dom';
import { StatusTag } from '../../../components/ui/StatusTag';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { componentTones } from '../../devices/deviceRules';
import { componentLabels, componentStatusLabels } from '../../inspections/constants';
import { componentOrder, maskingView } from '../../inspections/deviceStatus';
import { checkReason, deviceTag, fullName, needsCheck, pharmacyOptions, readFilters, selectDevices, statusFilterLabels, summarize, toParams, type AdminFilters, type StatusFilter } from '../adminRules';
import type { AdminDevice } from '../types';
import { useAdminOverview } from '../useAdminOverview';

const ALL = 'all';

// S-13 운영자 콘솔 메인(V1-901 전체 약국 장비 상태). 배포(V1-903)와 판정 데이터(V1-904·905)는
// 절차·범위가 정해지지 않아 버튼만 비활성으로 둔다(회의 안건 49·50).
export function AdminPage() {
  usePageTitle('운영자 콘솔');
  const { devices, generatedAt } = useAdminOverview();
  const [params, setParams] = useSearchParams();
  const filters = readFilters(params, devices);
  const rows = selectDevices(devices, filters);
  const total = summarize(devices);
  const filtered = filters.pharmacy !== null || filters.status !== null;
  const update = (patch: Partial<AdminFilters>) => setParams(toParams({ ...filters, ...patch }));

  return (
    <div className="screen-stack">
      <div>
        <h1>운영자 콘솔</h1>
        <p className="muted admin-lead">모든 약국의 장비 연결 상태와 버전을 확인합니다.</p>
      </div>

      <section className="summary-grid" aria-label="전체 현황">
        <div className="summary-card" data-testid="admin-pharmacies">
          <span className="metric-label">연결된 약국</span>
          <strong className="metric-value">{total.pharmacies}<small>곳</small></strong>
          <small>장비가 등록된 약국</small>
        </div>
        <div className="summary-card" data-testid="admin-devices">
          <span className="metric-label">전체 장비</span>
          <strong className="metric-value">{total.devices}<small>대</small></strong>
          <small>연결 {total.online} · 검수 중단 {total.offline} · 연결 대기 {total.connecting}</small>
        </div>
        <div className={`summary-card ${total.check ? 'emphasis' : ''}`} data-testid="admin-check">
          <span className="metric-label">점검 필요</span>
          <strong className="metric-value">{total.check}<small>대</small></strong>
          <small>구성 요소나 마스킹이 정상이 아닌 장비</small>
        </div>
      </section>

      <section className="panel" aria-labelledby="admin-list-title">
        <div className="panel-heading">
          <h2 id="admin-list-title">전체 장비 상태</h2>
          <p role="status" className="muted num" data-testid="admin-result">{filtered ? `전체 ${total.devices}대 중 ${rows.length}대` : `${rows.length}대`}</p>
        </div>
        <div className="filters admin-filters">
          <div className="field inline">
            <label htmlFor="admin-filter-pharmacy">약국</label>
            <Select
              id="admin-filter-pharmacy"
              value={filters.pharmacy ?? ALL}
              onChange={value => update({ pharmacy: value === ALL ? null : value })}
              options={[{ value: ALL, label: '전체 약국' }, ...pharmacyOptions(devices)]}
            />
          </div>
          <div className="field inline">
            <label htmlFor="admin-filter-status">연결 상태</label>
            <Select
              id="admin-filter-status"
              value={filters.status ?? ALL}
              onChange={value => update({ status: value === ALL ? null : (value as StatusFilter) })}
              options={[{ value: ALL, label: '전체' }, ...(Object.keys(statusFilterLabels) as StatusFilter[]).map(value => ({ value, label: statusFilterLabels[value] }))]}
            />
          </div>
        </div>
        <Table<AdminDevice>
          className="devices-table"
          rowKey="id"
          dataSource={rows}
          pagination={false}
          locale={{ emptyText: <span className="muted">{filtered ? '조건에 맞는 장비가 없습니다.' : '등록된 장비가 없습니다.'}</span> }}
          rowClassName={device => device.connection === 'offline' ? 'row-offline' : ''}
          columns={[
            { title: '약국', key: 'pharmacy', render: (_, device) => <strong>{device.pharmacy.name}</strong> },
            { title: '장비', dataIndex: 'name', key: 'name' },
            {
              title: '상태',
              key: 'status',
              render: (_, device) => {
                const tag = deviceTag(device);
                return (
                  <span className="status-cell" data-testid={`admin-device-${device.id}`}>
                    <StatusTag tone={tag.tone}>{tag.label}</StatusTag>
                    {needsCheck(device) && <span className="small">{checkReason(device, generatedAt)}</span>}
                  </span>
                );
              },
            },
            ...componentOrder.map(component => ({
              title: componentLabels[component],
              key: component,
              render: (_: unknown, device: AdminDevice) => (
                <StatusTag tone={componentTones[device.components[component]]}>{componentStatusLabels[device.components[component]]}</StatusTag>
              ),
            })),
            {
              title: '개인정보 마스킹',
              key: 'masking',
              render: (_, device) => {
                const view = maskingView(device.maskingStatus);
                return <StatusTag tone={view.tone}>{view.label}</StatusTag>;
              },
            },
            {
              title: '현재 버전',
              key: 'version',
              render: (_, device) => (
                <span className="version-cell">
                  <span>소프트웨어 <span translate="no">{device.softwareVersion}</span></span>
                  <span className="muted small">AI 모델 <span translate="no">{device.modelVersion}</span></span>
                </span>
              ),
            },
            {
              title: '원격 점검',
              key: 'inspect',
              // 돌아올 때 지금 조건을 그대로 연다.
              render: (_, device) => (
                <Link className="table-link" to={`/admin/devices/${encodeURIComponent(device.id)}`} state={{ search: toParams(filters).toString() }} aria-label={`${fullName(device)} 점검 열기`}>점검 열기</Link>
              ),
            },
          ]}
        />
      </section>

      <div className="device-detail-grid">
        <section className="panel" aria-labelledby="admin-deploy-title">
          <h2 id="admin-deploy-title" className="panel-title">모델·소프트웨어 배포</h2>
          <p id="admin-deploy-note" className="muted">배포 절차가 정해지지 않아 지금은 배포할 수 없습니다.</p>
          <div className="row-actions">
            <Button disabled aria-describedby="admin-deploy-note">모델 배포</Button>
            <Button disabled aria-describedby="admin-deploy-note">소프트웨어 배포</Button>
          </div>
        </section>
        <section className="panel" aria-labelledby="admin-data-title">
          <h2 id="admin-data-title" className="panel-title">판정 데이터와 학습용 추출</h2>
          <p id="admin-data-note" className="muted">열람 범위와 개인정보 처리 기준이 정해지지 않아 지금은 열람·추출할 수 없습니다.</p>
          <div className="row-actions">
            <Button disabled aria-describedby="admin-data-note">판정 데이터 열람</Button>
            <Button disabled aria-describedby="admin-data-note">학습용 데이터 추출</Button>
          </div>
        </section>
      </div>
    </div>
  );
}
