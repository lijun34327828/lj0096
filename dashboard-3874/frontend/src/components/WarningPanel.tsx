import React, { useState } from 'react';
import { Card, Table, Tag, Button, Space, Modal } from 'antd';
import { AlertOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { WarningRecord, FormulaMeta } from '../types';
import { getWarningLevelColor } from '../api';

interface WarningPanelProps {
  warnings: WarningRecord[];
  formulas: Record<string, FormulaMeta>;
}

const WarningPanel: React.FC<WarningPanelProps> = ({ warnings, formulas }) => {
  const [formulaModal, setFormulaModal] = useState<{ open: boolean; formula?: FormulaMeta }>({ open: false });

  const warningTypeMap: Record<string, { label: string; formulaKey: string }> = {
    sales_decline: { label: '销量下滑', formulaKey: 'salesDeclineWarning' },
    overdue_fee_spike: { label: '逾期费飙升', formulaKey: 'overdueFeeSpikeWarning' }
  };

  const columns = [
    {
      title: '预警级别',
      dataIndex: 'warningLevel',
      key: 'warningLevel',
      width: 100,
      render: (level: 'yellow' | 'red') => (
        <Tag color={level === 'red' ? 'red' : 'orange'} icon={<AlertOutlined />}>
          {level === 'red' ? '红色预警' : '黄色预警'}
        </Tag>
      )
    },
    {
      title: '预警类型',
      dataIndex: 'warningType',
      key: 'warningType',
      width: 120,
      render: (type: string) => (
        <Space>
          <span>{warningTypeMap[type]?.label}</span>
          <Button
            type="text"
            icon={<InfoCircleOutlined />}
            size="small"
            onClick={() => setFormulaModal({
              open: true,
              formula: formulas[warningTypeMap[type]?.formulaKey]
            })}
          />
        </Space>
      )
    },
    {
      title: '商品品类',
      dataIndex: 'category',
      key: 'category',
      width: 120,
      render: (text: string, record: WarningRecord) => (
        <span style={{ color: getWarningLevelColor(record.warningLevel), fontWeight: 600 }}>
          {text}
        </span>
      )
    },
    {
      title: '到货批次',
      dataIndex: 'arrivalBatch',
      key: 'arrivalBatch',
      width: 100
    },
    {
      title: '取货周期',
      dataIndex: 'pickupCycle',
      key: 'pickupCycle',
      width: 100
    },
    {
      title: '异常指标',
      dataIndex: 'metricValue',
      key: 'metricValue',
      width: 100,
      render: (val: number, record: WarningRecord) => (
        <span style={{ color: getWarningLevelColor(record.warningLevel) }}>
          {val.toFixed(1)}%
        </span>
      )
    },
    {
      title: '预警阈值',
      dataIndex: 'threshold',
      key: 'threshold',
      width: 100,
      render: (val: number) => `${val}%`
    },
    {
      title: '触发日期',
      dataIndex: 'triggerDate',
      key: 'triggerDate',
      width: 120
    },
    {
      title: '预警说明',
      dataIndex: 'description',
      key: 'description'
    }
  ];

  return (
    <Card
      title={
        <Space>
          <AlertOutlined style={{ color: '#ff4d4f' }} />
          <span>异常预警</span>
          {warnings.length > 0 && (
            <Tag color="red">{warnings.length} 条预警</Tag>
          )}
        </Space>
      }
      style={{ marginBottom: 16 }}
    >
      <Table
        columns={columns}
        dataSource={warnings}
        rowKey={(r) => `${r.category}-${r.warningType}-${r.triggerDate}`}
        size="small"
        pagination={false}
        scroll={{ x: 1000 }}
        locale={{ emptyText: '暂无异常预警' }}
        rowClassName={(record) =>
          record.warningLevel === 'red' ? 'warning-row-red' : 'warning-row-yellow'
        }
      />

      <Modal
        title="计算公式说明"
        open={formulaModal.open}
        onCancel={() => setFormulaModal({ open: false })}
        footer={null}
        width={600}
      >
        {formulaModal.formula && (
          <div>
            <h3 style={{ marginTop: 0 }}>{formulaModal.formula.name}</h3>
            <p style={{ background: '#f6ffed', padding: 12, borderRadius: 4, fontFamily: 'monospace' }}>
              {formulaModal.formula.formula}
            </p>
            <p style={{ color: '#595959' }}>{formulaModal.formula.description}</p>
            <h4>示例</h4>
            <p style={{ background: '#e6f7ff', padding: 12, borderRadius: 4 }}>
              {formulaModal.formula.example}
            </p>
          </div>
        )}
      </Modal>

      <style>{`
        .warning-row-red {
          background-color: #fff1f0 !important;
        }
        .warning-row-yellow {
          background-color: #fffbe6 !important;
        }
      `}</style>
    </Card>
  );
};

export default WarningPanel;
