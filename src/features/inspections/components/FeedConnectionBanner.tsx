import { formatTime } from '../../../utils/formatDate';
import { feedProblemText } from '../feedProblem';
import { useLiveData } from '../useInspectionStore';

/**
 * 서버 모드의 연결 띠. 새 검수 결과를 받지 못하는 동안 모든 화면 위에 이유와 화면 값의 기준 시각을 알린다.
 * 브라우저 끊김뿐 아니라 서버 문제도 알린다. 장비 끊김은 장비 안내(DeviceStatusBanners)가 따로 표시한다.
 */
export function FeedConnectionBanner() {
  const { counts, realtime: { problem, lastEventAt } } = useLiveData();
  return (
    <div aria-live="assertive" className="connection-region">
      {problem && (
        <div className="connection-banner" data-testid="feed-problem">
          <strong>{feedProblemText[problem].title}</strong>
          <span>
            {counts && lastEventAt
              ? `화면은 ${formatTime(lastEventAt)} 기준이라 지금과 다를 수 있고, 새 이상 약포지가 생겨도 알리지 못합니다.`
              : '아직 검수 결과를 받지 못했습니다.'}
            {problem !== 'expired' && ' 자동으로 다시 연결합니다.'}
          </span>
        </div>
      )}
    </div>
  );
}
