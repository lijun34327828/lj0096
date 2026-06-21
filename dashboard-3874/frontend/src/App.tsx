import React, { useEffect, useState } from 'react';
import { Layout, Typography, Space, Spin, ConfigProvider, Tag, Button, Modal, Descriptions, Divider } from 'antd';
import { DashboardOutlined, InfoCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';

import SummaryCards from './components/SummaryCards';
import WarningPanel from './components/WarningPanel';
import StatsTable from './components/StatsTable';
import FilterPanel from './components/FilterPanel';
import TrendChart from './components/TrendChart';

import { DashboardData, FilterCondition, FormulaMeta } from './types';
import { fetchDashboard, fetchDimensions, fetchFormulas } from './api';

const { Header, Content } = Layout;
const { Title, Text } = Typography;

const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [dimensions, setDimensions] = useState({
    categories: [] as string[],
    arrivalBatches: [] as string[],
    pickupCycles: [] as string[]
  });
  const [formulas, setFormulas] = useState<Record<string, FormulaMeta>>({});
  const [filter, setFilter] = useState<FilterCondition>({});
  const [formulaModal, setFormulaModal] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [data, dims, forms] = await Promise.all([
        fetchDashboard(filter),
        fetchDimensions(),
        fetchFormulas()
      ]);
      setDashboardData(data);
      setDimensions(dims);
      setFormulas(forms.formulas);
    } catch (error) {
      console.error('加载数据失败:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filter]);

  const handleFilterChange = (newFilter: FilterCondition) => {
    setFilter(newFilter);
  };

  const handleRefresh = () => {
    loadData();
  };

  const redWarningCount = dashboardData?.warnings.filter(w => w.warningLevel === 'red').length || 0;
  const yellowWarningCount = dashboardData?.warnings.filter(w => w.warningLevel === 'yellow').length || 0;

  return (
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: '#1890ff',
        },
      }}
    >
      <Layout style={{ minHeight: '100vh', background: '#f0f2f5' }}>
        <Header style={{
          background: '#fff',
          padding: '0 24px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <Space>
            <DashboardOutlined style={{ fontSize: 24, color: '#1890ff' }} />
            <Title level={4} style={{ margin: 0 }}>生鲜经营数据面板</Title>
            <Tag color="blue">3874</Tag>
          </Space>
          <Space>
            {redWarningCount > 0 && (
              <Tag color="red">红色预警: {redWarningCount}</Tag>
            )}
            {yellowWarningCount > 0 && (
              <Tag color="orange">黄色预警: {yellowWarningCount}</Tag>
            )}
            <Button
              icon={<InfoCircleOutlined />}
              onClick={() => setFormulaModal(true)}
            >
              计算公式
            </Button>
            {dashboardData && (
              <Text type="secondary">
                数据更新: {dayjs(dashboardData.lastUpdated).format('YYYY-MM-DD HH:mm:ss')}
              </Text>
            )}
          </Space>
        </Header>

        <Content style={{ padding: 24 }}>
          <Spin spinning={loading} tip="加载中...">
            {dashboardData && (
              <>
                <SummaryCards data={dashboardData.summary} />

                <WarningPanel warnings={dashboardData.warnings} formulas={formulas} />

                <FilterPanel
                  dimensions={dimensions}
                  formulas={formulas}
                  onFilterChange={handleFilterChange}
                  onRefresh={handleRefresh}
                  currentFilter={filter}
                />

                <StatsTable
                  categoryStats={dashboardData.categoryStats}
                  batchStats={dashboardData.batchStats}
                  cycleStats={dashboardData.cycleStats}
                  warnings={dashboardData.warnings}
                />

                <TrendChart dailyTrend={dashboardData.dailyTrend} />
              </>
            )}
          </Spin>
        </Content>

        <Modal
          title="固定计算公式说明"
          open={formulaModal}
          onCancel={() => setFormulaModal(false)}
          footer={null}
          width={700}
        >
          <Text type="secondary" style={{ marginBottom: 16, display: 'block' }}>
            所有面板数值计算均遵循以下固定公式，管理人员可据此手工汇总订单明细进行核对。
          </Text>
          {Object.entries(formulas).map(([key, formula]) => (
            <div key={key} style={{ marginBottom: 16 }}>
              <Divider orientation="left" style={{ margin: '8px 0' }}>
                <Text strong>{formula.name}</Text>
              </Divider>
              <Descriptions size="small" column={1}>
                <Descriptions.Item label="公式">
                  <code style={{ background: '#f6ffed', padding: '2px 8px', borderRadius: 4 }}>
                    {formula.formula}
                  </code>
                </Descriptions.Item>
                <Descriptions.Item label="说明">{formula.description}</Descriptions.Item>
                <Descriptions.Item label="示例">
                  <span style={{ background: '#e6f7ff', padding: '8px 12px', borderRadius: 4, display: 'block' }}>
                    {formula.example}
                  </span>
                </Descriptions.Item>
              </Descriptions>
            </div>
          ))}
        </Modal>
      </Layout>
    </ConfigProvider>
  );
};

export default App;
