import React, { useState, useMemo } from 'react';
import { Card, Tabs, Segmented, Row, Col, Tag, Space, Tooltip, Divider } from 'antd';
import { LineChartOutlined, BarChartOutlined, InfoCircleOutlined } from '@ant-design/icons';
import {
  ComposedChart, Line, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip as RechartsTooltip, Legend, ResponsiveContainer,
  Area, Brush
} from 'recharts';
import { DailyStats, Granularity } from '../types';
import { formatMoney, formatQuantity, formatPercent, getMomColor, getGranularityText } from '../api';

interface TrendChartProps {
  dailyTrend: DailyStats[];
  granularity: Granularity;
  periodInfo?: {
    currentRange: { start: string; end: string };
    previousRange: { start: string; end: string };
    lastYearRange: { start: string; end: string };
  };
}

const aggregateTrendByGranularity = (
  data: DailyStats[],
  granularity: Granularity
): Array<{
  periodKey: string;
  revenue: number;
  quantity: number;
  overdueFee: number;
  orderCount: number;
}> => {
  if (!data || data.length === 0) return [];
  const map = new Map<string, {
    revenue: number; quantity: number; overdueFee: number; orderCount: number;
  }>();

  data.forEach(item => {
    let key = item.date;
    const d = new Date(item.date);
    if (granularity === 'week') {
      const monday = new Date(d);
      monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
      key = monday.toISOString().slice(0, 10) + ' 周';
    } else if (granularity === 'month') {
      key = item.date.slice(0, 7);
    }
    const existing = map.get(key) || { revenue: 0, quantity: 0, overdueFee: 0, orderCount: 0 };
    existing.revenue += item.revenue;
    existing.quantity += item.quantity;
    existing.overdueFee += item.overdueFee;
    existing.orderCount += 1;
    map.set(key, existing);
  });

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([periodKey, v]) => ({ periodKey, ...v }));
};

