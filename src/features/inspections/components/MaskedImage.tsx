import { Button } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { serverMode } from '../../../lib/api/mode';
import { formatRecent } from '../../../utils/formatDate';
import { isMaskingBlocked } from '../masking';
import type { Device, Inspection } from '../types';
import { useLiveData } from '../useInspectionStore';

interface Props {
  item: Inspection;
  device: Device | undefined;
  size?: 'large' | 'small';
  /** 지난 기록이면 지금 장비 마스킹 상태를 적용하지 않는다. */
  pastRecord?: boolean;
  /** 어느 카메라의 촬영본인지. 카메라를 고를 수 있을 때만 적는다. */
  camera?: string;
}

// 이미지를 보여주는 모든 곳은 이 컴포넌트를 거친다(계획 §3-3-1).
// 차단 시 <img>를 아예 렌더링하지 않는다. 흐림 처리나 CSS 숨김을 쓰지 않는다.
export function MaskedImage({ item, device, size = 'large', pastRecord = false, camera }: Props) {
  if (isMaskingBlocked(item, device, pastRecord)) {
    const reason = !pastRecord && device?.maskingStatus !== 'ok' ? (device?.maskingStatus === 'failed' ? '장비 마스킹 실패' : '장비 마스킹 상태 확인 불가') : item.image.maskingStatus === 'failed' ? '마스킹 실패' : '마스킹 상태 확인 불가';
    return (
      <div className={`image-placeholder image-blocked ${size}`} data-testid="masking-blocked">
        <strong>개인정보 보호를 위해 표시를 차단했습니다</strong>
        <small>{reason} · {item.deviceName} · {formatRecent(item.capturedAt)} 촬영</small>
      </div>
    );
  }
  if (!item.image.url) {
    return <div className={`image-placeholder ${size}`}>이미지 없음<small>장비에서 이미지를 받지 못했습니다.</small></div>;
  }
  return <CaptureImage key={item.image.url} url={item.image.url} item={item} size={size} camera={camera} />;
}

/** 서버는 장비 연결이나 마스킹이 정상이 아니게 되면 이미지 요청을 거절한다. 깨진 그림 대신 이유를 적는다. */
function CaptureImage({ url, item, size, camera }: { url: string; item: Inspection; size: 'large' | 'small'; camera?: string }) {
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const byButton = useRef(false);
  // 누른 버튼이 사라지거나 다시 나타날 때 키보드 위치를 잃지 않게 한다. 그사이 다른 곳으로 옮겼으면 두고 본다.
  useEffect(() => {
    if (!byButton.current || document.activeElement !== document.body) return;
    const target = failed ? buttonRef.current : imageRef.current;
    if (target instanceof HTMLImageElement) target.tabIndex = -1;
    target?.focus();
  }, [failed]);

  if (failed) {
    return (
      <div className={`image-placeholder ${size}`} data-testid="image-failed">
        이미지를 불러오지 못했습니다
        <small>{item.deviceName} · {formatRecent(item.capturedAt)} 촬영</small>
        <RetryOnReconnect onRetry={() => setFailed(false)} />
        {/* 확대한 이미지 위에서는 끌기가 누르기를 가로채므로 막는다(ImageViewer). */}
        <Button ref={buttonRef} onPointerDown={event => event.stopPropagation()} onClick={() => { byButton.current = true; setFailed(false); }}>사진 다시 시도</Button>
      </div>
    );
  }
  return (
    <img
      ref={imageRef}
      className={`capture-image ${size}`}
      src={url}
      width={640}
      height={400}
      alt={`${item.deviceName} ${item.sequenceNo} 약포지 ${camera ? `${camera} ` : ''}촬영 이미지${serverMode ? '' : '(시연)'}`}
      draggable={false}
      onError={() => setFailed(true)}
    />
  );
}

/** 실시간 연결이 끊겼다 돌아오면 한 번 다시 시도한다. 사진을 받지 못한 동안에만 그린다. */
function RetryOnReconnect({ onRetry }: { onRetry: () => void }) {
  const { link } = useLiveData().realtime;
  const wasCut = useRef(false);
  useEffect(() => {
    if (link === 'reconnecting') wasCut.current = true;
    else if (wasCut.current) onRetry();
  }, [link, onRetry]);
  return null;
}
