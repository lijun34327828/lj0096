import React from 'react';
import { Card, Row, Col, Statistic, Tag, Progress } from 'antd';
import {
  RiseOutlined, FallOutlined, ShoppingOutlined, DollarOutlined,
  WarningOutlined, FileTextOutlined, HeartOutlined
} from '@ant-design/icons';
import { DashboardData, HealthScoreDetail } from '../types';
import {
  formatMoney, formatQuantity, formatPercent, getMomColor,
  getHealthLevelText, getHealthLevelColor, getGranularityText
} from '../api';

interface SummaryCardsProps {
  data: DashboardData['summary'];
  granularity: DashboardData['granularity'];
  periodInfo: DashboardData['periodInfo'];
  healthScore: HealthScoreDetail;
}

const SummaryCards: React.FC<SummaryCardsProps> = ({ data, granularity, periodInfo, healthScore }) => {
  const momIconRevenue = data.revenueMom >= 0 ? <RiseOutlined /> : <FallOutlined />;
  const momIconQuantity = data.quantityMom >= 0 ? <RiseOutlined /> : <FallOutlined />;
  const yoyIconRevenue = data.revenueYoY >= 0 ? <RiseOutlined /> : <FallOutlined />;
  const yoyIconQuantity = data.quantityYoY >= 0 ? <RiseOutlined /> : <FallOutlined />;

  const periodLabel = `${getGranularityText(granularity)} · ${periodInfo.currentRange.start}~${periodInfo.currentRange.end}`;

  return (
    <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
      <Col xs={24} sm={12} lg={5}>
        <Card>
          <Statistic
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <DollarOutlined style={{ color: '#1890ff' }} />
                {getGranularityText(granularity)}营收
              </span>
            }
            value={data.totalRevenue}
            precision={2}
            prefix="¥"
            valueStyle={{ color: '#1890ff' }}
          />
          <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 4 }}>{periodLabel}</div>
          <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Tag color={data.revenueMom >= 0 ? 'green' : 'red'}>
              环比 {momIconRevenue} {formatPercent(data.revenueMom)}
            </Tag>
            <Tag color={data.revenueYoY >= 0 ? 'green' : 'red'}>
              同比 {yoyIconRevenue} {formatPercent(data.revenueYoY)}
            </Tag>
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={5}>
        <Card>
          <Statistic
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShoppingOutlined style={{ color: '#52c41a' }} />
                {getGranularityText(granularity)}销量
              </span>
            }
            value={data.totalQuantity}
            precision={2}
            suffix="kg"
            valueStyle={{ color: '#52c41a' }}
          />
          <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 4 }}>
            上期: {formatQuantity(data.totalQuantity / (1 + data.quantityMom / 100) || data.totalQuantity)} kg
          </div>
          <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Tag color={data.quantityMom >= 0 ? 'green' : 'red'}>
              环比 {momIconQuantity} {formatPercent(data.quantityMom)}
            </Tag>
            <Tag color={data.quantityYoY >= 0 ? 'green' : 'red'}>
              同比 {yoyIconQuantity} {formatPercent(data.quantityYoY)}
            </Tag>
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={5}>
        <Card>
          <Statistic
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <WarningOutlined style={{ color: '#fa8c16' }} />
                逾期扣费
              </span>
            }
            value={data.totalOverdueFee}
            precision={2}
            prefix="¥"
            valueStyle={{ color: '#fa8c16' }}
          />
          <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 4 }}>
            占营收: {data.totalRevenue > 0
              ? ((data.totalOverdueFee / data.totalRevenue) * 100).toFixed(3)
              : '0.000'}%
          </div>
          <div style={{ marginTop: 8 }}>
            <Tag color="orange">{getGranularityText(granularity)}累计</Tag>
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={5}>
        <Card>
          <Statistic
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <FileTextOutlined style={{ color: '#722ed1' }} />
                订单数量
              </span>
            }
            value={data.orderCount}
            valueStyle={{ color: '#722ed1' }}
          />
          <div style={{ fontSize: 12, color: '#8c8c8c', marginTop: 4 }}>
            客单价: {data.orderCount > 0
              ? formatMoney(data.totalRevenue / data.orderCount)
              : formatMoney(0)}
          </div>
          <div style={{ marginTop: 8 }}>
            <Tag color="purple">{getGranularityText(granularity)}有效订单</Tag>
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={24} lg={4}>
        <Card>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <HeartOutlined
              style={{ fontSize: 20, color: getHealthLevelColor(healthScore.level), marginBottom: 4 }}
            />
            <div style={{ fontSize: 12, color: '#595959' }}>经营健康度</div>
            <div
              style={{
                fontSize: 32,
                fontWeight: 700,
                color: getHealthLevelColor(healthScore.level),
                lineHeight: 1.1,
                margin: '4px 0'
              }}
            >
              {healthScore.totalScore}
            </div>
            <Tag color={getHealthLevelColor(healthScore.level)} style={{ marginBottom: 8 }}>
              {getHealthLevelText(healthScore.level)}
            </Tag>
            <Progress
              percent={healthScore.totalScore}
              strokeColor={getHealthLevelColor(healthScore.level)}
              size="small"
              showInfo={false}
              style={{ width: '100%' }}
            />
          </div>
        </Card>
      </Col>
    </Row>
  );
};

export default SummaryCards;
