import axios from 'axios';
import {
  DashboardData, FilterCondition, WarningRecord, MomResult,
  AggregatedStats, FormulaMeta, VerificationResult, OrderItem
} from './types';

const API_BASE = '/api';

const api = axios.create({
  baseURL: API_BASE,
  timeout: 30000,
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
}> => {
  const response = await api.get('/formulas');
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
  return `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const formatPercent = (value: number): string => {
  const sign = value >= 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
};

export const formatQuantity = (value: number): string => {
  return `${value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

export const getMomColor = (rate: number): string => {
  if (rate > 0) return '#52c41a';
  if (rate < 0) return '#ff4d4f';
  return '#8c8c8c';
};

export const getWarningLevelColor = (level: 'yellow' | 'red'): string => {
  return level === 'red' ? '#ff4d4f' : '#faad14';
};
