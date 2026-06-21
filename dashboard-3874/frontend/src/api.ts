import axios from 'axios';
import {
  DashboardData, FilterCondition, WarningRecord, MomResult,
  AggregatedStats, FormulaMeta, VerificationResult, OrderItem,
  Granularity, DrillDownLevel, DrillDownNode, AttributionResult,
  HealthScoreDetail, HealthScoreConfig, WorkOrder, WorkOrderStats,
  WorkOrderStatus, WarningType
} from './types';

const API_BASE = '/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 60000,
});

export const fetchDashboard = async (filter: FilterCondition = {}): Promise<DashboardData> => {
  const response = await api.post('/dashboard', filter);
  return response.data.data;
};

export const fetchDimensions = async (): Promise<{
  categories: string[];
  arrivalBatches: string[];
  pickupCycles: string[];
}> => {
  const response = await api.get('/dimensions');
  return response.data.data;
};

export const fetchWarnings = async (filter: FilterCondition = {}): Promise<WarningRecord[]> => {
  const response = await api.post('/warnings', filter);
  return response.data.data;
};

export const fetchDrillDownTree = async (
  granularity: Granularity = 'week',
  filter: FilterCondition = {},
  anchor?: Date
): Promise<DrillDownNode[]> => {
  const response = await api.post('/drilldown/tree', {
    granularity, filter, anchor: anchor?.toISOString()
  });
  return response.data.data;
};

export const fetchAttribution = async (
  parentLevel: DrillDownLevel,
  parentKey: string,
  granularity: Granularity = 'week',
  indicator: 'revenue' | 'quantity' = 'revenue',
  filter: FilterCondition = {},
  anchor?: Date
): Promise<AttributionResult> => {
  const response = await api.post('/attribution', {
    parentLevel, parentKey, granularity, indicator, filter, anchor: anchor?.toISOString()
  });
  return response.data.data;
};

export const fetchHealthScore = async (
  filter: FilterCondition = {},
  config?: Partial<HealthScoreConfig>
): Promise<HealthScoreDetail> => {
  const response = await api.post('/healthscore', { filter, config });
  return response.data.data;
};

export const fetchMomRevenue = async (filter: FilterCondition = {}): Promise<MomResult[]> => {
  const response = await api.post('/mom/revenue', filter);
  return response.data.data;
};

export const fetchMomQuantity = async (filter: FilterCondition = {}): Promise<MomResult[]> => {
  const response = await api.post('/mom/quantity', filter);
  return response.data.data;
};

export const fetchAggregate = async (filter: FilterCondition = {}): Promise<AggregatedStats[]> => {
  const response = await api.post('/aggregate', filter);
  return response.data.data;
};

export const fetchFormulas = async (): Promise<{
  formulas: Record<string, FormulaMeta>;
  thresholds: any;
  defaultHealthConfig: HealthScoreConfig;
  mainFactorThreshold: number;
  attributionMaxError: number;
}> => {
  const response = await api.get('/formulas');
  return response.data.data;
};

export const fetchWorkOrders = async (params: {
  status?: WorkOrderStatus[];
  warningType?: WarningType[];
  warningLevel?: ('yellow' | 'red')[];
  startDate?: string;
  endDate?: string;
} = {}): Promise<WorkOrder[]> => {
  const qs = new URLSearchParams();
  if (params.status?.length) qs.append('status', params.status.join(','));
  if (params.warningType?.length) qs.append('warningType', params.warningType.join(','));
  if (params.warningLevel?.length) qs.append('warningLevel', params.warningLevel.join(','));
  if (params.startDate) qs.append('startDate', params.startDate);
  if (params.endDate) qs.append('endDate', params.endDate);
  const url = qs.toString() ? `/workorders?${qs}` : '/workorders';
  const response = await api.get(url);
  return response.data.data;
};

export const fetchWorkOrderStats = async (): Promise<WorkOrderStats> => {
  const response = await api.get('/workorders/stats');
  return response.data.data;
};

export const updateWorkOrderStatus = async (
  workOrderId: string,
  status: WorkOrderStatus,
  options: { remark?: string; assignedTo?: string } = {}
): Promise<WorkOrder> => {
  const response = await api.patch(`/workorders/${workOrderId}/status`, { status, ...options });
  return response.data.data;
};

export const verifyManualCalculation = async (
  filter: FilterCondition,
  manualOrders: OrderItem[]
): Promise<Record<string, VerificationResult>> => {
  const response = await api.post('/verify', { filter, manualOrders });
  return response.data.data;
};

export const formatMoney = (value: number): string => {
  if (!isFinite(value)) value = 0;
  return `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const formatPercent = (value: number): string => {
  if (!isFinite(value)) value = 0;
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
};

export const formatQuantity = (value: number): string => {
  if (!isFinite(value)) value = 0;
  return `${value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const getMomColor = (rate: number): string => {
  if (!isFinite(rate)) return '#8c8c8c';
  if (rate > 0) return '#52c41a';
  if (rate < 0) return '#ff4d4f';
  return '#8c8c8c';
};

export const getWarningLevelColor = (level: 'yellow' | 'red'): string => {
  return level === 'red' ? '#ff4d4f' : '#faad14';
};

export const getHealthLevelText = (level: HealthScoreDetail['level']): string => {
  const map = { excellent: '优秀', good: '良好', normal: '正常', warning: '预警', danger: '危险' };
  return map[level];
};

export const getHealthLevelColor = (level: HealthScoreDetail['level']): string => {
  const map = { excellent: '#52c41a', good: '#1890ff', normal: '#8c8c8c', warning: '#faad14', danger: '#ff4d4f' };
  return map[level];
};

export const getWorkOrderStatusText = (status: WorkOrderStatus): string => {
  const map = { pending: '待处理', processing: '处理中', resolved: '已解决', false_alarm: '误报' };
  return map[status];
};

export const getWorkOrderStatusColor = (status: WorkOrderStatus): string => {
  const map = { pending: '#faad14', processing: '#1890ff', resolved: '#52c41a', false_alarm: '#8c8c8c' };
  return map[status];
};

export const getWarningTypeText = (type: WarningType): string => {
  const map = { sales_decline: '销量下滑', overdue_fee_spike: '逾期费飙升', revenue_drop: '营收下降', quantity_drop: '销量下降' };
  return map[type];
};

export const getGranularityText = (g: Granularity): string => {
  return g === 'day' ? '按日' : g === 'week' ? '按周' : '按月';
};
