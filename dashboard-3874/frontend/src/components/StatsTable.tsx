import React from 'react';
import { Card, Table, Tag, Tabs } from 'antd';
import { RiseOutlined, FallOutlined } from '@ant-design/icons';
import { AggregatedStats, MomResult } from '../types';
import { formatMoney, formatQuantity, formatPercent, getMomColor } from '../api';

interface StatsTableProps {
  categoryStats: (AggregatedStats & { mom: MomResult })[];
  batchStats: (AggregatedStats & { mom: MomResult })[];
  cycleStats: (AggregatedStats & { mom: MomResult })[];
  warnings: any[];
}

const StatsTable: React.FC<StatsTableProps> = ({ categoryStats, batchStats, cycleStats, warnings }) => {
  const getWarningForCategory = (category: string) => {
    return warnings.find(w => w.category === category);
  };

  const createColumns = (dimension: 'category' | 'arrivalBatch' | 'pickupCycle') => [
    {
      title: dimension === 'category' ? '商品品类' : dimension === 'arrivalBatch' ? '到货批次' : '取货周期',
      dataIndex: dimension,
      key: dimension,
      width: 150,
      render: (text: string, record: any) => {
        const warning = dimension === 'category' ? getWarningForCategory(text) : null;
        return (
          <span style={{
            color: warning?.warningLevel === 'red' ? '#ff4d4f'
              : warning?.warningLevel === 'yellow' ? '#faad14'
              : undefined,
            fontWeight: warning ? 600 : undefined
          }}>
            {text}
            {warning && <Tag color={warning.warningLevel} style={{ marginLeft: 8 }}>预警</Tag>}
          </span>
        );
      }
    },
    {
      title: '营收',
      dataIndex: 'totalRevenue',
      key: 'totalRevenue',
      width: 140,
      render: (val: number) => <strong>{formatMoney(val)}</strong>,
      sorter: (a: any, b: any) => a.totalRevenue - b.totalRevenue
    },
    {
      title: '销量',
      dataIndex: 'totalQuantity',
      key: 'totalQuantity',
      width: 120,
      render: (val: number) => formatQuantity(val) + ' kg',
      sorter: (a: any, b: any) => a.totalQuantity - b.totalQuantity
    },
    {
      title: '营收环比',
      dataIndex: ['mom', 'momRate'],
      key: 'momRate',
      width: 120,
      render: (rate: number | undefined, record: any) => {
        const safeRate = record?.mom?.momRate ?? 0;
        const icon = safeRate >= 0 ? <RiseOutlined /> : <FallOutlined />;
        return (
          <span style={{ color: getMomColor(safeRate), fontWeight: 500 }}>
            {icon} {formatPercent(safeRate)}
          </span>
        );
      },
      sorter: (a: any, b: any) => (a?.mom?.momRate ?? 0) - (b?.mom?.momRate ?? 0)
    },
    {
      title: '上周营收',
      dataIndex: ['mom', 'previousValue'],
      key: 'previousValue',
      width: 120,
      render: (val: number | undefined, record: any) => formatMoney(record?.mom?.previousValue ?? 0)
    },
    {
      title: '增减金额',
      dataIndex: ['mom', 'momValue'],
      key: 'momValue',
      width: 120,
      render: (val: number | undefined, record: any) => {
        const safeVal = record?.mom?.momValue ?? 0;
        return (
          <span style={{ color: getMomColor(safeVal) }}>
            {safeVal >= 0 ? '+' : ''}{formatMoney(safeVal)}
          </span>
        );
      }
    },
    {
      title: '逾期扣费',
      dataIndex: 'totalOverdueFee',
      key: 'totalOverdueFee',
      width: 110,
      render: (val: number) => formatMoney(val)
    },
    {
      title: '订单数',
      dataIndex: 'orderCount',
      key: 'orderCount',
      width: 80
    },
    {
      title: '平均单价',
      dataIndex: 'avgUnitPrice',
      key: 'avgUnitPrice',
      width: 100,
      render: (val: number) => formatMoney(val) + '/kg'
    }
  ];

  const tabItems = [
    {
      key: 'category',
      label: '按商品品类',
      children: (
        <Table
          columns={createColumns('category')}
          dataSource={categoryStats}
          rowKey="category"
          size="small"
          scroll={{ x: 1100 }}
          pagination={{ pageSize: 10 }}
        />
      )
    },
    {
      key: 'batch',
      label: '按到货批次',
      children: (
        <Table
          columns={createColumns('arrivalBatch')}
          dataSource={batchStats}
          rowKey="arrivalBatch"
          size="small"
          scroll={{ x: 1100 }}
          pagination={{ pageSize: 10 }}
        />
      )
    },
    {
      key: 'cycle',
      label: '按取货周期',
      children: (
        <Table
          columns={createColumns('pickupCycle')}
          dataSource={cycleStats}
          rowKey="pickupCycle"
          size="small"
          scroll={{ x: 1100 }}
          pagination={{ pageSize: 10 }}
        />
      )
    }
  ];

  return (
    <Card title="分组统计（本周 vs 上周）" style={{ marginBottom: 16 }}>
      <Tabs items={tabItems} defaultActiveKey="category" />
    </Card>
  );
};

export default StatsTable;
