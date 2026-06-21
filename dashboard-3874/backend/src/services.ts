import axios from 'axios';
import dotenv from 'dotenv';
import {
  OrderItem, AggregatedStats, DailyStats, MomResult, WarningRecord,
  FilterCondition, DashboardData, VerificationResult
} from '../../../shared/types';
import {
  calculateMom, checkConsecutiveDecline, checkOverdueFeeSpike,
  WARNING_THRESHOLDS, roundTo, FORMULAS
} from '../../../shared/formulas';

dotenv.config();

const AGGREGATION_URL = process.env.AGGREGATION_SERVICE_URL || 'http://localhost:8876/api';

export const aggregationClient = axios.create({
  baseURL: AGGREGATION_URL,
  timeout: 30000,
});

export const getWeekRange = (date: Date = new Date()): { currentWeekStart: string; previousWeekStart: string } => {
  const current = new Date(date);
  const dayOfWeek = current.getDay();
  const diff = current.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);

  const currentWeekStart = new Date(current.setDate(diff));
  const previousWeekStart = new Date(currentWeekStart);
  previousWeekStart.setDate(previousWeekStart.getDate() - 7);

  return {
    currentWeekStart: currentWeekStart.toISOString().split('T')[0],
    previousWeekStart: previousWeekStart.toISOString().split('T')[0]
  };
};

export const fetchAggregatedStats = async (filter: FilterCondition): Promise<AggregatedStats[]> => {
  const response = await aggregationClient.post('/aggregate', filter);
  return response.data.data;
};

export const fetchDailyStats = async (filter: FilterCondition): Promise<DailyStats[]> => {
  const response = await aggregationClient.post('/daily', filter);
  return response.data.data;
};

export const fetchWeeklyStats = async (weekStart: string, filter: FilterCondition): Promise<AggregatedStats[]> => {
  const response = await aggregationClient.post(`/weekly/${weekStart}`, filter);
  return response.data.data;
};

export const fetchDimensions = async (): Promise<{
  categories: string[]; arrivalBatches: string[]; pickupCycles: string[];
}> => {
  const response = await aggregationClient.get('/dimensions');
  return response.data.data;
};

export const calculateMomForGroup = (
  currentStats: AggregatedStats[],
  previousStats: AggregatedStats[],
  indicator: 'quantity' | 'revenue' | 'overdueFee'
): MomResult[] => {
  const keyFn = (s: AggregatedStats) => `${s.category}||${s.arrivalBatch}||${s.pickupCycle}`;

  const prevMap = new Map<string, AggregatedStats>();
  previousStats.forEach(s => prevMap.set(keyFn(s), s));

  const results: MomResult[] = [];

  for (const current of currentStats) {
    const key = keyFn(current);
    const previous = prevMap.get(key);

    const currentValue = indicator === 'quantity' ? current.totalQuantity
      : indicator === 'revenue' ? current.totalRevenue
      : current.totalOverdueFee;

    const previousValue = previous
      ? indicator === 'quantity' ? previous.totalQuantity
      : indicator === 'revenue' ? previous.totalRevenue
      : previous.totalOverdueFee
      : 0;

    results.push({
      category: current.category,
      arrivalBatch: current.arrivalBatch,
      pickupCycle: current.pickupCycle,
      currentValue: roundTo(currentValue, 2),
      previousValue: roundTo(previousValue, 2),
      momRate: roundTo(calculateMom(currentValue, previousValue), 2),
      momValue: roundTo(currentValue - previousValue, 2),
      indicator
    });
  }

  return results;
};

