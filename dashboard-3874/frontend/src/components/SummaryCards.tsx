import React from 'react';
import { Card, Row, Col, Statistic, Tag } from 'antd';
import { RiseOutlined, FallOutlined, ShoppingOutlined, DollarOutlined, WarningOutlined, FileTextOutlined } from '@ant-design/icons';
import { DashboardData } from '../types';
import { formatMoney, formatQuantity, formatPercent, getMomColor } from '../api';

interface SummaryCardsProps {
  data: DashboardData['summary'];
}

const SummaryCards: React.FC<SummaryCardsProps> = ({ data }) => {
  const momIconRevenue = data.revenueMom >= 0 ? <RiseOutlined /> : <FallOutlined />;
  const momIconQuantity = data.quantityMom >= 0 ? <RiseOutlined /> : <FallOutlined />;

  return (
    <Row gutter={[16, 16]}>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <DollarOutlined style={{ color: '#1890ff' }} />
                本周营收
              </span>
            }
            value={data.totalRevenue}
            precision={2}
            prefix="¥"
            valueStyle={{ color: '#1890ff' }}
            suffix={
              <Tag color={data.revenueMom >= 0 ? 'green' : 'red'} style={{ marginLeft: 8 }}>
                {momIconRevenue} {formatPercent(data.revenueMom)}
              </Tag>
            }
          />
          <div style={{ color: '#8c8c8c', fontSize: 12, marginTop: 8 }}>
            环比上周 {formatPercent(data.revenueMom)}
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <Card>
          <Statistic
            title={
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShoppingOutlined style={{ color: '#52c41a' }} />
                本周销量
              </span>
            }
            value={data.totalQuantity}
            precision={2}
            suffix="kg"
            valueStyle={{ color: '#52c41a' }}
            suffixStyle={{ fontSize: 16 }}
          />
          <div style={{ marginTop: 8 }}>
            <Tag color={data.quantityMom >= 0 ? 'green' : 'red'}>
              {momIconQuantity} {formatPercent(data.quantityMom)}
            </Tag>
            <span style={{ color: '#8c8c8c', fontSize: 12 }}> 环比上周</span>
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={6}>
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
          <div style={{ color: '#8c8c8c', fontSize: 12, marginTop: 8 }}>
            本周累计逾期扣费
          </div>
        </Card>
      </Col>
      <Col xs={24} sm={12} lg={6}>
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
          <div style={{ color: '#8c8c8c', fontSize: 12, marginTop: 8 }}>
            本周有效订单总数
          </div>
        </Card>
      </Col>
    </Row>
  );
};

export default SummaryCards;
