import React, { useState } from 'react';
import { Card, Form, Select, DatePicker, Button, Space, Tag, Modal, Descriptions, Typography, Divider, InputNumber } from 'antd';
import { FilterOutlined, CalculatorOutlined, ReloadOutlined, CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import type { FilterCondition, OrderItem, FormulaMeta, VerificationResult } from '../types';
import { verifyManualCalculation, formatMoney, formatQuantity } from '../api';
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
}

const FilterPanel: React.FC<FilterPanelProps> = ({
  dimensions, formulas, onFilterChange, onRefresh, currentFilter
}) => {
  const [form] = Form.useForm();
  const [verifyModal, setVerifyModal] = useState(false);
  const [verifyResult, setVerifyResult] = useState<Record<string, VerificationResult> | null>(null);
  const [manualOrders, setManualOrders] = useState<OrderItem[]>([]);
  const [tempOrder, setTempOrder] = useState({
    orderId: '',
    quantity: 0,
    unitPrice: 0,
    revenue: 0,
    overdueFee: 0
  });

  const handleSubmit = (values: any) => {
    const filter: FilterCondition = {};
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
    onFilterChange(filter);
  };

  const handleReset = () => {
    form.resetFields();
    onFilterChange({});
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
          <Space>
            <FilterOutlined />
            <span>筛选条件</span>
            {activeFilterCount > 0 && <Tag color="blue">{activeFilterCount} 个筛选</Tag>}
          </Space>
        }
        extra={
          <Space>
            <Button icon={<CalculatorOutlined />} onClick={() => setVerifyModal(true)}>
              手工核对
            </Button>
            <Button icon={<ReloadOutlined />} onClick={onRefresh}>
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
              style={{ minWidth: 200 }}
              allowClear
              maxTagCount={3}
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
              style={{ minWidth: 200 }}
              allowClear
              maxTagCount={3}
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
              style={{ minWidth: 180 }}
              allowClear
              maxTagCount={3}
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
              <Button type="primary" htmlType="submit">应用筛选</Button>
              <Button onClick={handleReset}>重置</Button>
            </Space>
          </Form.Item>
        </Form>
      </Card>

      <Modal
        title={
          <Space>
            <CalculatorOutlined />
            <span>手工汇总核对</span>
          </Space>
        }
        open={verifyModal}
        onCancel={() => {
          setVerifyModal(false);
          setVerifyResult(null);
          setManualOrders([]);
        }}
        width={800}
        footer={null}
      >
        <div style={{ marginBottom: 16 }}>
          <Text type="secondary">
            根据固定计算公式，手工录入订单明细后可核对面板数值是否正确。
          </Text>
        </div>

        <Divider orientation="left">计算公式</Divider>
        <Descriptions size="small" column={1} bordered style={{ marginBottom: 16 }}>
          <Descriptions.Item label="营收">{formulas.revenue?.formula}</Descriptions.Item>
          <Descriptions.Item label="销量">{formulas.quantity?.formula}</Descriptions.Item>
          <Descriptions.Item label="环比">{formulas.mom?.formula}</Descriptions.Item>
        </Descriptions>

        <Divider orientation="left">录入订单明细</Divider>
        <Space style={{ marginBottom: 16 }} wrap>
          <InputNumber
            placeholder="订单号"
            value={tempOrder.orderId || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, orderId: v?.toString() || '' })}
            style={{ width: 120 }}
          />
          <InputNumber
            placeholder="数量(kg)"
            value={tempOrder.quantity || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, quantity: v || 0 })}
            style={{ width: 120 }}
          />
          <InputNumber
            placeholder="单价(元)"
            value={tempOrder.unitPrice || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, unitPrice: v || 0 })}
            style={{ width: 120 }}
          />
          <InputNumber
            placeholder="逾期费"
            value={tempOrder.overdueFee || undefined}
            onChange={(v) => setTempOrder({ ...tempOrder, overdueFee: v || 0 })}
            style={{ width: 100 }}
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
                    <div>
                      <Tag color={result.isMatch ? 'green' : 'red'}>
                        {result.isMatch ? '核对一致 ✓' : '核对不一致 ✗'}
                      </Tag>
                    </div>
                  </Space>
                </Descriptions.Item>
              ))}
            </Descriptions>
          </>
        )}
      </Modal>
    </>
  );
};

export default FilterPanel;