const TrendChart: React.FC<TrendChartProps> = ({ dailyTrend, granularity, periodInfo }) => {
  const [chartType, setChartType] = useState<'revenue' | 'quantity' | 'overdue'>('revenue');
  const [chartMode, setChartMode] = useState<'line' | 'bar' | 'area'>('area');

  const chartData = useMemo(
    () => aggregateTrendByGranularity(dailyTrend, granularity),
    [dailyTrend, granularity]
  );

  const yAxisFormatter = (value: number) => {
    if (chartType === 'revenue' || chartType === 'overdue') {
      if (value >= 10000) return `${(value / 10000).toFixed(1)}万`;
      return `¥${value.toFixed(0)}`;
    }
    if (value >= 10000) return `${(value / 10000).toFixed(1)}万`;
    return `${value.toFixed(0)}kg`;
  };

  const tooltipFormatter = (value: number, name: string) => {
    const labelMap: Record<string, string> = {
      revenue: '营收',
      quantity: '销量',
      overdueFee: '逾期扣费'
    };
    const key = name === '营收' ? 'revenue' : name === '销量' ? 'quantity' : 'overdueFee';
    if (key === 'revenue' || key === 'overdueFee') {
      return [formatMoney(value), labelMap[key] || name];
    }
    return [formatQuantity(value) + 'kg', labelMap[key] || name];
  };

  const currentDataKey = chartType === 'overdue' ? 'overdueFee' : chartType;
  const currentLabel = chartType === 'revenue' ? '营收' : chartType === 'quantity' ? '销量' : '逾期费';
  const currentColor = chartType === 'revenue' ? '#1890ff' : chartType === 'quantity' ? '#52c41a' : '#fa8c16';

  const totalStats = useMemo(() => {
    const totals = { revenue: 0, quantity: 0, overdueFee: 0, orderCount: 0 };
    dailyTrend.forEach(d => {
      totals.revenue += d.revenue;
      totals.quantity += d.quantity;
      totals.overdueFee += d.overdueFee;
      totals.orderCount += 1;
    });
    return totals;
  }, [dailyTrend]);

  return (
    <Card
      title={
        <Space wrap>
          <LineChartOutlined />
          <span>经营趋势（多粒度聚合对比）</span>
          <Tag color="blue">{getGranularityText(granularity)}聚合</Tag>
          <Segmented
            value={chartType}
            onChange={v => setChartType(v as any)}
            options={[
              { label: '营收趋势', value: 'revenue' },
              { label: '销量趋势', value: 'quantity' },
              { label: '逾期费趋势', value: 'overdue' }
            ]}
          />
          <Segmented
            value={chartMode}
            onChange={v => setChartMode(v as any)}
            options={[
              { label: '折线图', value: 'line' },
              { label: '柱状图', value: 'bar' },
              { label: '面积图', value: 'area' }
            ]}
          />
          <Tooltip title={`共 ${chartData.length} 个${granularity === 'day' ? '日' : granularity === 'week' ? '周' : '月'}数据点`}>
            <InfoCircleOutlined />
          </Tooltip>
        </Space>
      }
      style={{ marginBottom: 16 }}
    >
      <Row gutter={16} style={{ marginBottom: 12 }}>
        <Col span={6}>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>累计营收</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#1890ff' }}>
            {formatMoney(totalStats.revenue)}
          </div>
        </Col>
        <Col span={6}>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>累计销量</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#52c41a' }}>
            {formatQuantity(totalStats.quantity)} kg
          </div>
        </Col>
        <Col span={6}>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>累计逾期</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: '#fa8c16' }}>
            {formatMoney(totalStats.overdueFee)}
          </div>
        </Col>
        <Col span={6}>
          <div style={{ fontSize: 12, color: '#8c8c8c' }}>日均{currentLabel}</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: currentColor }}>
            {chartData.length > 0
              ? (chartType === 'revenue' || chartType === 'overdue'
                ? formatMoney(
                  chartData.reduce((s, d) => s + (chartType === 'revenue' ? d.revenue : d.overdueFee), 0)
                  / chartData.length
                )
                : formatQuantity(
                  chartData.reduce((s, d) => s + d.quantity, 0)
                  / chartData.length
                ) + ' kg')
              : '-'}
          </div>
        </Col>
      </Row>
      {periodInfo && (
        <Row style={{ marginBottom: 8 }}>
          <Space wrap size={[8, 4]}>
            <Tag color="blue">当前: {periodInfo.currentRange.start} ~ {periodInfo.currentRange.end}</Tag>
            <Tag color="purple">环比: {periodInfo.previousRange.start} ~ {periodInfo.previousRange.end}</Tag>
            <Tag color="cyan">同比去年: {periodInfo.lastYearRange.start} ~ {periodInfo.lastYearRange.end}</Tag>
          </Space>
        </Row>
      )}
      <Divider style={{ margin: '8px 0 16px 0' }} />
      <div style={{ width: '100%', height: 360 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={chartData}
            margin={{ top: 10, right: 30, left: 20, bottom: 30 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
            <XAxis
              dataKey="periodKey"
              angle={-30}
              textAnchor="end"
              height={60}
              tick={{ fontSize: 11 }}
            />
            <YAxis
              yAxisId="left"
              tickFormatter={yAxisFormatter}
              tick={{ fontSize: 11 }}
              label={{
                value: currentLabel,
                angle: -90,
                position: 'insideLeft',
                style: { fill: '#8c8c8c', fontSize: 11 }
              }}
            />
            <RechartsTooltip
              formatter={tooltipFormatter as any}
              labelFormatter={label => `${label}`}
            />
            <Legend
              wrapperStyle={{ paddingTop: 8, fontSize: 12 }}
            />
            <Brush
              dataKey="periodKey"
              height={20}
              stroke={currentColor}
              travellerWidth={8}
            />
            {chartMode === 'line' && (
              <Line
                yAxisId="left"
                type="monotone"
                dataKey={currentDataKey}
                name={currentLabel}
                stroke={currentColor}
                strokeWidth={2.5}
                dot={{ r: 3, strokeWidth: 1 }}
                activeDot={{ r: 6 }}
              />
            )}
            {chartMode === 'bar' && (
              <Bar
                yAxisId="left"
                dataKey={currentDataKey}
                name={currentLabel}
                fill={currentColor}
                opacity={0.85}
                radius={[4, 4, 0, 0]}
              />
            )}
            {chartMode === 'area' && (
              <Area
                yAxisId="left"
                type="monotone"
                dataKey={currentDataKey}
                name={currentLabel}
                stroke={currentColor}
                fill={currentColor}
                fillOpacity={0.25}
                strokeWidth={2}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
};

export default TrendChart;
