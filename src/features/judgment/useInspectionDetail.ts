import { useCallback, useEffect, useState } from 'react';
import { useApiData } from '../../hooks/useApiData';
import type { ApiErrorKind } from '../../lib/api/client';
import { serverMode } from '../../lib/api/mode';
import { koreanDay } from '../../utils/formatDate';
import { fetchInspection } from '../inspections/api';
import { getFeed } from '../inspections/feedStore';
import type { Device, Inspection, InspectionId } from '../inspections/types';
import { findDevice, selectDeviceTimeline, useInspectionStore, useLiveData } from '../inspections/useInspectionStore';

// S-04가 보여 줄 약포지 한 건과 직전·직후. 두 모드에서 같은 모양의 값을 준다.

export type Neighbor =
  | { status: 'none' }
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'ready'; item: Inspection };

export type InspectionDetail =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'error'; kind: ApiErrorKind; retry: () => void }
  | {
    status: 'ready';
    item: Inspection;
    device: Device | undefined;
    /** 지금 장비 마스킹 상태를 적용하지 않는 지난 기록인지(masking.ts) */
    pastRecord: boolean;
    previous: Neighbor;
    next: Neighbor;
  };

const none: Neighbor = { status: 'none' };
const neighborOf = (item: Inspection | undefined): Neighbor => item ? { status: 'ready', item } : none;

function useMockDetail(id: InspectionId): InspectionDetail {
  const { inspections, archive, devices } = useInspectionStore();
  // 검수 이력에서 지난 기록을 열 수도 있다. 지난 기록은 모두 판정이 끝난 읽기 전용 데이터다.
  const pastRecord = !inspections.some(row => row.id === id);
  const source = pastRecord ? archive : inspections;
  const item = source.find(row => row.id === id);
  if (!item) return { status: 'missing' };
  // 직전·직후는 같은 장비·같은 날짜 안에서만 찾는다(지난 기록이 다른 날로 넘어가지 않도록).
  const day = item.capturedAt.slice(0, 10);
  const timeline = selectDeviceTimeline(source, item.deviceId).filter(row => row.capturedAt.slice(0, 10) === day);
  const index = timeline.indexOf(item);
  return { status: 'ready', item, device: findDevice(devices, item.deviceId), pastRecord, previous: neighborOf(timeline[index - 1]), next: neighborOf(timeline[index + 1]) };
}

