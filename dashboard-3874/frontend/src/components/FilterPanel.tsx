import React from 'react';
import { Card, Segmented, Row, Col, Form, Select, DatePicker, Button, Space, Tag, Modal, Descriptions, Typography, Divider, InputNumber, Progress } from 'antd';
import {
  FilterOutlined, CalculatorOutlined, ReloadOutlined, CheckCircleOutlined,
  CloseCircleOutlined, SlidersOutlined, CheckSquareOutlined
} from '@ant-design/icons';
import type { FilterCondition, OrderItem, FormulaMeta, VerificationResult, Granularity, HealthScoreConfig, HealthScoreDetail } from '../types';
import {
  verifyManualCalculation, formatMoney, formatQuantity,
  fetchHealthScore, getHealthLevelText, getHealthLevelColor
} from '../api';
import dayjs from 'dayjs';

const { RangePicker } = DatePicker;
const { Option } = Select;
const { Title, Text } = Typography;

interface FilterPanelProps {
  dimensions: {
    categories: string[];
    arrivalBatches: string[];
    pickupCycles: string[];
  };
  formulas: Record<string, FormulaMeta>;
  onFilterChange: (filter: FilterCondition) => void;
  onRefresh: () => void;
  currentFilter: FilterCondition;
  granularity: Granularity;
  onGranularityChange: (g: Granularity) => void;
  defaultHealthConfig: HealthScoreConfig;
}

