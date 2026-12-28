import { useState } from 'react';
import { useSession } from '../auth/sessionStore';
import type { Device } from '../inspections/types';

function read(key: string) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

/**
 * S-03에서 고른 장비. 다른 화면에 다녀오거나 새로고침해도 유지한다.
 * 이 탭에서만, 약사·약국마다 따로 기억해 한 PC를 함께 써도 다른 약사의 선택이 이어지지 않는다.
 * 기억한 장비가 목록에 없으면 첫 장비를 보여 준다. 등록된 장비가 없으면 undefined.
 */
export function useSelectedDevice(devices: Device[]) {
  const session = useSession();
  const key = `medilux-live-device:${session?.user.id}:${session?.pharmacy?.id}`;
  // 다른 탭에서 약국을 바꾸면 이 화면이 열린 채로 key만 바뀐다. 앞 약국에서 고른 것은 쓰지 않고 다시 읽는다.
  const [picked, setPicked] = useState<{ key: string; id: string } | null>(null);
  const deviceId = picked?.key === key ? picked.id : read(key);
  const device: Device | undefined = devices.find(item => item.id === deviceId) ?? devices[0];

  function selectDevice(id: string) {
    setPicked({ key, id });
    try { sessionStorage.setItem(key, id); } catch { /* 저장소를 못 쓰면 이 화면을 보는 동안만 유지한다. */ }
  }
  return [device, selectDevice] as const;
}