/** 상세를 한 번 받고, 그 뒤에 바뀐 것(다른 약사의 판정, 뒤늦게 이상으로 바뀜)은 실시간 검수 데이터에서 받는다. */
function useServerDetail(id: InspectionId): InspectionDetail {
  const { inspections, devices, completeSince } = useLiveData();
  const load = useCallback(async () => {
    // 상세보다 나중에 온 변경인지 구분하려고, 요청을 보낼 때 화면이 이미 가진 내용을 함께 기억한다.
    const { inspections: rows, completeSince: since } = getFeed();
    return { ...await fetchInspection(id), held: rows.find(row => row.id === id), since };
  }, [id]);
  const { state, reload } = useApiData(load);
  const answer = state.status === 'ready' ? state.data : null;

  const device = answer ? findDevice(devices, answer.item.deviceId) : undefined;
  let item = useReopened(answer?.item, device, inspections);
  const live = item && inspections.find(row => row.id === item!.id);
  if (item && live && (live.version > item.version || (live.version === item.version && live !== answer!.held))) item = live;

  const previous = useNeighbor(answer?.previousId ?? null, inspections, device);
  // 상세를 받을 때 직후가 없었으면, 그 뒤에 촬영한 것은 이벤트로 빠짐없이 온다. 단, 그사이 스냅샷을 다시 받으면
  // 최근 100건만 남아 바로 다음 약포지가 빠졌을 수 있다. 이때(gap)는 가진 것에서 고르지 않고 서버에 다시 묻는다.
  const gap = item && answer!.nextId === null && completeSince !== answer!.since && completeSince !== null && completeSince > item.capturedAt ? completeSince : null;
  const loadNext = useCallback(async () => ({ gap, id: gap === null ? null : (await fetchInspection(id)).nextId }), [id, gap]);
  const asked = useApiData(loadNext);
  // gap이 막 바뀌었으면 아직 이전 답이 남아 있다.
  const found = asked.state.status === 'ready' && asked.state.data.gap === gap ? asked.state.data : null;
  const following = item && answer!.nextId === null
    ? selectDeviceTimeline(inspections, item.deviceId).find(row => row.capturedAt > item!.capturedAt && koreanDay(row.capturedAt) === koreanDay(item!.capturedAt))
    : undefined;
  const settled = gap === null || found !== null;
  const nextId = answer?.nextId ?? found?.id ?? following?.id ?? null;
  const nextItem = useNeighbor(settled ? nextId : null, inspections, device);
  const next: Neighbor = settled ? nextItem : asked.state.status === 'error' ? { status: 'error', retry: asked.reload } : { status: 'loading' };

  if (state.status === 'loading') return state;
  // 422는 주소의 ID가 서버의 ID 형식이 아니라는 뜻이다. 그런 약포지는 없다.
  if (state.status === 'error') return state.kind === 'not-found' || state.kind === 'validation' ? { status: 'missing' } : { status: 'error', kind: state.kind, retry: reload };
  // 지난 기록도 pastRecord로 다루지 않는다. 서버가 지금 장비 상태로 이미지를 막으므로 화면도 같게 한다(D-023).
  return { status: 'ready', item: item!, device, pastRecord: false, previous, next };
}

/**
 * 막힌 동안 받은 약포지에는 이미지 주소가 없다. 장비는 정상인데 약포지가 아직 막혀 있으면 다시 받는다.
 * 실시간 검수 데이터에 있는 약포지는 스냅샷이 다시 채우므로(feedStore.ts), 거기에 없는 약포지만 받는다.
 * 이미지가 원래 막힌 약포지는 다시 받아도 그대로다. 되풀이하지 않게 장비 상태를 새로 받았을 때(device가 바뀜)만 묻는다.
 */
function useReopened(item: Inspection | undefined, device: Device | undefined, inspections: Inspection[]) {
  const [reopened, setReopened] = useState<Inspection | null>(null);
  const shown = item && reopened?.id === item.id && reopened.version >= item.version ? reopened : item;
  const id = shown?.id;
  const stuck = shown !== undefined && shown.image.maskingStatus !== 'ok' && device?.maskingStatus === 'ok' && !inspections.some(row => row.id === id);
  useEffect(() => {
    if (!stuck || !id) return;
    let current = true;
    // 받지 못하면 차단된 채로 둔다. 장비 상태가 다시 오거나 화면을 다시 열면 새로 받는다.
    void fetchInspection(id).then(answer => { if (current) setReopened(answer.item); }, () => undefined);
    return () => { current = false; };
  }, [stuck, id, device]);
  return shown;
}

/** 실시간 검수 데이터에 있으면 그것을 쓰고, 없으면 서버에 묻는다. */
function useNeighbor(id: InspectionId | null, inspections: Inspection[], device: Device | undefined): Neighbor {
  const held = inspections.find(row => row.id === id);
  const wanted = held ? null : id;
  const load = useCallback(async () => wanted === null ? null : (await fetchInspection(wanted)).item, [wanted]);
  const { state, reload } = useApiData(load);
  const fetched = useReopened(state.status === 'ready' ? state.data ?? undefined : undefined, device, inspections);
  if (held) return neighborOf(held);
  if (id === null) return none;
  if (state.status === 'error') return { status: 'error', retry: reload };
  // id가 막 바뀌었으면 아직 이전 답이 남아 있다.
  return fetched?.id === id ? neighborOf(fetched) : { status: 'loading' };
}

export const useInspectionDetail = serverMode ? useServerDetail : useMockDetail;
