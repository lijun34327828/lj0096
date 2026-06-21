import React, { useState, useEffect } from 'react';
import {
  Card, Table, Tag, Button, Space, Badge, Tooltip, Modal,
  Row, Col, Descriptions, Statistic, Empty, Dropdown, Menu,
  message
} from 'antd';
import {
  WarningOutlined, AlertOutlined, FireOutlined,
  CalendarOutlined, AuditOutlined, ClockCircleOutlined,
  PlayCircleOutlined, CheckCircleOutlined, CloseCircleOutlined,
  ThunderboltOutlined, DashboardOutlined
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import {
  WarningRecord, WorkOrder, WorkOrderStatus, WarningType,
  Granularity, FilterCondition
} from '../types';
import {
  getWarningLevelColor, getWarningTypeText,
  fetchWorkOrders, updateWorkOrderStatus, getWorkOrderStatusText,
  getWorkOrderStatusColor, getGranularityText
} from '../api';

interface WarningPanelProps {
  warnings: WarningRecord[];
  filter: FilterCondition;
  onOpenWorkOrders?: () => void;
  autoRefreshSignal?: number;
}

const WarningPanel: React.FC<WarningPanelProps> = ({
  warnings, filter, onOpenWorkOrders, autoRefreshSignal
}) => {
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [detailModal, setDetailModal] = useState<WarningRecord | null>(null);
  const [updating, setUpdating] = useState(false);
  const [flowTarget, setFlowTarget] = useState<{ order: WorkOrder; target: WorkOrderStatus } | null>(null);

  const loadWorkOrders = async () => {
    setLoading(true);
    try {
      const data = await fetchWorkOrders({
        status: ['pending', 'processing']
      });
      setWorkOrders(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWorkOrders();
  }, [autoRefreshSignal, warnings.length]);

  const relatedWorkOrder = (w: WarningRecord): WorkOrder | undefined => {
    return workOrders.find(wo =>
      wo.warningType === w.warningType &&
      wo.granularity === w.granularity &&
      wo.periodKey === w.periodKey &&
      (!w.category || !wo.category || wo.category === w.category) &&
      (!w.arrivalBatch || !wo.arrivalBatch || wo.arrivalBatch === w.arrivalBatch) &&
      (!w.pickupCycle || !wo.pickupCycle || wo.pickupCycle === w.pickupCycle)
    );
  };

  const warningTypeIcon = (t: WarningType) => {
    if (t === 'sales_decline') return <ThunderboltOutlined />;
    if (t === 'overdue_fee_spike') return <FireOutlined />;
    if (t === 'revenue_drop') return <DashboardOutlined />;
    return <WarningOutlined />;
  };

  const stats = {
    red: warnings.filter(w => w.warningLevel === 'red').length,
    yellow: warnings.filter(w => w.warningLevel === 'yellow').length,
    total: warnings.length
  };

  const flowMenu = (order: WorkOrder): MenuProps => {
    const items: MenuProps['items'] = [];
    if (order.status === 'pending') {
      items.push({ key: 'p', icon: <PlayCircleOutlined />, label: '开始处理', onClick: () => setFlowTarget({ order, target: 'processing' }) });
      items.push({ key: 'f', icon: <CloseCircleOutlined />, label: '标记误报', onClick: () => setFlowTarget({ order, target: 'false_alarm' }) });
    }
    if (order.status === 'processing') {
      items.push({ key: 'r', icon: <CheckCircleOutlined />, label: '解决完成', onClick: () => setFlowTarget({ order, target: 'resolved' }) });
      items.push({ key: 'f2', icon: <CloseCircleOutlined />, label: '标记误报', onClick: () => setFlowTarget({ order, target: 'false_alarm' }) });
    }
    return { items };
  };

  const confirmFlow = async () => {
    if (!flowTarget) return;
    setUpdating(true);
    try {
      await updateWorkOrderStatus(flowTarget.order.workOrderId, flowTarget.target);
      message.success(`工单已流转为「${getWorkOrderStatusText(flowTarget.target)}」`);
      setFlowTarget(null);
      await loadWorkOrders();
    } finally {
      setUpdating(false);
    }
  };

  const columns = [
    {
      title: '级别',
      dataIndex: 'warningLevel',
      key: 'warningLevel',
      width: 80,
      render: (v: 'yellow' | 'red') => (
        <Badge
          status={v as any}
          color={getWarningLevelColor(v)}
          text={<Tag color={getWarningLevelColor(v)} style={{ marginLeft: 0 }}>
            {v === 'red' ? '红色预警' : '黄色预警'}
          </Tag>}
        />
      ),
      filters: [
        { text: '红色预警', value: 'red' },
        { text: '黄色预警', value: 'yellow' }
      ],
      onFilter: (v, record) => record.warningLevel === v
    },
    {
      title: '预警类型',
      dataIndex: 'warningType',
      key: 'warningType',
      width: 120,
      filters: [
        { text: '销量下滑', value: 'sales_decline' },
        { text: '逾期飙升', value: 'overdue_fee_spike' },
        { text: '营收下降', value: 'revenue_drop' },
        { text: '销量下降', value: 'quantity_drop' }
      ],
      onFilter: (v, record) => record.warningType === v,
      render: (v: WarningType) => (
        <Tag icon={warningTypeIcon(v)} color={
          v === 'overdue_fee_spike' ? 'orange' :
          v === 'sales_decline' ? 'blue' : 'red'
        }>
          {getWarningTypeText(v)}
        </Tag>
      )
    },
    {
      title: '粒度',
      dataIndex: 'granularity',
      key: 'granularity',
      width: 65,
      render: (v: Granularity) => getGranularityText(v)
    },
    {
      title: '周期',
      dataIndex: 'periodKey',
      key: 'periodKey',
      width: 100
    },
    {
      title: '触发维度',
      key: 'dim',
      width: 220,
      render: (_: any, r: WarningRecord) => (
        <Space direction="vertical" size={0}>
          {r.category && <span style={{ fontSize: 12 }}>品类: <strong>{r.category}</strong></span>}
          {r.arrivalBatch && r.arrivalBatch !== '全部' && <span style={{ fontSize: 11, color: '#8c8c8c' }}>批次: {r.arrivalBatch}</span>}
          {r.pickupCycle && r.pickupCycle !== '全部' && <span style={{ fontSize: 11, color: '#8c8c8c' }}>周期: {r.pickupCycle}</span>}
          {!r.category && <span style={{ fontSize: 12, color: '#8c8c8c' }}>全局</span>}
        </Space>
      )
    },
    {
      title: '触发描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (v: string, r: WarningRecord) => (
        <Tooltip title={v}>
          <a onClick={() => setDetailModal(r)}>{v}</a>
        </Tooltip>
      )
    },
    {
      title: '指标对比',
      key: 'metric',
      width: 120,
      align: 'right' as const,
      render: (_: any, r: WarningRecord) => (
        <Space direction="vertical" size={0} align="end">
          <span style={{ fontSize: 12 }}>
            当前: <strong style={{ color: getWarningLevelColor(r.warningLevel) }}>
              {r.warningType.includes('overdue')
                ? `¥${r.metricValue.toFixed(2)}`
                : `${r.metricValue.toFixed(1)}%`}
            </strong>
          </span>
          <span style={{ fontSize: 10, color: '#8c8c8c' }}>
            阈值: {r.warningType.includes('overdue')
              ? `¥${r.threshold.toFixed(2)}`
              : `${r.threshold.toFixed(1)}%`}
          </span>
        </Space>
      )
    },
    {
      title: '关联工单',
      key: 'wo',
      width: 180,
      render: (_: any, r: WarningRecord) => {
        const wo = relatedWorkOrder(r);
        if (!wo) {
          return (
            <Tooltip title="此预警已自动生成工单，可能已关闭或维度匹配不完全">
              <Tag style={{ background: '#fafafa', color: '#8c8c8c', border: '1px dashed #d9d9d9' }}>
                无未关闭工单
              </Tag>
            </Tooltip>
          );
        }
        return (
          <Space direction="vertical" size={0}>
            <Space>
              <Tag color={getWorkOrderStatusColor(wo.status)} icon={<ClockCircleOutlined />}>
                {getWorkOrderStatusText(wo.status)}
              </Tag>
            </Space>
            <code style={{ fontSize: 10, color: '#8c8c8c' }}>{wo.workOrderId.slice(-10)}</code>
            <Dropdown menu={flowMenu(wo)} disabled={wo.status === 'resolved' || wo.status === 'false_alarm'}>
              <Button size="small" type="text">
                <AuditOutlined /> 流转
              </Button>
            </Dropdown>
          </Space>
        );
      }
    },
    {
      title: '触发日期',
      dataIndex: 'triggerDate',
      key: 'triggerDate',
      width: 110,
      render: (v: string) => <span style={{ fontSize: 12 }}>{v}</span>,
      sorter: (a: WarningRecord, b: WarningRecord) =>
        new Date(a.triggerDate).getTime() - new Date(b.triggerDate).getTime(),
      defaultSortOrder: 'descend' as const
    }
  ];

  return (
    <>
      <Card
        title={
          <Space wrap>
            <AlertOutlined style={{ color: '#ff4d4f' }} />
            <span>智能预警中心</span>
            <Badge count={stats.red} style={{ backgroundColor: '#ff4d4f' }} />
            <Badge count={stats.yellow} style={{ backgroundColor: '#faad14' }} />
          </Space>
        }
        extra={
          <Space wrap>
            <Tag color="red">红色: {stats.red}</Tag>
            <Tag color="gold">黄色: {stats.yellow}</Tag>
            <Button icon={<AuditOutlined />} onClick={onOpenWorkOrders}>
              工单管理
            </Button>
            <Button size="small" onClick={loadWorkOrders} loading={loading}>
              刷新工单
            </Button>
          </Space>
        }
        style={{ marginBottom: 16 }}
      >
        <Row gutter={16} style={{ marginBottom: 12 }}>
          <Col xs={24} sm={6}>
            <Statistic
              title="当前预警总数"
              value={stats.total}
              valueStyle={{ color: '#fa541c' }}
              prefix={<WarningOutlined />}
            />
          </Col>
          <Col xs={24} sm={6}>
            <Statistic
              title="红色预警（高危）"
              value={stats.red}
              valueStyle={{ color: '#ff4d4f' }}
              prefix={<FireOutlined />}
            />
          </Col>
          <Col xs={24} sm={6}>
            <Statistic
              title="黄色预警（关注）"
              value={stats.yellow}
              valueStyle={{ color: '#faad14' }}
              prefix={<AlertOutlined />}
            />
          </Col>
          <Col xs={24} sm={6}>
            <Statistic
              title="待处理工单"
              value={workOrders.filter(w => w.status === 'pending').length}
              valueStyle={{ color: '#1890ff' }}
              prefix={<ClockCircleOutlined />}
            />
          </Col>
        </Row>
        <div style={{ marginBottom: 12 }}>
          <Tag color="blue">幂等开单：同维度+同类型+同周期，未关闭工单不重复开单</Tag>
          <Tag color="purple">状态流转：待处理 → 处理中 → 已解决 / 误报</Tag>
        </div>

        <Table<WarningRecord>
          rowKey={(r) => `${r.warningType}-${r.granularity}-${r.periodKey}-${r.category || ''}-${r.arrivalBatch || ''}-${r.pickupCycle || ''}`}
          columns={columns}
          dataSource={warnings}
          pagination={{ pageSize: 8, showSizeChanger: true }}
          scroll={{ x: 1400 }}
          size="middle"
          locale={{ emptyText: <Empty description="🎉 暂无预警，经营状况良好" /> }}
        />
      </Card>

      <Modal
        title={
          <Space>
            <CalendarOutlined />
            <span>预警详情（固定公式可核对）</span>
          </Space>
        }
        open={!!detailModal}
        onCancel={() => setDetailModal(null)}
        footer={
          <Button type="primary" onClick={() => setDetailModal(null)}>
            知道了
          </Button>
        }
        width={680}
      >
        {detailModal && (
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="预警类型">
              <Tag icon={warningTypeIcon(detailModal.warningType)}>
                {getWarningTypeText(detailModal.warningType)}
              </Tag>
              <Tag color={getWarningLevelColor(detailModal.warningLevel)}>
                {detailModal.warningLevel === 'red' ? '红色预警' : '黄色预警'}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="统计粒度 / 周期">
              {getGranularityText(detailModal.granularity)} · {detailModal.periodKey}
            </Descriptions.Item>
            <Descriptions.Item label="触发维度">
              <Space direction="vertical" size={0}>
                <div>品类: <strong>{detailModal.category || '全部'}</strong></div>
                <div>到货批次: <strong>{detailModal.arrivalBatch || '全部'}</strong></div>
                <div>取货周期: <strong>{detailModal.pickupCycle || '全部'}</strong></div>
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label="触发描述">{detailModal.description}</Descriptions.Item>
            <Descriptions.Item label="指标对比">
              <Row gutter={16}>
                <Col span={8}>
                  <div style={{ fontSize: 12, color: '#8c8c8c' }}>实际值</div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: getWarningLevelColor(detailModal.warningLevel) }}>
                    {detailModal.warningType.includes('overdue')
                      ? `¥${detailModal.metricValue.toFixed(2)}`
                      : `${detailModal.metricValue.toFixed(2)}%`}
                  </div>
                </Col>
                <Col span={8}>
                  <div style={{ fontSize: 12, color: '#8c8c8c' }}>阈值</div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: '#1890ff' }}>
                    {detailModal.warningType.includes('overdue')
                      ? `¥${detailModal.threshold.toFixed(2)}`
                      : `${detailModal.threshold.toFixed(2)}%`}
                  </div>
                </Col>
                <Col span={8}>
                  <div style={{ fontSize: 12, color: '#8c8c8c' }}>超限</div>
                  <div style={{ fontSize: 22, fontWeight: 700, color: '#ff4d4f' }}>
                    {detailModal.warningType.includes('overdue')
                      ? `¥${(detailModal.metricValue - detailModal.threshold).toFixed(2)}`
                      : `${(detailModal.metricValue - detailModal.threshold).toFixed(2)}%`}
                  </div>
                </Col>
              </Row>
            </Descriptions.Item>
            <Descriptions.Item label="触发日期">{detailModal.triggerDate}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>

      <Modal
        title={
          <Space>
            <AuditOutlined />
            <span>
              工单状态确认：
              {flowTarget && (
                <>
                  {getWorkOrderStatusText(flowTarget.order.status)}
                  <span style={{ color: '#8c8c8c', margin: '0 4px' }}>→</span>
                  <Tag color={getWorkOrderStatusColor(flowTarget.target)}>
                    {getWorkOrderStatusText(flowTarget.target)}
                  </Tag>
                </>
              )}
            </span>
          </Space>
        }
        open={!!flowTarget}
        onCancel={() => setFlowTarget(null)}
        onOk={confirmFlow}
        okButtonProps={{ loading: updating }}
        okText="确认流转"
        width={520}
      >
        {flowTarget && (
          <Descriptions size="small" bordered column={1}>
            <Descriptions.Item label="工单ID">{flowTarget.order.workOrderId}</Descriptions.Item>
            <Descriptions.Item label="预警类型">
              {getWarningTypeText(flowTarget.order.warningType)}
              <Tag color={getWarningLevelColor(flowTarget.order.warningLevel)}>
                {flowTarget.order.warningLevel === 'red' ? '红色' : '黄色'}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="描述">{flowTarget.order.description}</Descriptions.Item>
          </Descriptions>
        )}
      </Modal>
    </>
  );
};

export default WarningPanel;
