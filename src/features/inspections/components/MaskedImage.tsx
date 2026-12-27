import { useState } from 'react';
import { serverMode } from '../../../lib/api/mode';
import { formatRecent } from '../../../utils/formatDate';
import { isMaskingBlocked } from '../masking';
import type { Device, Inspection } from '../types';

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
  if (failed) return <div className={`image-placeholder ${size}`} data-testid="image-failed">이미지를 불러오지 못했습니다<small>{item.deviceName} · {formatRecent(item.capturedAt)} 촬영</small></div>;
  return (
    <img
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