const FilterPanel: React.FC<FilterPanelProps> = ({
  dimensions, formulas, onFilterChange, onRefresh,
  currentFilter, granularity, onGranularityChange, defaultHealthConfig
}) => {
  const [form] = Form.useForm();
  const [verifyModal, setVerifyModal] = useState(false);
  const [healthModal, setHealthModal] = useState(false);
  const [verifyResult, setVerifyResult] = useState<Record<string, VerificationResult> | null>(null);
  const [manualOrders, setManualOrders] = useState<OrderItem[]>([]);
  const [tempOrder, setTempOrder] = useState({
    orderId: '', quantity: 0, unitPrice: 0, revenue: 0, overdueFee: 0
  });
  const [healthScoreResult, setHealthScoreResult] = useState<HealthScoreDetail | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);

  const [customWeights, setCustomWeights] = useState<HealthScoreConfig>({
    ...defaultHealthConfig
  });

  const handleSubmit = (values: any) => {
    const filter: FilterCondition = { ...currentFilter };
    delete filter.categories;
    delete filter.arrivalBatches;
    delete filter.pickupCycles;
    delete filter.startDate;
    delete filter.endDate;

    if (values.categories && values.categories.length > 0) {
      filter.categories = values.categories;
    }
    if (values.arrivalBatches && values.arrivalBatches.length > 0) {
      filter.arrivalBatches = values.arrivalBatches;
    }
    if (values.pickupCycles && values.pickupCycles.length > 0) {
      filter.pickupCycles = values.pickupCycles;
    }
    if (values.dateRange) {
      filter.startDate = values.dateRange[0].format('YYYY-MM-DD');
      filter.endDate = values.dateRange[1].format('YYYY-MM-DD');
    }
    filter.granularity = granularity;
    onFilterChange(filter);
  };

  const handleReset = () => {
    form.resetFields();
    const resetFilter: FilterCondition = { granularity };
    onFilterChange(resetFilter);
  };

  const addManualOrder = () => {
    if (tempOrder.orderId && tempOrder.quantity > 0) {
      const newOrder: OrderItem = {
        orderId: tempOrder.orderId,
        orderDate: dayjs().format('YYYY-MM-DD'),
        productId: 'MANUAL',
        productName: '手工录入',
        category: currentFilter.categories?.[0] || '全部',
        arrivalBatch: currentFilter.arrivalBatches?.[0] || '全部',
        pickupCycle: currentFilter.pickupCycles?.[0] || '全部',
        quantity: tempOrder.quantity,
        unitPrice: tempOrder.unitPrice,
        revenue: tempOrder.quantity * tempOrder.unitPrice,
        overdueFee: tempOrder.overdueFee
      };
      setManualOrders([...manualOrders, newOrder]);
      setTempOrder({ orderId: '', quantity: 0, unitPrice: 0, revenue: 0, overdueFee: 0 });
    }
  };

  const handleVerify = async () => {
    if (manualOrders.length === 0) return;
    const result = await verifyManualCalculation(currentFilter, manualOrders);
    setVerifyResult(result);
  };

  const handleCustomHealth = async () => {
    setHealthLoading(true);
    try {
      const res = await fetchHealthScore(currentFilter, customWeights);
      setHealthScoreResult(res);
    } finally {
      setHealthLoading(false);
    }
  };

  const activeFilterCount = [
    currentFilter.categories?.length || 0,
    currentFilter.arrivalBatches?.length || 0,
    currentFilter.pickupCycles?.length || 0,
    currentFilter.startDate ? 1 : 0
  ].reduce((a, b) => a + b, 0);

  return (
    <>
      <Card
        title={
          <Space wrap>
            <FilterOutlined />
            <span>筛选条件 & 统计粒度</span>
            <Segmented
              value={granularity}
              onChange={v => {
                onGranularityChange(v as Granularity);
                const newFilter = { ...currentFilter, granularity: v as Granularity };
                onFilterChange(newFilter);
              }}
              options={[
                { label: '按日', value: 'day' },
                { label: '按周', value: 'week' },
                { label: '按月', value: 'month' }
              ]}
            />
            {activeFilterCount > 0 && <Tag color="blue">{activeFilterCount} 个筛选</Tag>}
          </Space>
        }
        extra={
          <Space wrap>
            <Button icon={<SlidersOutlined />} onClick={() => setHealthModal(true)}>
              健康度权重
            </Button>
            <Button icon={<CalculatorOutlined />} onClick={() => setVerifyModal(true)}>
              手工核对
            </Button>
            <Button type="primary" icon={<ReloadOutlined />} onClick={onRefresh}>
              刷新数据
            </Button>
          </Space>
        }
        style={{ marginBottom: 16 }}
      >
        <Form
          form={form}
          layout="inline"
          onFinish={handleSubmit}
          onValuesChange={(_, allValues) => {
            if (Object.keys(allValues).length === 0) return;
            handleSubmit(allValues);
          }}
        >
          <Form.Item name="categories" label="商品品类">
            <Select
              mode="multiple"
              placeholder="选择品类"
              style={{ minWidth: 180 }}
              allowClear
              maxTagCount={2}
            >
              {dimensions.categories.map(cat => (
                <Option key={cat} value={cat}>{cat}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="arrivalBatches" label="到货批次">
            <Select
              mode="multiple"
              placeholder="选择批次"
              style={{ minWidth: 180 }}
              allowClear
              maxTagCount={2}
            >
              {dimensions.arrivalBatches.map(batch => (
                <Option key={batch} value={batch}>{batch}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="pickupCycles" label="取货周期">
            <Select
              mode="multiple"
              placeholder="选择周期"
              style={{ minWidth: 160 }}
              allowClear
              maxTagCount={2}
            >
              {dimensions.pickupCycles.map(cycle => (
                <Option key={cycle} value={cycle}>{cycle}</Option>
              ))}
            </Select>
          </Form.Item>
          <Form.Item name="dateRange" label="日期范围">
            <RangePicker />
          </Form.Item>
          <Form.Item>
            <Space>
              <Button type="primary" htmlType="submit">应用</Button>
              <Button onClick={handleReset}>重置</Button>
            </Space>
          </Form.Item>
        </Form>
      </Card>

      <Modal
        title={<Space><CalculatorOutlined /><span>手工汇总核对（固定公式可核对）</span></Space>}
        open={verifyModal}
        onCancel={() => { setVerifyModal(false); setVerifyResult(null); setManualOrders([]); }}
        width={850}
        footer={null}
      >
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary">
            根据固定计算公式，手工录入订单明细后可核对面板数值是否正确。
          </Text>
        </div>

        <Divider orientation="left">计算公式</Divider>
        <Descriptions size="small" column={1} bordered style={{ marginBottom: 16 }} size="small">
          <Descriptions.Item label="营收">{formulas.revenue?.formula}</Descriptions.Item>
          <Descriptions.Item label="销量">{formulas.quantity?.formula}</Descriptions.Item>
          <Descriptions.Item label="环比">{formulas.mom?.formula}</Descriptions.Item>
          <Descriptions.Item label="同比">{formulas.yoy?.formula}</Descriptions.Item>
          <Descriptions.Item label="贡献度">{formulas.contributionAmount?.formula}</Descriptions.Item>
          <Descriptions.Item label="健康度">{formulas.healthScore?.formula}</Descriptions.Item>
        </Descriptions>

        <Divider orientation="left">录入订单明细</Divider>
        <Space style={{ marginBottom: 16 }} wrap>
          <InputNumber
            placeholder="订单号"
            value={tempOrder.orderId || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, orderId: v?.toString() || '' })}
            style={{ width: 100 }}
          />
          <InputNumber
            placeholder="数量(kg)"
            value={tempOrder.quantity || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, quantity: v || 0 })}
            style={{ width: 110 }}
          />
          <InputNumber
            placeholder="单价(元)"
            value={tempOrder.unitPrice || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, unitPrice: v || 0 })}
            style={{ width: 110 }}
          />
          <InputNumber
            placeholder="逾期费"
            value={tempOrder.overdueFee || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, overdueFee: v || 0 })}
            style={{ width: 90 }}
          />
          <Button type="primary" onClick={addManualOrder}>添加</Button>
        </Space>

        {manualOrders.length > 0 && (
          <>
            <div style={{ marginBottom: 16 }}>
              <Text strong>已录入 {manualOrders.length} 条订单</Text>
            </div>
            <Button type="primary" onClick={handleVerify} block style={{ marginBottom: 16 }}>
              开始核对
            </Button>
          </>
        )}

        {verifyResult && (
          <>
            <Divider orientation="left">核对结果</Divider>
            <Descriptions size="small" column={1} bordered>
              {Object.entries(verifyResult).map(([key, result]) => (
                <Descriptions.Item
                  key={key}
                  label={
                    <Space>
                      {result.isMatch
                        ? <CheckCircleOutlined style={{ color: '#52c41a' }} />
                        : <CloseCircleOutlined style={{ color: '#ff4d4f' }} />}
                      <span>{key}</span>
                    </Space>
                  }
                >
                  <Space direction="vertical">
                    <div>面板数值: <strong>{key.includes('量') ? formatQuantity(result.panelValue) : formatMoney(result.panelValue)}</strong></div>
                    <div>手工计算: <strong>{key.includes('量') ? formatQuantity(result.manualValue) : formatMoney(result.manualValue)}</strong></div>
                    <div>差异: <span style={{ color: result.isMatch ? '#52c41a' : '#ff4d4f' }}>
                      {result.diff >= 0 ? '+' : ''}{key.includes('量') ? formatQuantity(result.diff) : formatMoney(result.diff)}
                      ({result.diffPercent >= 0 ? '+' : ''}{result.diffPercent.toFixed(2)}%)
                    </span></div>
                    <Tag color={result.isMatch ? 'green' : 'red'}>
                      {result.isMatch ? '核对一致 ✓' : '核对不一致 ✗'}
                    </Tag>
                  </Space>
                </Descriptions.Item>
              ))}
            </Descriptions>
          </>
        )}
      </Modal>

      <Modal
        title={<Space><SlidersOutlined /><span>健康度权重自定义（固定公式）</span></Space>}
        open={healthModal}
        onCancel={() => setHealthModal(false)}
        width={700}
        footer={
          <Space>
            <Button onClick={() => setHealthModal(false)}>关闭</Button>
            <Button type="primary" loading={healthLoading} onClick={handleCustomHealth}>
              <CheckSquareOutlined /> 计算得分
            </Button>
          </Space>
        }
      >
        <Text type="secondary" style={{ marginBottom: 16, display: 'block' }}>
          总分 = 营收环比得分×W1 + 销量环比得分×W2 + 逾期占比得分×W3 + 预警条数得分×W4
        </Text>
        <Divider />
        <Row gutter={16}>
          {[
            { k: 'revenueMomWeight', label: '营收环比权重', step: 0.05 },
            { k: 'quantityMomWeight', label: '销量环比权重', step: 0.05 },
            { k: 'overdueRatioWeight', label: '逾期占比权重', step: 0.05 },
            { k: 'warningCountWeight', label: '预警条数权重', step: 0.05 },
          ].map(item => (
            <Col span={12} key={item.k} style={{ marginBottom: 16 }}>
              <Text>{item.label} (当前: {(customWeights as any)[item.k]})</Text>
              <InputNumber
                style={{ width: '100%' }}
                min={0}
                max={1}
                step={item.step}
                value={(customWeights as any)[item.k]}
                onChange={v => setCustomWeights({ ...customWeights, [item.k]: v || 0 })}
              />
            </Col>
          ))}
          {[
            { k: 'revenueMomTarget', label: '营收环比目标(%)' },
            { k: 'quantityMomTarget', label: '销量环比目标(%)' },
            { k: 'overdueRatioTarget', label: '逾期占比上限(%)' },
            { k: 'warningCountTarget', label: '预警条数上限' },
          ].map(item => (
            <Col span={12} key={item.k} style={{ marginBottom: 16 }}>
              <Text>{item.label} (当前: {(customWeights as any)[item.k]})</Text>
              <InputNumber
                style={{ width: '100%' }}
                min={0}
                value={(customWeights as any)[item.k]}
                onChange={v => setCustomWeights({ ...customWeights, [item.k]: v || 0 })}
              />
            </Col>
          ))}
        </Row>
        <div style={{ marginTop: 8 }}>
          <Tag color="blue">
            权重合计: {(customWeights.revenueMomWeight + customWeights.quantityMomWeight
              + customWeights.overdueRatioWeight + customWeights.warningCountWeight).toFixed(2)}
            (建议=1.00)
          </Tag>
        </div>

        {healthScoreResult && (
          <>
            <Divider orientation="left">计算结果</Divider>
            <Row gutter={16} align="middle">
              <Col span={8}>
                <Card>
                  <div style={{ textAlign: 'center' }}>
                    <div
                      style={{
                        fontSize: 48, fontWeight: 700,
                        color: getHealthLevelColor(healthScoreResult.level)
                      }}
                    >
                      {healthScoreResult.totalScore}
                    </div>
                    <Tag color={getHealthLevelColor(healthScoreResult.level)}>
                      {getHealthLevelText(healthScoreResult.level)}
                    </Tag>
                  </div>
                </Card>
              </Col>
              <Col span={16}>
                <Row gutter={[8, 8]}>
                  {[
                    { label: '营收环比得分', val: healthScoreResult.revenueMomScore },
                    { label: '销量环比得分', val: healthScoreResult.quantityMomScore },
                    { label: '逾期占比得分', val: healthScoreResult.overdueRatioScore },
                    { label: '预警条数得分', val: healthScoreResult.warningCountScore },
                  ].map(item => (
                    <Col span={12} key={item.label}>
                      <Text>{item.label}: {item.val}分</Text>
                      <Progress
                        percent={item.val}
                        size="small"
                        showInfo={false}
                        strokeColor={item.val >= 80 ? '#52c41a' : item.val >= 60 ? '#1890ff' : item.val >= 40 ? '#faad14' : '#ff4d4f'}
                      />
                    </Col>
                  ))}
                </Row>
              </Col>
            </Row>
          </>
        )}
      </Modal>
    </>
  );
};

export default FilterPanel;
