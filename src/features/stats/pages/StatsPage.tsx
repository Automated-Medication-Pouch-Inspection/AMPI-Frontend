import { Alert, Button, Input, Radio, Skeleton } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApiData } from '../../../hooks/useApiData';
import { usePageTitle } from '../../../hooks/usePageTitle';
import { ApiError, type ApiErrorKind } from '../../../lib/api/client';
import { formatShortTime } from '../../../utils/formatDate';
import { exportStats, fetchStats } from '../api';
import { StatsChart } from '../components/StatsChart';
import {
  anomalyCount, exportFailureMessage, falsePositiveRate, formatCount, formatLabels, isCutAtToday, loadFailureMessage,
  parseStatsQuery, rangeText, rateDetail, rateUnavailable, toStatsParams, unitLabels,
} from '../statsRules';
import type { ExportFormat, StatsQuery, StatsResult, StatsUnit } from '../types';

// S-11 검수 통계(V1-701·702). 진입은 상단 탭(D-014). 조회 조건은 주소에 있어 새로고침·뒤로 가기에도 유지된다.
// 내보내기는 조회한 기간 전체를 서버가 파일로 만든다(D-015). 오검출 비율의 분모는 판정을 마친 이상 건이다(D-016).
export function StatsPage() {
  usePageTitle('검수 통계');
  const [params, setParams] = useSearchParams();
  const query = parseStatsQuery(params);
  const { unit, date } = query;
  const urlKey = toStatsParams(query).toString();
  // 응답에 요청한 조건을 붙여 둔다. 조건을 바꾼 직후 한 번은 이전 응답이 남아 있으므로, 지금 조건의 응답만 쓴다.
  const load = useCallback(() => fetchStats({ unit, date }).then(data => ({ data, unit, date })), [unit, date]);
  const { state, reload } = useApiData(load);
  const current = state.status === 'ready' && state.data.unit === unit && state.data.date === date;
  const result = current ? state.data.data : null;
  const loading = state.status === 'loading' || (state.status === 'ready' && !current);

  // 알 수 없는 값이나 오늘보다 뒤의 날짜는 서버가 정한 값으로 주소를 정리한다(기록을 남기지 않는다).
  useEffect(() => {
    if (params.toString() !== urlKey) setParams(new URLSearchParams(urlKey), { replace: true });
  }, [params, urlKey, setParams]);
  useEffect(() => {
    if (result && date && result.date !== date) setParams(toStatsParams({ unit, date: result.date }), { replace: true });
  }, [result, unit, date, setParams]);

  const change = (next: StatsQuery) => setParams(toStatsParams(next));

  return (
    <div className="screen-stack">
      <div className="screen-heading">
        <div>
          <h1>검수 통계</h1>
          <p className="muted">기간별 검수 건수와 AI 오검출 비율을 봅니다.</p>
        </div>
      </div>

      <StatsControls
        unit={unit}
        date={result?.date ?? date}
        today={result?.today ?? null}
        onUnitChange={next => change({ unit: next, date })}
        onDateChange={next => change({ unit, date: next })}
        exportQuery={result ? { unit: result.unit, date: result.date } : null}
        exportDisabled={!result || result.total === 0}
      />

      <p className="sr-only" role="status" data-testid="stats-status">
        {loading ? '통계를 불러오는 중…' : result ? `${rangeText(result.range)} 검수 ${result.total}건` : ''}
      </p>

      {state.status === 'error' ? (
        <Alert
          type="error"
          showIcon
          message="통계를 불러오지 못했습니다"
          description={loadFailureMessage(state.kind)}
          action={<Button onClick={reload}>다시 시도</Button>}
          data-testid="stats-error"
        />
      ) : (
        <div className="screen-stack" aria-busy={loading}>
          {result ? <StatsSummary result={result} onReload={reload} /> : (
            <div className="summary-grid" aria-hidden="true">
              {[0, 1, 2].map(index => <div key={index} className="summary-card"><Skeleton active title={false} paragraph={{ rows: 2 }} /></div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface ControlsProps {
  unit: StatsUnit;
  date: string | null;
  today: string | null;
  /** 주소에 날짜가 없으면(오늘) 단위를 바꿔도 날짜를 붙이지 않는다. */
  onUnitChange: (unit: StatsUnit) => void;
  onDateChange: (date: string) => void;
  exportQuery: StatsQuery | null;
  exportDisabled: boolean;
}

function StatsControls({ unit, date, today, onUnitChange, onDateChange, exportQuery, exportDisabled }: ControlsProps) {
  return (
    <section className="panel stats-controls" aria-labelledby="stats-controls-title">
      <h2 id="stats-controls-title" className="sr-only">조회 조건과 내보내기</h2>
      <div className="stats-control">
        <span id="stats-unit-label" className="field-label">집계 단위</span>
        <Radio.Group
          aria-labelledby="stats-unit-label"
          optionType="button"
          buttonStyle="solid"
          size="large"
          value={unit}
          onChange={event => onUnitChange(event.target.value as StatsUnit)}
          options={(Object.keys(unitLabels) as StatsUnit[]).map(value => ({ value, label: unitLabels[value] }))}
        />
      </div>
      <div className="stats-control">
        <label htmlFor="stats-date" className="field-label">기준 날짜</label>
        <DateField value={date ?? ''} max={today} onCommit={onDateChange} />
        <span id="stats-date-help" className="sr-only">주와 월은 이 날짜가 들어 있는 주(월요일~일요일)와 달을 봅니다.</span>
      </div>
      <StatsExport key={exportQuery ? `${exportQuery.unit}:${exportQuery.date}` : 'none'} query={exportQuery} disabled={exportDisabled} />
    </section>
  );
}

/**
 * 기준 날짜 입력. 키보드로 연도를 한 자리씩 치면 0002·0020·0202…처럼 중간값마다 change가 오므로,
 * 입력이 멈춘 뒤(0.6초) 또는 칸을 벗어나거나 Enter를 누를 때 한 번만 조회한다.
 */
function DateField({ value, max, onCommit }: { value: string; max: string | null; onCommit: (date: string) => void }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  // 부모가 렌더마다 새 함수를 넘겨도 기다리는 시간이 다시 시작되지 않게 최신 함수만 참조한다.
  const onCommitRef = useRef(onCommit);
  useEffect(() => { onCommitRef.current = onCommit; });
  const commit = useCallback((next: string) => {
    if (next && next !== value && (!max || next <= max)) onCommitRef.current(next);
  }, [value, max]);
  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => commit(draft), 600);
    return () => clearTimeout(timer);
  }, [draft, value, commit]);
  return (
    <Input
      id="stats-date"
      type="date"
      size="large"
      className="stats-date"
      value={draft}
      max={max ?? undefined}
      aria-describedby="stats-date-help"
      onChange={event => setDraft(event.target.value)}
      onBlur={() => commit(draft)}
      onKeyDown={event => { if (event.key === 'Enter') commit(draft); }}
    />
  );
}

function StatsExport({ query, disabled }: { query: StatsQuery | null; disabled: boolean }) {
  const [busy, setBusy] = useState<ExportFormat | null>(null);
  const [failure, setFailure] = useState<{ format: ExportFormat; kind: ApiErrorKind } | null>(null);
  const [done, setDone] = useState('');

  const download = async (format: ExportFormat) => {
    if (!query || busy) return;
    setBusy(format);
    setFailure(null);
    setDone('');
    try {
      const file = await exportStats(query, format);
      const url = URL.createObjectURL(file.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.fileName;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDone(`${formatLabels[format]} 파일을 내려받았습니다. ${file.fileName}`);
    } catch (cause) {
      setFailure({ format, kind: cause instanceof ApiError ? cause.kind : 'server' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stats-export">
      <div className="stats-export-buttons">
        {(['csv', 'pdf'] as ExportFormat[]).map(format => (
          <Button
            key={format}
            size="large"
            loading={busy === format}
            disabled={disabled || (busy !== null && busy !== format)}
            aria-describedby="stats-export-help"
            onClick={() => void download(format)}
          >
            {busy === format ? `${formatLabels[format]} 만드는 중…` : `${formatLabels[format]} 내보내기`}
          </Button>
        ))}
      </div>
      <p id="stats-export-help" className="muted small">
        {disabled && query === null ? '통계를 불러온 뒤 내보낼 수 있습니다.' : disabled ? '이 기간에는 내보낼 검수 기록이 없습니다.' : '조회한 기간 전체를 저장합니다. 약포지 이미지와 메모는 넣지 않습니다.'}
      </p>
      <p className="sr-only" role="status">{done}</p>
      {failure && (
        <Alert
          className="stats-export-error"
          type="error"
          showIcon
          message={exportFailureMessage(failure.format, failure.kind)}
          action={<Button size="small" onClick={() => void download(failure.format)}>다시 시도</Button>}
          data-testid="stats-export-error"
        />
      )}
    </div>
  );
}

function StatsSummary({ result, onReload }: { result: StatsResult; onReload: () => void }) {
  const rate = falsePositiveRate(result);
  const unavailable = rateUnavailable(result);
  return (
    <>
      <div className="stats-range">
        <p>
          <strong data-testid="stats-range">{rangeText(result.range)}</strong>
          {isCutAtToday(result) && <span className="muted"> · 오늘까지 집계</span>}
          <span className="muted num"> · {formatShortTime(result.generatedAt)} 기준</span>
        </p>
        <Button onClick={onReload}>다시 불러오기</Button>
      </div>

      <div className="summary-grid">
        <div className="summary-card" data-testid="stats-total">
          <span className="metric-label">검수 건수</span>
          <strong className="metric-value">{formatCount(result.total)}<small>포</small></strong>
          <small>선택 기간에 촬영한 약포지</small>
        </div>
        <div className="summary-card" data-testid="stats-anomaly">
          <span className="metric-label">이상 가능성 건수</span>
          <strong className="metric-value">{formatCount(anomalyCount(result))}<small>포</small></strong>
          <small>AI 이상 가능성 {formatCount(result.suspected)} · 판독 불가 {formatCount(result.unreadable)}</small>
        </div>
        <div className="summary-card" data-testid="stats-rate">
          <span className="metric-label">AI 오검출 비율</span>
          <strong className="metric-value">{rate === null ? <span aria-label="표시 안 함">—</span> : <>{rate}<small>%</small></>}</strong>
          <small>{rate === null ? '판정을 마친 이상 건 없음' : rateDetail(result)}</small>
        </div>
      </div>

      <section className="panel" aria-labelledby="stats-chart-title">
        <StatsChart result={result} titleId="stats-chart-title" />
      </section>

      {unavailable && (
        <div className="notice-inline stats-notice" data-testid="stats-rate-notice">
          <strong>{unavailable.title}</strong>
          <p>{unavailable.detail}</p>
        </div>
      )}
    </>
  );
}
