import { Link } from 'react-router-dom';
import type { Inspection } from '../../inspections/types';
import { historyDetailLink, historyFields } from '../historyFields';

interface HistoryCardsProps {
  items: Inspection[];
  currentUrl: string;
}

export function HistoryCards({ items, currentUrl }: HistoryCardsProps) {
  return (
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
  );
}
