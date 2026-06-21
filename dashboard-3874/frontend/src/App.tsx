import React, { useState, useEffect, useCallback } from 'react';
import {
  Layout, Typography, Spin, ConfigProvider, Tabs, Space, Tag,
  message, Button, FloatButton
} from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'dayjs/locale/zh-cn';
import dayjs from 'dayjs';
import {
  DashboardOutlined, WarningOutlined, AuditOutlined,
  SearchOutlined, BugOutlined, ReloadOutlined
} from '@ant-design/icons';
import type { TabsProps } from 'antd';
import FilterPanel from './components/FilterPanel';
import SummaryCards from './components/SummaryCards';
import TrendChart from './components/TrendChart';
import DrillDownTable from './components/DrillDownTable';
import WarningPanel from './components/WarningPanel';
import WorkOrderPanel from './components/WorkOrderPanel';
import {
  fetchDashboard, fetchDimensions, fetchFormulas, formatMoney
} from './api';
import {
  DashboardData, FilterCondition, Granularity, FormulaMeta,
  HealthScoreConfig
} from './types';

const { Header, Content, Footer } = Layout;
const { Title } = Typography;

dayjs.locale('zh-cn');

const App: React.FC = () => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<DashboardData | null>(null);
  const [dimensions, setDimensions] = useState({
    categories: [] as string[],
    arrivalBatches: [] as string[],
    pickupCycles: [] as string[]
  });
  const [formulas, setFormulas] = useState<Record<string, FormulaMeta>>({});
  const [defaultHealthConfig, setDefaultHealthConfig] = useState<HealthScoreConfig>({
    revenueMomWeight: 0.3, quantityMomWeight: 0.3,
    overdueRatioWeight: 0.2, warningCountWeight: 0.2,
    revenueMomTarget: 5, quantityMomTarget: 5,
    overdueRatioTarget: 2, warningCountTarget: 3
  });
  const [filter, setFilter] = useState<FilterCondition>({ granularity: 'week' });
  const [granularity, setGranularity] = useState<Granularity>('week');
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [lastRefresh, setLastRefresh] = useState<number>(0);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dashboardData, dimsData, formulasData] = await Promise.all([
        fetchDashboard(filter),
        fetchDimensions(),
        fetchFormulas()
      ]);
      setData(dashboardData);
      setDimensions(dimsData);
      setFormulas(formulasData.formulas);
      setDefaultHealthConfig(formulasData.defaultHealthConfig);
      setGranularity(dashboardData.granularity);
    } catch (err: any) {
      console.error(err);
      setError(err?.message || '数据加载失败');
      message.error('数据加载失败：' + (err?.message || '未知错误'));
    } finally {
      setLoading(false);
      setLastRefresh(Date.now());
    }
  }, [filter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleFilterChange = (newFilter: FilterCondition) => {
    if (newFilter.granularity) {
      setGranularity(newFilter.granularity);
    }
    setFilter(newFilter);
  };

  const dashboardTab: TabsProps['items'] = [{
    key: 'dashboard',
    label: (
      <Space>
        <DashboardOutlined />
        <span>经营数据面板</span>
        {data && <Tag color="blue">{data.drillDownTree.length} 品类</Tag>}
      </Space>
    ),
    children: (
      <Spin spinning={loading} tip="加载数据中...">
        {error ? (
          <div style={{ padding: 32, textAlign: 'center', color: '#ff4d4f' }}>
            <BugOutlined style={{ fontSize: 48, marginBottom: 12 }} />
            <div>加载出错: {error}</div>
            <Button type="primary" onClick={loadData} style={{ marginTop: 16 }}>
              重新加载
            </Button>
          </div>
        ) : data ? (
          <>
            <SummaryCards
              data={data.summary}
              granularity={data.granularity}
              periodInfo={data.periodInfo}
              healthScore={data.healthScore}
            />
            <DrillDownTable
              data={data.drillDownTree}
              granularity={data.granularity}
              filter={filter}
              defaultAttribution={data.attribution}
            />
            <WarningPanel
              warnings={data.warnings}
              filter={filter}
              onOpenWorkOrders={() => setActiveTab('workorders')}
              autoRefreshSignal={lastRefresh}
            />
            <TrendChart
              dailyTrend={data.dailyTrend}
              granularity={data.granularity}
              periodInfo={data.periodInfo}
            />
            <div style={{ padding: '8px 0', textAlign: 'right', color: '#8c8c8c', fontSize: 12 }}>
              数据更新时间：{new Date(data.lastUpdated).toLocaleString('zh-CN')}
            </div>
          </>
        ) : null}
      </Spin>
    )
  }, {
    key: 'workorders',
    label: (
      <Space>
        <AuditOutlined />
        <span>工单闭环管理</span>
      </Space>
    ),
    children: (
      <WorkOrderPanel onClose={() => setActiveTab('dashboard')} />
    )
  }];

  return (
    <ConfigProvider locale={zhCN} theme={{
      token: {
        colorPrimary: '#1890ff',
        borderRadius: 6,
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif'
      }
    }}>
      <Layout style={{ minHeight: '100vh', background: '#f5f7fa' }}>
        <Header
          style={{
            background: '#ffffff',
            borderBottom: '1px solid #e8e8e8',
            padding: '0 24px',
            position: 'sticky',
            top: 0,
            zIndex: 100,
            boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: '100%' }}>
            <Space size="large">
              <Space size="middle">
                <div
                  style={{
                    width: 40, height: 40, borderRadius: 10,
                    background: 'linear-gradient(135deg, #1890ff 0%, #722ed1 100%)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: 'white', fontSize: 22, fontWeight: 700,
                    boxShadow: '0 4px 12px rgba(24,144,255,0.25)'
                  }}>
                  鲜
                </div>
                <div>
                  <Title level={4} style={{ margin: 0, fontSize: 20 }}>
                    生鲜经营数据分析面板
                  </Title>
                  <div style={{ fontSize: 11, color: '#8c8c8c', marginTop: 2 }}>
                    Fresh BI Dashboard · 多周期对比 · 贡献归因 · 健康度 · 工单闭环
                  </div>
                </div>
              </Space>
              <Space size="small" wrap>
                <Tag color="blue">8876 聚合计算</Tag>
                <Tag color="purple">3874 编排展示</Tag>
                <Tag icon={<SearchOutlined />} color="green">
                  可核对公式：环比/同比/贡献度/健康度
                </Tag>
              </Space>
            </Space>
            <Space>
              {data && (
                <Tag style={{ fontSize: 12, padding: '4px 10px' }}>
                  营收 {formatMoney(data.summary.totalRevenue)}
                </Tag>
              )}
              <Button
                icon={<ReloadOutlined />}
                onClick={loadData}
                loading={loading}
              >
                刷新
              </Button>
            </Space>
          </div>
        </Header>

        <Content style={{ padding: '20px 24px 0 24px', maxWidth: 2000, margin: '0 auto', width: '100%' }}>
          <FilterPanel
            dimensions={dimensions}
            formulas={formulas}
            onFilterChange={handleFilterChange}
            onRefresh={loadData}
            currentFilter={filter}
            granularity={granularity}
            onGranularityChange={setGranularity}
            defaultHealthConfig={defaultHealthConfig}
          />

          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            items={dashboardTab}
            size="large"
            style={{ marginBottom: 0 }}
          />
        </Content>

        <Footer
          style={{
            textAlign: 'center',
            background: '#ffffff',
            padding: '12px 24px',
            borderTop: '1px solid #f0f0f0',
            color: '#8c8c8c',
            fontSize: 12
          }}
        >
          <Space size="large" wrap>
            <span>© 2025 生鲜经营数据分析平台</span>
            <span>
              架构：8876=聚合计算层（LRU缓存+事务+索引） · 3874=编排展示层（下钻树+归因+健康度+工单闭环）
            </span>
          </Space>
        </Footer>

        <FloatButton.Group shape="circle" style={{ right: 24 }}>
          <FloatButton.BackTop visibilityHeight={400} />
          <FloatButton
            icon={<BugOutlined />}
            tooltip="开发调试信息"
            onClick={() => message.info(`当前 filter: ${JSON.stringify(filter, null, 2)}`)}
          />
        </FloatButton.Group>
      </Layout>
    </ConfigProvider>
  );
};

export default App;
