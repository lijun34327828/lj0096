import React, { useState } from 'react';
import {
  Card, Table, Tag, Button, Space, Drawer, Descriptions,
  Row, Col, Progress, Tooltip, Divider, Statistic
} from 'antd';
import {
  ArrowDownOutlined, ArrowUpOutlined,
  BarChartOutlined, RiseOutlined, FallOutlined, SearchOutlined
} from '@ant-design/icons';
import {
  DrillDownNode, AttributionResult, ContributionBreakdown,
  Granularity, FilterCondition, DrillDownLevel
} from '../types';
import {
  formatMoney, formatQuantity, formatPercent, getMomColor,
  fetchAttribution, getGranularityText
} from '../api';

interface DrillDownTableProps {
  data: DrillDownNode[];
  granularity: Granularity;
  filter: FilterCondition;
  defaultAttribution?: AttributionResult;
  onExpandedChange?: (expanded: boolean) => void;
}

const DrillDownTable: React.FC<DrillDownTableProps> = ({
  data, granularity, filter, defaultAttribution
}) => {
  const [expandedRowKeys, setExpandedRowKeys] = useState<React.Key[]>([]);
  const [attributionDrawer, setAttributionDrawer] = useState(false);
  const [attribution, setAttribution] = useState<AttributionResult | null>(defaultAttribution || null);
  const [loading, setLoading] = useState(false);
  const [targetNode, setTargetNode] = useState<DrillDownNode | null>(null);
  const [indicator, setIndicator] = useState<'revenue' | 'quantity'>('revenue');

  const handleAttribution = async (node: DrillDownNode, ind: 'revenue' | 'quantity') => {
    if (node.level === 'pickupCycle') return;
    setLoading(true);
    setTargetNode(node);
    setIndicator(ind);
    try {
      const result = await fetchAttribution(
        node.level, node.key, granularity, ind, filter
      );
      setAttribution(result);
      setAttributionDrawer(true);
    } finally {
      setLoading(false);
    }
  };

  const momRateCell = (result: any, isRevenue: boolean) => {
    if (!result) return <span style={{ color: '#bfbfbf' }}>-</span>;
    const rate = isFinite(result.momRate) ? result.momRate : 0;
    const color = rate >= 0 ? '#52c41a' : '#ff4d4f';
    const icon = rate >= 0 ? <RiseOutlined /> : <FallOutlined />;
    return (
      <Tooltip title={`环比: ${formatPercent(rate)} · 变化额: ${isRevenue ? formatMoney(result.momValue) : formatQuantity(result.momValue)}kg`}>
        <span style={{ color }}>{icon} {formatPercent(rate)}</span>
      </Tooltip>
    );
  };

  const yoyRateCell = (result: any) => {
    if (!result || !isFinite(result.yoyRate)) return <span style={{ color: '#bfbfbf' }}>-</span>;
    const rate = result.yoyRate;
    const color = rate >= 0 ? '#52c41a' : '#ff4d4f';
    const icon = rate >= 0 ? <RiseOutlined /> : <FallOutlined />;
    return (
      <Tooltip title={`同比去年: ${formatPercent(rate)} · 变化额: ${formatMoney(result.yoyValue)}`}>
        <span style={{ color }}>{icon} {formatPercent(rate)}</span>
      </Tooltip>
    );
  };

  const levelTag = (level: DrillDownLevel) => {
    const map = {
      category: { text: '品类', color: 'blue' },
      arrivalBatch: { text: '批次', color: 'purple' },
      pickupCycle: { text: '周期', color: 'cyan' }
    };
    const info = map[level];
    return <Tag color={info.color}>{info.text}</Tag>;
  };

  const columns = [
    {
      title: '层级',
      dataIndex: 'level',
      key: 'level',
      width: 80,
      fixed: 'left' as const,
      render: (_: any, record: DrillDownNode) => levelTag(record.level)
    },
    {
      title: '名称',
      dataIndex: 'displayName',
      key: 'displayName',
      width: 200,
      fixed: 'left' as const,
      render: (text: string, record: DrillDownNode) => (
        <Space>
          <strong>{text}</strong>
          {record.children && record.children.length > 0 && (
            <Tag color="geekblue" style={{ fontSize: 11 }}>
              {record.children.length} 子项
            </Tag>
          )}
        </Space>
      )
    },
    {
      title: '营收',
      dataIndex: 'totalRevenue',
      key: 'totalRevenue',
      width: 130,
      align: 'right' as const,
      sorter: (a: DrillDownNode, b: DrillDownNode) => a.totalRevenue - b.totalRevenue,
      render: (v: number) => <strong>{formatMoney(v)}</strong>
    },
    {
      title: '营收环比',
      dataIndex: ['revenueMom', 'momRate'],
      key: 'revenueMom',
      width: 110,
      align: 'center' as const,
      render: (_: any, record: DrillDownNode) => momRateCell(record.revenueMom, true)
    },
    {
      title: '营收同比',
      dataIndex: ['revenueMom', 'yoyRate'],
      key: 'revenueYoY',
      width: 110,
      align: 'center' as const,
      render: (_: any, record: DrillDownNode) => yoyRateCell(record.revenueMom)
    },
    {
      title: '销量(kg)',
      dataIndex: 'totalQuantity',
      key: 'totalQuantity',
      width: 110,
      align: 'right' as const,
      sorter: (a: DrillDownNode, b: DrillDownNode) => a.totalQuantity - b.totalQuantity,
      render: (v: number) => formatQuantity(v)
    },
    {
      title: '销量环比',
      dataIndex: ['quantityMom', 'momRate'],
      key: 'quantityMom',
      width: 110,
      align: 'center' as const,
      render: (_: any, record: DrillDownNode) => momRateCell(record.quantityMom, false)
    },
    {
      title: '逾期扣费',
      dataIndex: 'totalOverdueFee',
      key: 'totalOverdueFee',
      width: 110,
      align: 'right' as const,
      sorter: (a: DrillDownNode, b: DrillDownNode) => a.totalOverdueFee - b.totalOverdueFee,
      render: (v: number, record: DrillDownNode) => (
        <Space direction="vertical" size={0}>
          <span style={{ color: '#fa8c16' }}>{formatMoney(v)}</span>
          <span style={{ fontSize: 10, color: '#8c8c8c' }}>
            占营收 {record.totalRevenue > 0 ? ((v / record.totalRevenue) * 100).toFixed(2) : '0.00'}%
          </span>
        </Space>
      )
    },
    {
      title: '订单数',
      dataIndex: 'orderCount',
      key: 'orderCount',
      width: 80,
      align: 'right' as const,
      render: (v: number) => v
    },
    {
      title: '归因分析',
      key: 'action',
      width: 180,
      fixed: 'right' as const,
      render: (_: any, record: DrillDownNode) => {
        if (record.level === 'pickupCycle') {
          return <span style={{ color: '#bfbfbf' }}>最小粒度</span>;
        }
        return (
          <Space size="small">
            <Tooltip title="按营收归因">
              <Button
                size="small"
                icon={<BarChartOutlined />}
                onClick={() => handleAttribution(record, 'revenue')}
                loading={loading && targetNode?.key === record.key && indicator === 'revenue'}
              >
                营收
              </Button>
            </Tooltip>
            <Tooltip title="按销量归因">
              <Button
                size="small"
                type="default"
                icon={<BarChartOutlined />}
                onClick={() => handleAttribution(record, 'quantity')}
                loading={loading && targetNode?.key === record.key && indicator === 'quantity'}
              >
                销量
              </Button>
            </Tooltip>
          </Space>
        );
      }
    }
  ];

  const attributionColumnItems = attribution ? [
    {
      title: '子项名称',
      dataIndex: 'displayName',
      key: 'displayName',
      render: (v: string, row: ContributionBreakdown) => (
        <Space>
          {row.isMainFactor && <Tag color="red">主因子</Tag>}
          <strong>{v}</strong>
          <Tag style={{ fontSize: 10 }}>{row.level === 'arrivalBatch' ? '批次' : '周期'}</Tag>
        </Space>
      )
    },
    {
      title: `本期${indicator === 'revenue' ? '营收' : '销量'}`,
      dataIndex: 'currentValue',
      key: 'currentValue',
      align: 'right' as const,
      render: (v: number) => indicator === 'revenue' ? formatMoney(v) : formatQuantity(v) + 'kg'
    },
    {
      title: `上期${indicator === 'revenue' ? '营收' : '销量'}`,
      dataIndex: 'previousValue',
      key: 'previousValue',
      align: 'right' as const,
      render: (v: number) => indicator === 'revenue' ? formatMoney(v) : formatQuantity(v) + 'kg'
    },
    {
      title: `变化额`,
      dataIndex: 'deltaValue',
      key: 'deltaValue',
      align: 'right' as const,
      render: (v: number) => {
        const color = v >= 0 ? '#52c41a' : '#ff4d4f';
        const icon = v >= 0 ? <ArrowUpOutlined /> : <ArrowDownOutlined />;
        const txt = indicator === 'revenue' ? formatMoney(v) : formatQuantity(v) + 'kg';
        return <span style={{ color, fontWeight: 600 }}>{icon} {txt}</span>;
      }
    },
    {
      title: '贡献金额',
      dataIndex: 'contributionAmount',
      key: 'contributionAmount',
      align: 'right' as const,
      render: (v: number) => {
        const color = v >= 0 ? '#52c41a' : '#ff4d4f';
        const txt = indicator === 'revenue' ? formatMoney(v) : formatQuantity(v) + 'kg';
        return <strong style={{ color }}>{txt}</strong>;
      }
    },
    {
      title: '贡献占比',
      dataIndex: 'contributionRatio',
      key: 'contributionRatio',
      align: 'center' as const,
      render: (v: number, row: ContributionBreakdown) => {
        const pct = Math.max(-100, Math.min(100, Math.abs(v) * 100));
        const color = v >= 0 ? '#52c41a' : '#ff4d4f';
        return (
          <Tooltip title={`贡献占比 ${formatPercent(v * 100)}`}>
            <div style={{ width: 100 }}>
              <Progress
                percent={pct}
                size="small"
                showInfo
                format={() => formatPercent(v * 100)}
                strokeColor={row.isMainFactor ? color : '#8c8c8c'}
                trailColor="#f0f0f0"
              />
            </div>
          </Tooltip>
        );
      }
    }
  ] : [];

  return (
    <>
      <Card
        title={
          <Space>
            <SearchOutlined />
            <span>维度下钻分析（品类 → 到货批次 → 取货周期）</span>
            <Tag color="blue">{getGranularityText(granularity)}</Tag>
          </Space>
        }
        extra={
          <Space>
            <Tag color="green">
              共 {data.length} 个品类，展开可查看子层级
            </Tag>
          </Space>
        }
      >
        <Table<DrillDownNode>
          rowKey="key"
          columns={columns}
          dataSource={data}
          pagination={{ pageSize: 10, showSizeChanger: true }}
          scroll={{ x: 1400 }}
          expandable={{
            expandedRowRender: record => {
              if (!record.children || record.children.length === 0) {
                return <div style={{ padding: 16, color: '#8c8c8c' }}>无下级数据</div>;
              }
              const subColumns = [
                ...columns.slice(0, columns.length - 1)
              ];
              return (
                <Table
                  rowKey="key"
                  columns={subColumns}
                  dataSource={record.children}
                  pagination={false}
                  size="small"
                  scroll={{ x: 1300 }}
                />
              );
            },
            expandedRowKeys,
            onExpandedChange: keys => setExpandedRowKeys(keys),
            defaultExpandAllRows: false,
            indentSize: 24
          }}
        />
      </Card>

      <Drawer
        title={
          <Space>
            <BarChartOutlined />
            <span>贡献度可加性归因分析</span>
            {targetNode && <Tag color="blue">{targetNode.displayName}</Tag>}
            <Tag color={indicator === 'revenue' ? 'cyan' : 'purple'}>
              {indicator === 'revenue' ? '按营收' : '按销量'}
            </Tag>
          </Space>
        }
        open={attributionDrawer}
        onClose={() => setAttributionDrawer(false)}
        width={1000}
        extra={
          <Button onClick={() => setAttributionDrawer(false)}>关闭</Button>
        }
      >
        {attribution && (
          <>
            <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="父维度层级">
                {attribution.parentLevel === 'category' ? '商品品类' : '到货批次'}
              </Descriptions.Item>
              <Descriptions.Item label="父维度Key">{attribution.parentKey}</Descriptions.Item>
              <Descriptions.Item label={`父项本期${indicator === 'revenue' ? '营收' : '销量'}`}>
                {indicator === 'revenue'
                  ? formatMoney(attribution.parentCurrent)
                  : formatQuantity(attribution.parentCurrent) + 'kg'}
              </Descriptions.Item>
              <Descriptions.Item label={`父项上期${indicator === 'revenue' ? '营收' : '销量'}`}>
                {indicator === 'revenue'
                  ? formatMoney(attribution.parentPrevious)
                  : formatQuantity(attribution.parentPrevious) + 'kg'}
              </Descriptions.Item>
              <Descriptions.Item label={`父项环比变动额`}>
                <span style={{
                  color: attribution.parentDelta >= 0 ? '#52c41a' : '#ff4d4f',
                  fontWeight: 700
                }}>
                  {attribution.parentDelta >= 0 ? '+' : ''}
                  {indicator === 'revenue'
                    ? formatMoney(attribution.parentDelta)
                    : formatQuantity(attribution.parentDelta) + 'kg'}
                </span>
              </Descriptions.Item>
              <Descriptions.Item label={`Σ 子项贡献合计`}>
                {indicator === 'revenue'
                  ? formatMoney(attribution.totalContribution)
                  : formatQuantity(attribution.totalContribution) + 'kg'}
              </Descriptions.Item>
              <Descriptions.Item label="最大绝对误差">
                <Tag color={attribution.maxAbsError <= 0.01 ? 'green' : 'red'}>
                  {attribution.maxAbsError.toFixed(4)}
                  {indicator === 'revenue' ? ' 元' : ' kg'}
                  {attribution.maxAbsError <= 0.01 ? '（≤ 0.01 ✓）' : '（超标！）'}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="子项数量">{attribution.breakdowns.length}</Descriptions.Item>
            </Descriptions>

            <Divider orientation="left">
              <Space>
                <span>子项贡献拆解（按贡献绝对值降序）</span>
                <Tooltip title="公式：贡献金额 = 子项本期值 - 子项上期值；末项承担舍入修正，保证Σ子项=父项变动额">
                  <Tag color="gold">固定公式可核对</Tag>
                </Tooltip>
              </Space>
            </Divider>

            <Table
              rowKey="key"
              columns={attributionColumnItems}
              dataSource={attribution.breakdowns}
              pagination={{ pageSize: 20, showSizeChanger: true }}
              scroll={{ x: 900 }}
              rowClassName={r => r.isMainFactor ? 'main-factor-row' : ''}
              components={{
                body: {
                  row: (props: any) => (
                    <tr
                      {...props}
                      style={
                        props['data-row-key'] && attribution.breakdowns.find(
                          b => b.key === props['data-row-key']
                        )?.isMainFactor
                          ? { backgroundColor: 'rgba(255, 77, 79, 0.06)' }
                          : {}
                      }
                    />
                  )
                }
              }}
            />

            <Divider />
            <Row gutter={16}>
              <Col span={12}>
                <Statistic
                  title="主因子识别阈值"
                  value={30}
                  suffix="% 或 Top2"
                  precision={0}
                />
              </Col>
              <Col span={12}>
                <Statistic
                  title="本次主因子数量"
                  value={attribution.breakdowns.filter(b => b.isMainFactor).length}
                  suffix={`个 / ${attribution.breakdowns.length}`}
                  valueStyle={{ color: attribution.breakdowns.filter(b => b.isMainFactor).length > 2 ? '#ff4d4f' : '#1890ff' }}
                />
              </Col>
            </Row>
          </>
        )}
      </Drawer>
    </>
  );
};

export default DrillDownTable;