export const aggregateByDimension = (
  stats: AggregatedStats[],
  dimension: 'category' | 'arrivalBatch' | 'pickupCycle'
): AggregatedStats[] => {
  const grouped = new Map<string, AggregatedStats>();

  for (const stat of stats) {
    const key = stat[dimension];
    const existing = grouped.get(key);

    if (existing) {
      existing.totalQuantity += stat.totalQuantity;
      existing.totalRevenue += stat.totalRevenue;
      existing.totalOverdueFee += stat.totalOverdueFee;
      existing.orderCount += stat.orderCount;
      existing.avgUnitPrice = existing.totalQuantity > 0
        ? existing.totalRevenue / existing.totalQuantity
        : 0;
    } else {
      grouped.set(key, {
        ...stat,
        category: dimension === 'category' ? key : '全部',
        arrivalBatch: dimension === 'arrivalBatch' ? key : '全部',
        pickupCycle: dimension === 'pickupCycle' ? key : '全部',
        totalQuantity: roundTo(stat.totalQuantity),
        totalRevenue: roundTo(stat.totalRevenue),
        totalOverdueFee: roundTo(stat.totalOverdueFee),
        orderCount: stat.orderCount,
        avgUnitPrice: roundTo(stat.avgUnitPrice),
        statDate: stat.statDate
      });
    }
  }

  return Array.from(grouped.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
};

export const detectSalesDeclineWarnings = (
  dailyStats: DailyStats[]): WarningRecord[] => {
  const warnings: WarningRecord[] = [];

  const grouped = new Map<string, DailyStats[]>();

  for (const stat of dailyStats) {
    const key = `${stat.category}||${stat.arrivalBatch}||${stat.pickupCycle}`;
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key)!.push(stat);
  }

  for (const [key, stats] of grouped) {
    const sorted = stats.sort((a, b) => a.date.localeCompare(b.date);
    const quantities = sorted.map(s => s.quantity);
    const { isConsecutive, declineRate, days } = checkConsecutiveDecline(quantities);

    if (isConsecutive) {
      const [category, arrivalBatch, pickupCycle] = key.split('||');
      const level = declineRate >= WARNING_THRESHOLDS.salesDecline.red * 100 ? 'red' : 'yellow';

      warnings.push({
        category,
        arrivalBatch,
        pickupCycle,
        warningType: 'sales_decline',
        warningLevel: level,
        triggerDate: sorted[sorted.length - 1].date,
        description: `连续${WARNING_THRESHOLDS.consecutiveDays}日销量连续下滑，累计下滑${declineRate.toFixed(1)}%`,
        metricValue: roundTo(declineRate, 1),
        threshold: level === 'red'
          ? WARNING_THRESHOLDS.salesDecline.red * 100
          : WARNING_THRESHOLDS.salesDecline.yellow * 100
      });
    }
  }

  return warnings;
};

export const detectOverdueFeeWarnings = (
  dailyStats: DailyStats[]
): WarningRecord[] => {
  const warnings: WarningRecord[] = [];

  const grouped = new Map<string, DailyStats[]>();

  for (const stat of dailyStats) {
    const key = stat.category;
    if (!grouped.has(key)) {
      grouped.set(key, []);
    }
    grouped.get(key)!.push(stat);
  }

  for (const [category, stats] of grouped) {
    const sorted = stats.sort((a, b) => a.date.localeCompare(b.date));
    const feesByDate = new Map<string, number>();

    for (const stat of sorted) {
      const current = feesByDate.get(stat.date) || 0;
      feesByDate.set(stat.date, current + stat.overdueFee);
    }

    const dailyFees = Array.from(feesByDate.values());
    const { isSpike, spikeRate, today, sevenDayAvg } = checkOverdueFeeSpike(dailyFees);

    if (isSpike) {
      const level = spikeRate >= WARNING_THRESHOLDS.overdueFeeSpike.red * 100 ? 'red' : 'yellow';

      warnings.push({
        category,
        arrivalBatch: '全部',
        pickupCycle: '全部',
        warningType: 'overdue_fee_spike',
        warningLevel: level,
        triggerDate: sorted[sorted.length - 1].date,
        description: `逾期扣费异常飙升${spikeRate.toFixed(1)}%，当日${today.toFixed(2)}元，近7日均${sevenDayAvg.toFixed(2)}元`,
        metricValue: roundTo(spikeRate, 1),
        threshold: level === 'red'
          ? WARNING_THRESHOLDS.overdueFeeSpike.red * 100
          : WARNING_THRESHOLDS.overdueFeeSpike.yellow * 100
      });
    }
  }

  return warnings;
};

export const getAllWarnings = (dailyStats: DailyStats[]): WarningRecord[] => {
  const salesWarnings = detectSalesDeclineWarnings(dailyStats);
  const overdueWarnings = detectOverdueFeeWarnings(dailyStats);
  return [...salesWarnings, ...overdueWarnings].sort((a, b) => {
    const levelOrder = { red: 0, yellow: 1 };
    return levelOrder[a.warningLevel] - levelOrder[b.warningLevel];
  });
};

export const getDashboardData = async (
  filter: FilterCondition = {}
): Promise<DashboardData> => {
  const { currentWeekStart, previousWeekStart } = getWeekRange();

  const [currentWeek, previousWeek, dailyStats] = await Promise.all([
    fetchWeeklyStats(currentWeekStart, filter),
    fetchWeeklyStats(previousWeekStart, filter),
    fetchDailyStats({
      ...filter,
      startDate: (() => {
        const d = new Date();
        d.setDate(d.getDate() - 14);
        return d.toISOString().split('T')[0];
      })()
    })
  ]);

  const momResults = calculateMomForGroup(currentWeek, previousWeek, 'revenue');
  const momMap = new Map<string, MomResult>();
  momResults.forEach(m => momMap.set(`${m.category}||${m.arrivalBatch}||${m.pickupCycle}`, m));

  const categoryStats = aggregateByDimension(currentWeek, 'category').map(s => ({
    ...s,
    mom: momMap.get(`${s.category}||全部||全部`)!
  }));

  const batchStats = aggregateByDimension(currentWeek, 'arrivalBatch').map(s => ({
    ...s,
    mom: momMap.get(`全部||${s.arrivalBatch}||全部`)!
  }));

  const cycleStats = aggregateByDimension(currentWeek, 'pickupCycle').map(s => ({
    ...s,
    mom: momMap.get(`全部||全部||${s.pickupCycle}`)!
  }));

  const totalCurrentRevenue = currentWeek.reduce((sum, s) => sum + s.totalRevenue, 0);
  const totalPreviousRevenue = previousWeek.reduce((sum, s) => sum + s.totalRevenue, 0);
  const totalCurrentQuantity = currentWeek.reduce((sum, s) => sum + s.totalQuantity, 0);
  const totalPreviousQuantity = previousWeek.reduce((sum, s) => sum + s.totalQuantity, 0);

  const warnings = getAllWarnings(dailyStats);

  return {
    summary: {
      totalRevenue: roundTo(totalCurrentRevenue, 2),
      totalQuantity: roundTo(totalCurrentQuantity, 2),
      totalOverdueFee: roundTo(currentWeek.reduce((sum, s) => sum + s.totalOverdueFee, 0), 2),
      revenueMom: roundTo(calculateMom(totalCurrentRevenue, totalPreviousRevenue), 2),
      quantityMom: roundTo(calculateMom(totalCurrentQuantity, totalPreviousQuantity), 2),
      orderCount: currentWeek.reduce((sum, s) => sum + s.orderCount, 0)
    },
    categoryStats,
    batchStats,
    cycleStats,
    warnings,
    dailyTrend: dailyStats,
    lastUpdated: new Date().toISOString()
  };
};

export const verifyManualCalculation = async (
  filter: FilterCondition,
  manualOrders: OrderItem[]
): Promise<Record<string, VerificationResult>> => {
  const manualRevenue = manualOrders.reduce((sum, o) => sum + o.revenue, 0);
  const manualQuantity = manualOrders.reduce((sum, o) => sum + o.quantity, 0);
  const manualOverdueFee = manualOrders.reduce((sum, o) => sum + o.overdueFee, 0);

  const panelData = await getDashboardData(filter);

  const results: Record<string, VerificationResult> = {};

  const verifyField = (name: string, panel: number, manual: number) => {
    const diff = roundTo(panel - manual, 2);
    const diffPercent = manual > 0 ? roundTo((diff / manual) * 100, 2) : 0;
    results[name] = {
      panelValue: roundTo(panel, 2),
      manualValue: roundTo(manual, 2),
      diff,
      diffPercent,
      isMatch: Math.abs(diff) < 0.01
    };
  };

  verifyField('营收', panelData.summary.totalRevenue, manualRevenue);
  verifyField('销量', panelData.summary.totalQuantity, manualQuantity);
  verifyField('逾期扣费', panelData.summary.totalOverdueFee, manualOverdueFee);

  return results;
};

export const getFormulas = () => {
  return {
    formulas: FORMULAS,
    thresholds: WARNING_THRESHOLDS
  };
};
