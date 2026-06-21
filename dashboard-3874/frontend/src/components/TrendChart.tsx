import React from 'react';
import { Card, Tabs } from 'antd';
import { LineChartOutlined, BarChartOutlined } from '@ant-design/icons';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  BarChart, Bar, ResponsiveContainer
} from 'recharts';
import { DailyStats } from '../types';

interface TrendChartProps {
  dailyTrend: DailyStats[];
}

const TrendChart: React.FC<TrendChartProps> = ({ dailyTrend }) => {
  const aggregatedByDate = dailyTrend.reduce((acc, stat) => {
    const date = stat.date;
    if (!acc[date]) {
      acc[date] = {
        date,
        revenue: 0,
        quantity: 0,
        overdueFee: 0
      };
    }
    acc[date].revenue += stat.revenue;
    acc[date].quantity += stat.quantity;
    acc[date].overdueFee += stat.overdueFee;
    return acc;
  }, {} as Record<string, { date: string; revenue: number; quantity: number; overdueFee: number }>);

  const chartData = Object.values(aggregatedByDate).sort((a, b) => a.date.localeCompare(b.date));

  const formatCurrency = (value: number) => `¥${value.toLocaleString()}`;
  const formatQuantity = (value: number) => `${value.toFixed(0)} kg`;

  const tabItems = [
    {
      key: 'revenue',
      label: (
        <span>
          <BarChartOutlined /> 营收趋势
        </span>
      ),
      children: (
        <div style={{ height: 350, padding: '16px 0' }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={formatCurrency} tick={{ fontSize: 12 }} />
              <Tooltip
                formatter={(value: number) => formatCurrency(value)}
                labelFormatter={(label) => `日期: ${label}`}
              />
              <Legend />
              <Bar dataKey="revenue" name="营收" fill="#1890ff" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )
    },
    {
      key: 'quantity',
      label: (
        <span>
          <LineChartOutlined /> 销量趋势
        </span>
      ),
      children: (
        <div style={{ height: 350, padding: '16px 0' }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={formatQuantity} tick={{ fontSize: 12 }} />
              <Tooltip
                formatter={(value: number) => formatQuantity(value)}
                labelFormatter={(label) => `日期: ${label}`}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="quantity"
                name="销量"
                stroke="#52c41a"
                strokeWidth={2}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    },
    {
      key: 'overdue',
      label: (
        <span>
          <LineChartOutlined /> 逾期扣费趋势
        </span>
      ),
      children: (
        <div style={{ height: 350, padding: '16px 0' }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 12 }} />
              <YAxis tickFormatter={formatCurrency} tick={{ fontSize: 12 }} />
              <Tooltip
                formatter={(value: number) => formatCurrency(value)}
                labelFormatter={(label) => `日期: ${label}`}
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="overdueFee"
                name="逾期扣费"
                stroke="#fa8c16"
                strokeWidth={2}
                dot={{ r: 4 }}
                activeDot={{ r: 6 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )
    }
  ];

  return (
    <Card title="日趋势图" style={{ marginBottom: 16 }}>
      <Tabs items={tabItems} defaultActiveKey="revenue" />
    </Card>
  );
};

export default TrendChart;
