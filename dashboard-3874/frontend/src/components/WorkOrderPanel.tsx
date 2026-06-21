import React, { useState, useEffect } from 'react';
import {
  Card, Table, Tag, Button, Space, Modal, Input, Select,
  Statistic, Row, Col, Tooltip, Dropdown, Menu, message,
  Empty
} from 'antd';
import {
  WarningOutlined, CheckCircleOutlined, ClockCircleOutlined,
  SolutionOutlined, AuditOutlined, CloseCircleOutlined,
  PlayCircleOutlined, StopOutlined, EyeOutlined
} from '@ant-design/icons';
import type { MenuProps } from 'antd';
import {
  WorkOrder, WorkOrderStats, WorkOrderStatus,
  WarningType, WarningRecord, Granularity
} from '../types';
import {
  fetchWorkOrders, fetchWorkOrderStats, updateWorkOrderStatus,
  getWorkOrderStatusText, getWorkOrderStatusColor,
  getWarningTypeText, getWarningLevelColor, getGranularityText
} from '../api';

interface WorkOrderPanelProps {
  onClose?: () => void;
}

const WorkOrderPanel: React.FC<WorkOrderPanelProps> = ({ onClose }) => {
  const [orders, setOrders] = useState<WorkOrder[]>([]);
  const [stats, setStats] = useState<WorkOrderStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [filters, setFilters] = useState<{
    status?: WorkOrderStatus[];
    warningType?: WarningType[];
    warningLevel?: ('yellow' | 'red')[];
  }>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [remarkModal, setRemarkModal] = useState<{
    open: boolean;
    order: WorkOrder | null;
    targetStatus: WorkOrderStatus | null;
    remark: string;
    assignedTo: string;
  }>({ open: false, order: null, targetStatus: null, remark: '', assignedTo: '' });

  const loadData = async () => {
    setLoading(true);
    try {
      const [data, statsData] = await Promise.all([
        fetchWorkOrders(filters),
        fetchWorkOrderStats()
      ]);
      setOrders(data);
      setStats(statsData);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters]);

  const confirmStatusUpdate = (order: WorkOrder, targetStatus: WorkOrderStatus) => {
    setRemarkModal({
      open: true,
      order,
      targetStatus,
      remark: '',
      assignedTo: order.assignedTo || ''
    });
  };

  const handleUpdate = async () => {
    if (!remarkModal.order || !remarkModal.targetStatus) return;
    setUpdatingId(remarkModal.order.workOrderId);
    try {
      await updateWorkOrderStatus(
        remarkModal.order.workOrderId,
        remarkModal.targetStatus,
        {
          remark: remarkModal.remark,
          assignedTo: remarkModal.assignedTo
        }
      );
      message.success(`工单状态已更新为「${getWorkOrderStatusText(remarkModal.targetStatus)}」`);
      setRemarkModal({ open: false, order: null, targetStatus: null, remark: '', assignedTo: '' });
      await loadData();
    } finally {
      setUpdatingId(null);
    }
  };

  const actionMenu = (order: WorkOrder): MenuProps => {
    const items: MenuProps['items'] = [];
    if (order.status === 'pending') {
      items.push({
        key: 'processing',
        icon: <PlayCircleOutlined />,
        label: '开始处理',
        onClick: () => confirmStatusUpdate(order, 'processing')
      });
      items.push({
        key: 'false_alarm',
        icon: <CloseCircleOutlined />,
        label: '标记为误报',
        onClick: () => confirmStatusUpdate(order, 'false_alarm')
      });
    }
    if (order.status === 'processing') {
      items.push({
        key: 'resolved',
        icon: <CheckCircleOutlined />,
        label: '解决完成',
        onClick: () => confirmStatusUpdate(order, 'resolved')
      });
      items.push({
        key: 'false_alarm',
        icon: <CloseCircleOutlined />,
        label: '标记为误报',
        onClick: () => confirmStatusUpdate(order, 'false_alarm')
      });
    }
    if (order.status === 'resolved' || order.status === 'false_alarm') {
      items.push({
        key: 'reopen',
        icon: <ClockCircleOutlined />,
        label: '重新打开',
        disabled: true,
        onClick: () => {}
      });
    }
    return { items };
  };

  const columns = [
    {
      title: '工单ID',
      dataIndex: 'workOrderId',
      key: 'workOrderId',
      width: 180,
      render: (v: string) => <a><code style={{ fontSize: 11 }}>{v}</code></a>
    },
    {
      title: '预警类型',
      dataIndex: 'warningType',
      key: 'warningType',
      width: 110,
      filters: [
        { text: '销量下滑', value: 'sales_decline' },
        { text: '逾期费飙升', value: 'overdue_fee_spike' },
        { text: '营收下降', value: 'revenue_drop' },
        { text: '销量下降', value: 'quantity_drop' }
      ],
      onFilter: (v, record) => record.warningType === v,
      render: (v: WarningType) => (
        <Tag color={v === 'overdue_fee_spike' ? 'orange' : v === 'sales_decline' ? 'blue' : 'red'}>
          {getWarningTypeText(v)}
        </Tag>
      )
    },
    {
      title: '级别',
      dataIndex: 'warningLevel',
      key: 'warningLevel',
      width: 80,
      render: (v: 'yellow' | 'red') => (
        <Tag color={getWarningLevelColor(v)}>
          {v === 'red' ? '红色' : '黄色'}
        </Tag>
      )
    },
    {
      title: '粒度',
      dataIndex: 'granularity',
      key: 'granularity',
      width: 70,
      render: (v: Granularity) => getGranularityText(v)
    },
    {
      title: '维度（品类/批次/周期）',
      key: 'dim',
      width: 200,
      render: (_: any, r: WorkOrder) => (
        <Space direction="vertical" size={0}>
          {r.category && <span style={{ fontSize: 12 }}>品类: <strong>{r.category}</strong></span>}
          {r.arrivalBatch && <span style={{ fontSize: 11, color: '#8c8c8c' }}>批次: {r.arrivalBatch}</span>}
          {r.pickupCycle && <span style={{ fontSize: 11, color: '#8c8c8c' }}>周期: {r.pickupCycle}</span>}
        </Space>
      )
    },
    {
      title: '触发描述',
      dataIndex: 'description',
      key: 'description',
      ellipsis: true,
      render: (v: string) => <Tooltip title={v}>{v}</Tooltip>
    },
    {
      title: '指标值',
      key: 'metric',
      width: 100,
      align: 'right' as const,
      render: (_: any, r: WorkOrder) => (
        <Space direction="vertical" size={0} align="end">
          <span>当前: <strong>{r.warningType.includes('overdue') ? `¥${r.metricValue.toFixed(2)}` : `${r.metricValue.toFixed(1)}%`}</strong></span>
          <span style={{ fontSize: 10, color: '#8c8c8c' }}>阈值: {r.warningType.includes('overdue') ? `¥${r.threshold.toFixed(2)}` : `${r.threshold.toFixed(1)}%`}</span>
        </Space>
      )
    },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      filters: [
        { text: '待处理', value: 'pending' },
        { text: '处理中', value: 'processing' },
        { text: '已解决', value: 'resolved' },
        { text: '误报', value: 'false_alarm' }
      ],
      onFilter: (v, record) => record.status === v,
      render: (v: WorkOrderStatus) => (
        <Tag color={getWorkOrderStatusColor(v)} icon={
          v === 'pending' ? <ClockCircleOutlined /> :
          v === 'processing' ? <PlayCircleOutlined /> :
          v === 'resolved' ? <CheckCircleOutlined /> : <StopOutlined />
        }>
          {getWorkOrderStatusText(v)}
        </Tag>
      )
    },
    {
      title: '创建时间',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 150,
      render: (v: string) => new Date(v).toLocaleString('zh-CN')
    },
    {
      title: '处理时长',
      dataIndex: 'processingDurationMinutes',
      key: 'duration',
      width: 100,
      align: 'right' as const,
      render: (v?: number) => v === undefined ? <span style={{ color: '#bfbfbf' }}>-</span>
        : v < 60 ? `${v.toFixed(0)}分钟` : `${(v / 60).toFixed(1)}小时`
    },
    {
      title: '操作',
      key: 'action',
      width: 130,
      fixed: 'right' as const,
      render: (_: any, r: WorkOrder) => (
        <Dropdown menu={actionMenu(r)} disabled={r.status === 'resolved' || r.status === 'false_alarm'}>
          <Button size="small" type="primary" loading={updatingId === r.workOrderId}>
            <EyeOutlined /> 流转
          </Button>
        </Dropdown>
      )
    }
  ];

  return (
    <>
      <Card
        title={
          <Space>
            <AuditOutlined />
            <span>预警工单闭环管理</span>
            {onClose && (
              <Button size="small" onClick={onClose} icon={<StopOutlined />}>
                返回面板
              </Button>
            )}
          </Space>
        }
        extra={
          <Space>
            <Button onClick={loadData} icon={<SolutionOutlined />}>刷新</Button>
          </Space>
        }
        style={{ marginBottom: 16 }}
      >
        {stats && (
          <Row gutter={16} style={{ marginBottom: 16 }}>
            <Col span={3}>
              <Statistic title="总工单" value={stats.total} prefix={<WarningOutlined />} />
            </Col>
            <Col span={3}>
              <Statistic title="待处理" value={stats.pending} valueStyle={{ color: '#faad14' }} />
            </Col>
            <Col span={3}>
              <Statistic title="处理中" value={stats.processing} valueStyle={{ color: '#1890ff' }} />
            </Col>
            <Col span={3}>
              <Statistic title="已解决" value={stats.resolved} valueStyle={{ color: '#52c41a' }} />
            </Col>
            <Col span={3}>
              <Statistic title="误报" value={stats.falseAlarm} valueStyle={{ color: '#8c8c8c' }} />
            </Col>
            <Col span={3}>
              <Statistic
                title="预警准确率"
                value={stats.accuracyRate}
                precision={1}
                suffix="%"
                valueStyle={{ color: stats.accuracyRate >= 80 ? '#52c41a' : '#ff4d4f' }}
                prefix={<CheckCircleOutlined />}
              />
            </Col>
            <Col span={3}>
              <Statistic
                title="平均处理时长"
                value={stats.avgProcessingMinutes}
                precision={0}
                suffix={stats.avgProcessingMinutes < 60 ? '分钟' : '小时'}
                formatter={v => stats.avgProcessingMinutes < 60 ? v : (stats.avgProcessingMinutes / 60).toFixed(1)}
                prefix={<ClockCircleOutlined />}
              />
            </Col>
            <Col span={3}>
              <Tag color="blue" style={{ marginTop: 8, padding: '4px 12px' }}>
                公式：准确率 = 已解决 / (已解决 + 误报)
              </Tag>
            </Col>
          </Row>
        )}

        <Table<WorkOrder>
          rowKey="workOrderId"
          columns={columns}
          dataSource={orders}
          loading={loading}
          pagination={{ pageSize: 15, showSizeChanger: true }}
          scroll={{ x: 1500 }}
          locale={{ emptyText: <Empty description="暂无工单数据" /> }}
        />
      </Card>

      <Modal
        title={
          <Space>
            <AuditOutlined />
            <span>
              工单状态流转：
              {remarkModal.order &&
                ` ${getWorkOrderStatusText(remarkModal.order.status)}`}
              →
              {remarkModal.targetStatus &&
                <Tag color={getWorkOrderStatusColor(remarkModal.targetStatus)}>
                  {getWorkOrderStatusText(remarkModal.targetStatus)}
                </Tag>}
            </span>
          </Space>
        }
        open={remarkModal.open}
        onCancel={() => setRemarkModal({ open: false, order: null, targetStatus: null, remark: '', assignedTo: '' })}
        onOk={handleUpdate}
        okText="确认流转"
        okButtonProps={{ loading: !!updatingId }}
        width={600}
      >
        {remarkModal.order && (
          <Space direction="vertical" style={{ width: '100%' }} size="large">
            <div>
              <Tag>{remarkModal.order.workOrderId}</Tag>
              <Tag color={getWarningLevelColor(remarkModal.order.warningLevel)}>
                {getWarningTypeText(remarkModal.order.warningType)}
              </Tag>
              <span>{remarkModal.order.description}</span>
            </div>
            <div>
              <div style={{ marginBottom: 8 }}><strong>处理人 / 责任人</strong>（可选）</div>
              <Input
                placeholder="请输入处理人姓名或工号"
                value={remarkModal.assignedTo}
                onChange={e => setRemarkModal({ ...remarkModal, assignedTo: e.target.value })}
              />
            </div>
            <div>
              <div style={{ marginBottom: 8 }}>
                <strong>备注说明</strong>
                {remarkModal.targetStatus !== 'processing' &&
                  <span style={{ color: '#ff4d4f' }}>* 必填</span>}
              </div>
              <Input.TextArea
                rows={4}
                placeholder={
                  remarkModal.targetStatus === 'resolved'
                    ? '请填写解决方案，便于复盘...'
                    : remarkModal.targetStatus === 'false_alarm'
                      ? '请填写判定误报的原因...'
                      : '可选：描述当前进展'
                }
                value={remarkModal.remark}
                onChange={e => setRemarkModal({ ...remarkModal, remark: e.target.value })}
              />
            </div>
          </Space>
        )}
      </Modal>
    </>
  );
};

export default WorkOrderPanel;
