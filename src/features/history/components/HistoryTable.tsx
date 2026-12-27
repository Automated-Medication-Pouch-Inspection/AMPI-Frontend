import { Table } from 'antd';
import { Link } from 'react-router-dom';
import type { Inspection } from '../../inspections/types';
import { historyDetailLink, historyFields } from '../historyFields';

interface HistoryTableProps {
  items: Inspection[];
  currentUrl: string;
  loading: boolean;
}

export function HistoryTable({ items, currentUrl, loading }: HistoryTableProps) {
  return (
    <Table<Inspection>
      rowKey="id"
      dataSource={items}
      loading={loading}
      pagination={false}
      scroll={{ x: 760 }}
      columns={[
        ...historyFields.map(({ key, title, render }) => ({
          key, title, render: (_: unknown, item: Inspection) => render(item),
        })),
        {
          title: '상세',
          key: 'detail',
          render: (_, item) => <Link className="table-link" {...historyDetailLink(item, currentUrl)} aria-label={`${item.deviceName} ${item.sequenceNo} 상세 보기`}>상세 보기</Link>,
        },
      ]}
    />
  );
}
