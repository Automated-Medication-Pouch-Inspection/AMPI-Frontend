import { Spin } from 'antd';
import { Link } from 'react-router-dom';
import type { Inspection } from '../../inspections/types';
import { historyDetailLink, historyFields } from '../historyFields';

interface HistoryCardsProps {
  items: Inspection[];
  currentUrl: string;
  loading: boolean;
}

export function HistoryCards({ items, currentUrl, loading }: HistoryCardsProps) {
  return (
    // 다시 불러오는 동안 이전 결과를 새 결과로 읽거나 누르지 않게 한다. 표(HistoryTable)와 같은 표시다.
    <Spin spinning={loading} tip={<span className="history-loading-tip">검수 이력을 불러오는 중…</span>}>
      <ul className="history-cards" aria-label="검수 기록">
        {items.map(item => (
          <li key={item.id}>
            <Link {...historyDetailLink(item, currentUrl)}>
              <dl>
                {historyFields.map(field => (
                  <div key={field.key}>
                    <dt>{field.title}</dt>
                    <dd>{field.render(item)}</dd>
                  </div>
                ))}
              </dl>
              <b>상세 보기 →</b>
            </Link>
          </li>
        ))}
      </ul>
    </Spin>
  );
}
