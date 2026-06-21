import axios from 'axios';
import dotenv from 'dotenv';
import Database from 'better-sqlite3';
import path from 'path';
import crypto from 'crypto';
import {
  OrderItem, AggregatedStats, DailyStats, MomResult, WarningRecord,
  FilterCondition, DashboardData, VerificationResult, Granularity,
  DrillDownLevel, DrillDownNode, YoYMoMResult, AttributionResult,
  ContributionBreakdown, HealthScoreDetail, HealthScoreConfig,
  WorkOrder, WorkOrderStatus, WorkOrderStats, WarningType
} from '../../../shared/types';
import {
  calculateMom, checkConsecutiveDecline, checkOverdueFeeSpike,
  WARNING_THRESHOLDS, roundTo, FORMULAS, DEFAULT_HEALTH_SCORE_CONFIG,
  calculateYoYMoM, calculateContributionAttribution, calculateHealthScore,
  MAIN_FACTOR_THRESHOLD, ATTRIBUTION_MAX_ERROR
} from '../../../shared/formulas';

dotenv.config();

const AGGREGATION_URL = process.env.AGGREGATION_SERVICE_URL || 'http://localhost:8876/api';
const WORKORDER_DB_PATH = process.env.WORKORDER_DB_PATH || path.join(__dirname, '../../../workorders.db');

const woDb = new Database(WORKORDER_DB_PATH);
woDb.pragma('journal_mode = WAL');

(() => {
  woDb.exec(`
    CREATE TABLE IF NOT EXISTS workorders (
      work_order_id TEXT PRIMARY KEY,
      warning_type TEXT NOT NULL,
      warning_level TEXT NOT NULL,
      category TEXT NOT NULL,
      arrival_batch TEXT NOT NULL,
      pickup_cycle TEXT NOT NULL,
      granularity TEXT NOT NULL,
      period_key TEXT NOT NULL,
      trigger_date TEXT NOT NULL,
      description TEXT NOT NULL,
      metric_value REAL NOT NULL,
      threshold REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL,
      assigned_to TEXT,
      remark TEXT,
      processed_at TEXT,
      resolved_at TEXT,
      processing_duration_minutes REAL
    );

    CREATE INDEX IF NOT EXISTS idx_wo_status ON workorders(status);
    CREATE INDEX IF NOT EXISTS idx_wo_idempotent ON workorders(warning_type, category, arrival_batch, pickup_cycle, granularity, period_key);
    CREATE INDEX IF NOT EXISTS idx_wo_created ON workorders(created_at);
  `);
  console.log('[3874] WorkOrder SQLite 初始化完成:', WORKORDER_DB_PATH);
})();

export const aggregationClient = axios.create({
  baseURL: AGGREGATION_URL,
  timeout: 60000,
});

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

export const fetchMultiPeriod = async (
  granularity: Granularity,
  filter: FilterCondition = {},
  anchor?: Date
): Promise<any> => {
  const response = await aggregationClient.post('/multiperiod', { granularity, filter, anchor: anchor?.toISOString() });
  return response.data.data;
};

export const fetchDrillDown = async (
  level: DrillDownLevel,
  granularity: Granularity,
  filter: FilterCondition = {},
  anchor?: Date
): Promise<any> => {
  const response = await aggregationClient.post('/drilldown', { level, granularity, filter, anchor: anchor?.toISOString() });
  return response.data.data;
};

export const fetchDimensions = async (): Promise<{
  categories: string[]; arrivalBatches: string[]; pickupCycles: string[];
}> => {
  const response = await aggregationClient.get('/dimensions');
  return response.data.data;
};

const makeYoYMoM = (
  current: AggregatedStats | undefined,
  previous: AggregatedStats | undefined,
  lastYear: AggregatedStats | undefined,
  dimensionKey: string,
  level: DrillDownLevel,
  indicator: 'quantity' | 'revenue' | 'overdueFee'
): YoYMoMResult | null => {
  const zero: AggregatedStats = {
    category: '全部', arrivalBatch: '全部', pickupCycle: '全部',
    totalQuantity: 0, totalRevenue: 0, totalOverdueFee: 0, orderCount: 0, avgUnitPrice: 0, statDate: ''
  };
  const c = current || zero;
  const p = previous || zero;
  const ly = lastYear || zero;

  const cv = indicator === 'quantity' ? c.totalQuantity
    : indicator === 'revenue' ? c.totalRevenue
    : c.totalOverdueFee;
  const pv = indicator === 'quantity' ? p.totalQuantity
    : indicator === 'revenue' ? p.totalRevenue
    : p.totalOverdueFee;
  const lyv = indicator === 'quantity' ? ly.totalQuantity
    : indicator === 'revenue' ? ly.totalRevenue
    : ly.totalOverdueFee;

  const yoymom = calculateYoYMoM(cv, pv, lyv);
  return {
    category: c.category,
    arrivalBatch: c.arrivalBatch,
    pickupCycle: c.pickupCycle,
    currentValue: roundTo(cv, 2),
    previousValue: roundTo(pv, 2),
    lastYearValue: roundTo(lyv, 2),
    ...yoymom,
    indicator
  };
};

const getNodeKey = (stat: AggregatedStats, level: DrillDownLevel): string => {
  if (level === 'category') return stat.category;
  if (level === 'arrivalBatch') return `${stat.category}||${stat.arrivalBatch}`;
  return `${stat.category}||${stat.arrivalBatch}||${stat.pickupCycle}`;
};

const getDisplayName = (stat: AggregatedStats, level: DrillDownLevel): string => {
  if (level === 'category') return stat.category;
  if (level === 'arrivalBatch') return `${stat.category} - ${stat.arrivalBatch}`;
  return `${stat.arrivalBatch} - ${stat.pickupCycle}`;
};

export const buildDrillDownTree = async (
  granularity: Granularity,
  filter: FilterCondition = {},
  anchor?: Date
): Promise<DrillDownNode[]> => {
  const [catResult, batchResult, cycleResult] = await Promise.all([
    fetchDrillDown('category', granularity, filter, anchor),
    fetchDrillDown('arrivalBatch', granularity, filter, anchor),
    fetchDrillDown('pickupCycle', granularity, filter, anchor)
  ]);

  const buildMap = (arr: AggregatedStats[], level: DrillDownLevel): Map<string, AggregatedStats> => {
    const m = new Map<string, AggregatedStats>();
    for (const s of arr) m.set(getNodeKey(s, level), s);
    return m;
  };

  const catCurMap = buildMap(catResult.current, 'category');
  const catPrevMap = buildMap(catResult.previous, 'category');
  const catLYMap = buildMap(catResult.lastYear, 'category');
  const batchCurMap = buildMap(batchResult.current, 'arrivalBatch');
  const batchPrevMap = buildMap(batchResult.previous, 'arrivalBatch');
  const batchLYMap = buildMap(batchResult.lastYear, 'arrivalBatch');
  const cycleCurMap = buildMap(cycleResult.current, 'pickupCycle');
  const cyclePrevMap = buildMap(cycleResult.previous, 'pickupCycle');
  const cycleLYMap = buildMap(cycleResult.lastYear, 'pickupCycle');

  const batchChildren = new Map<string, AggregatedStats[]>();
  for (const batch of batchResult.current) {
    const parentKey = batch.category;
    if (!batchChildren.has(parentKey)) batchChildren.set(parentKey, []);
    batchChildren.get(parentKey)!.push(batch);
  }

  const cycleChildren = new Map<string, AggregatedStats[]>();
  for (const cycle of cycleResult.current) {
    const parentKey = `${cycle.category}||${cycle.arrivalBatch}`;
    if (!cycleChildren.has(parentKey)) cycleChildren.set(parentKey, []);
    cycleChildren.get(parentKey)!.push(cycle);
  }

  const result: DrillDownNode[] = [];

  for (const cat of catResult.current) {
    const catKey = getNodeKey(cat, 'category');
    const batches = (batchChildren.get(cat.category) || [])
      .sort((a, b) => b.totalRevenue - a.totalRevenue);

    const batchNodes: DrillDownNode[] = batches.map(batch => {
      const bKey = getNodeKey(batch, 'arrivalBatch');
      const cycles = (cycleChildren.get(`${batch.category}||${batch.arrivalBatch}`) || [])
        .sort((a, b) => b.totalRevenue - a.totalRevenue);

      const cycleNodes: DrillDownNode[] = cycles.map(cycle => {
        const cKey = getNodeKey(cycle, 'pickupCycle');
        return {
          level: 'pickupCycle',
          key: cKey,
          displayName: getDisplayName(cycle, 'pickupCycle'),
          category: cycle.category,
          arrivalBatch: cycle.arrivalBatch,
          pickupCycle: cycle.pickupCycle,
          totalQuantity: roundTo(cycle.totalQuantity, 2),
          totalRevenue: roundTo(cycle.totalRevenue, 2),
          totalOverdueFee: roundTo(cycle.totalOverdueFee, 2),
          orderCount: cycle.orderCount,
          revenueMom: makeYoYMoM(cycle, cyclePrevMap.get(cKey), cycleLYMap.get(cKey), cKey, 'pickupCycle', 'revenue'),
          quantityMom: makeYoYMoM(cycle, cyclePrevMap.get(cKey), cycleLYMap.get(cKey), cKey, 'pickupCycle', 'quantity'),
          overdueMom: makeYoYMoM(cycle, cyclePrevMap.get(cKey), cycleLYMap.get(cKey), cKey, 'pickupCycle', 'overdueFee'),
          children: null,
          expanded: false
        };
      });

      return {
        level: 'arrivalBatch',
        key: bKey,
        displayName: getDisplayName(batch, 'arrivalBatch'),
        category: batch.category,
        arrivalBatch: batch.arrivalBatch,
        pickupCycle: batch.pickupCycle,
        totalQuantity: roundTo(batch.totalQuantity, 2),
        totalRevenue: roundTo(batch.totalRevenue, 2),
        totalOverdueFee: roundTo(batch.totalOverdueFee, 2),
        orderCount: batch.orderCount,
        revenueMom: makeYoYMoM(batch, batchPrevMap.get(bKey), batchLYMap.get(bKey), bKey, 'arrivalBatch', 'revenue'),
        quantityMom: makeYoYMoM(batch, batchPrevMap.get(bKey), batchLYMap.get(bKey), bKey, 'arrivalBatch', 'quantity'),
        overdueMom: makeYoYMoM(batch, batchPrevMap.get(bKey), batchLYMap.get(bKey), bKey, 'arrivalBatch', 'overdueFee'),
        children: cycleNodes.length > 0 ? cycleNodes : null,
        expanded: false
      };
    });

    result.push({
      level: 'category',
      key: catKey,
      displayName: getDisplayName(cat, 'category'),
      category: cat.category,
      arrivalBatch: cat.arrivalBatch,
      pickupCycle: cat.pickupCycle,
      totalQuantity: roundTo(cat.totalQuantity, 2),
      totalRevenue: roundTo(cat.totalRevenue, 2),
      totalOverdueFee: roundTo(cat.totalOverdueFee, 2),
      orderCount: cat.orderCount,
      revenueMom: makeYoYMoM(cat, catPrevMap.get(catKey), catLYMap.get(catKey), catKey, 'category', 'revenue'),
      quantityMom: makeYoYMoM(cat, catPrevMap.get(catKey), catLYMap.get(catKey), catKey, 'category', 'quantity'),
      overdueMom: makeYoYMoM(cat, catPrevMap.get(catKey), catLYMap.get(catKey), catKey, 'category', 'overdueFee'),
      children: batchNodes.length > 0 ? batchNodes : null,
      expanded: false
    });
  }

  return result;
};

export const computeAttribution = async (
  parentLevel: DrillDownLevel,
  parentKey: string,
  granularity: Granularity,
  indicator: 'revenue' | 'quantity' = 'revenue',
  filter: FilterCondition = {},
  anchor?: Date
): Promise<AttributionResult | null> => {
  const childLevel: DrillDownLevel =
    parentLevel === 'category' ? 'arrivalBatch' :
    parentLevel === 'arrivalBatch' ? 'pickupCycle' : 'pickupCycle';

  if (parentLevel === 'pickupCycle') return null;

  const drillDownTree = await buildDrillDownTree(granularity, filter, anchor);

  const findNode = (nodes: DrillDownNode[] | null, targetKey: string): DrillDownNode | null => {
    if (!nodes) return null;
    for (const n of nodes) {
      if (n.key === targetKey) return n;
      const sub = findNode(n.children || null, targetKey);
      if (sub) return sub;
    }
    return null;
  };

  const parentNode = findNode(drillDownTree, parentKey);
  if (!parentNode || !parentNode.children || parentNode.children.length === 0) return null;

  const momGetter = (node: DrillDownNode): YoYMoMResult | null | undefined =>
    indicator === 'revenue' ? node.revenueMom : node.quantityMom;

  const rawChildren: Array<{
    key: string; displayName: string; level: DrillDownLevel;
    currentValue: number; previousValue: number;
  }> = parentNode.children.map(child => {
    const mom = momGetter(child);
    return {
      key: child.key,
      displayName: child.displayName,
      level: childLevel,
      currentValue: roundTo(mom?.currentValue || 0, 2),
      previousValue: roundTo(mom?.previousValue || 0, 2)
    };
  });

  if (rawChildren.length === 0) return null;

  const parentCur = roundTo(momGetter(parentNode)?.currentValue || rawChildren.reduce((s, c) => s + c.currentValue, 0), 2);
  const parentPrev = roundTo(momGetter(parentNode)?.previousValue || rawChildren.reduce((s, c) => s + c.previousValue, 0), 2);
  const parentDelta = roundTo(parentCur - parentPrev, 2);

  const attr = calculateContributionAttribution(parentDelta, rawChildren);
  attr.parentKey = parentKey;
  attr.parentLevel = parentLevel;
  attr.indicator = indicator;
  return attr;
};

export const computeHealthScore = (
  tree: DrillDownNode[],
  warnings: WarningRecord[],
  config: HealthScoreConfig = DEFAULT_HEALTH_SCORE_CONFIG
): HealthScoreDetail => {
  const totalRevenue = tree.reduce((s, n) => s + n.totalRevenue, 0);
  const totalQuantity = tree.reduce((s, n) => s + n.totalQuantity, 0);
  const totalOverdue = tree.reduce((s, n) => s + n.totalOverdueFee, 0);
  const prevRevenue = tree.reduce((s, n) => s + (n.revenueMom?.previousValue || 0), 0);
  const prevQuantity = tree.reduce((s, n) => s + (n.quantityMom?.previousValue || 0), 0);

  const revenueMom = prevRevenue > 0 ? roundTo(((totalRevenue - prevRevenue) / Math.abs(prevRevenue)) * 100, 2)
    : totalRevenue > 0 ? 100 : 0;
  const quantityMom = prevQuantity > 0 ? roundTo(((totalQuantity - prevQuantity) / Math.abs(prevQuantity)) * 100, 2)
    : totalQuantity > 0 ? 100 : 0;
  const overdueRatio = totalRevenue > 0 ? roundTo((totalOverdue / totalRevenue) * 100, 4) : 0;

  return calculateHealthScore({
    revenueMom, quantityMom, overdueRatio, warningCount: warnings.length
  }, config);
};

export const calculateMomForDimension = (
  currentStats: AggregatedStats[],
  previousStats: AggregatedStats[],
  dimension: 'category' | 'arrivalBatch' | 'pickupCycle',
  indicator: 'quantity' | 'revenue' | 'overdueFee'
): Map<string, MomResult> => {
  const currentAggregated = aggregateByDimension(currentStats, dimension);
  const previousAggregated = aggregateByDimension(previousStats, dimension);

  const prevMap = new Map<string, AggregatedStats>();
  previousAggregated.forEach(s => prevMap.set(s[dimension], s));

  const resultMap = new Map<string, MomResult>();

  for (const current of currentAggregated) {
    const key = current[dimension];
    const previous = prevMap.get(key);

    const currentValue = indicator === 'quantity' ? current.totalQuantity
      : indicator === 'revenue' ? current.totalRevenue
      : current.totalOverdueFee;

    const previousValue = previous
      ? indicator === 'quantity' ? previous.totalQuantity
      : indicator === 'revenue' ? previous.totalRevenue
      : previous.totalOverdueFee
      : 0;

    resultMap.set(key, {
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

  for (const previous of previousAggregated) {
    const key = previous[dimension];
    if (!resultMap.has(key)) {
      const previousValue = indicator === 'quantity' ? previous.totalQuantity
        : indicator === 'revenue' ? previous.totalRevenue
        : previous.totalOverdueFee;

      resultMap.set(key, {
        category: previous.category,
        arrivalBatch: previous.arrivalBatch,
        pickupCycle: previous.pickupCycle,
        currentValue: 0,
        previousValue: roundTo(previousValue, 2),
        momRate: roundTo(calculateMom(0, previousValue), 2),
        momValue: roundTo(0 - previousValue, 2),
        indicator
      });
    }
  }

  return resultMap;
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
  dailyStats: DailyStats[],
  granularity: Granularity = 'day',
  periodKey: string = ''
): WarningRecord[] => {
  const warnings: WarningRecord[] = [];
  const grouped = new Map<string, DailyStats[]>();

  for (const stat of dailyStats) {
    const key = `${stat.category}||${stat.arrivalBatch}||${stat.pickupCycle}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(stat);
  }

  for (const [key, stats] of grouped) {
    const sorted = stats.sort((a, b) => a.date.localeCompare(b.date));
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
          : WARNING_THRESHOLDS.salesDecline.yellow * 100,
        granularity,
        periodKey
      });
    }
  }

  return warnings;
};

export const detectOverdueFeeWarnings = (
  dailyStats: DailyStats[],
  granularity: Granularity = 'day',
  periodKey: string = ''
): WarningRecord[] => {
  const warnings: WarningRecord[] = [];
  const grouped = new Map<string, DailyStats[]>();

  for (const stat of dailyStats) {
    const key = stat.category;
    if (!grouped.has(key)) grouped.set(key, []);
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
          : WARNING_THRESHOLDS.overdueFeeSpike.yellow * 100,
        granularity,
        periodKey
      });
    }
  }

  return warnings;
};

export const detectDropWarningsFromTree = (
  tree: DrillDownNode[],
  granularity: Granularity,
  periodKey: string
): WarningRecord[] => {
  const warnings: WarningRecord[] = [];
  const process = (nodes: DrillDownNode[]) => {
    for (const n of nodes) {
      if (n.revenueMom) {
        const rate = n.revenueMom.momRate;
        if (rate <= WARNING_THRESHOLDS.revenueDrop.yellow * 100) {
          const level = rate <= WARNING_THRESHOLDS.revenueDrop.red * 100 ? 'red' : 'yellow';
          warnings.push({
            category: n.category,
            arrivalBatch: n.arrivalBatch,
            pickupCycle: n.pickupCycle,
            warningType: 'revenue_drop',
            warningLevel: level,
            triggerDate: periodKey,
            description: `营收环比下降${Math.abs(rate).toFixed(1)}%，本期¥${n.revenueMom.currentValue.toFixed(2)}，上期¥${n.revenueMom.previousValue.toFixed(2)}`,
            metricValue: roundTo(Math.abs(rate), 1),
            threshold: Math.abs(level === 'red' ? WARNING_THRESHOLDS.revenueDrop.red : WARNING_THRESHOLDS.revenueDrop.yellow) * 100,
            granularity,
            periodKey
          });
        }
      }
      if (n.quantityMom) {
        const rate = n.quantityMom.momRate;
        if (rate <= WARNING_THRESHOLDS.quantityDrop.yellow * 100) {
          const level = rate <= WARNING_THRESHOLDS.quantityDrop.red * 100 ? 'red' : 'yellow';
          warnings.push({
            category: n.category,
            arrivalBatch: n.arrivalBatch,
            pickupCycle: n.pickupCycle,
            warningType: 'quantity_drop',
            warningLevel: level,
            triggerDate: periodKey,
            description: `销量环比下降${Math.abs(rate).toFixed(1)}%，本期${n.quantityMom.currentValue.toFixed(2)}kg，上期${n.quantityMom.previousValue.toFixed(2)}kg`,
            metricValue: roundTo(Math.abs(rate), 1),
            threshold: Math.abs(level === 'red' ? WARNING_THRESHOLDS.quantityDrop.red : WARNING_THRESHOLDS.quantityDrop.yellow) * 100,
            granularity,
            periodKey
          });
        }
      }
      if (n.children) process(n.children);
    }
  };
  process(tree);
  return warnings;
};

export const getAllWarnings = (
  dailyStats: DailyStats[],
  tree: DrillDownNode[] = [],
  granularity: Granularity = 'day',
  periodKey: string = ''
): WarningRecord[] => {
  const salesWarnings = detectSalesDeclineWarnings(dailyStats, granularity, periodKey);
  const overdueWarnings = detectOverdueFeeWarnings(dailyStats, granularity, periodKey);
  const dropWarnings = detectDropWarningsFromTree(tree, granularity, periodKey);
  return [...salesWarnings, ...overdueWarnings, ...dropWarnings].sort((a, b) => {
    const levelOrder = { red: 0, yellow: 1 };
    return levelOrder[a.warningLevel] - levelOrder[b.warningLevel];
  });
};

export const getWorkOrderIdempotentKey = (w: WarningRecord): string => {
  return `${w.warningType}||${w.category}||${w.arrivalBatch}||${w.pickupCycle}||${w.granularity}||${w.periodKey}`;
};

const generateWorkOrderId = (): string => {
  return `WO-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};

export const createWorkOrders = async (warnings: WarningRecord[]): Promise<{ created: WorkOrder[]; skipped: number }> => {
  const created: WorkOrder[] = [];
  let skipped = 0;

  const tx = woDb.transaction((ws: WarningRecord[]) => {
    const checkStmt = woDb.prepare(`
      SELECT work_order_id FROM workorders
      WHERE warning_type = ? AND category = ? AND arrival_batch = ?
        AND pickup_cycle = ? AND granularity = ? AND period_key = ?
        AND status IN ('pending', 'processing')
      LIMIT 1
    `);

    const insertStmt = woDb.prepare(`
      INSERT INTO workorders (
        work_order_id, warning_type, warning_level, category, arrival_batch,
        pickup_cycle, granularity, period_key, trigger_date, description,
        metric_value, threshold, status, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `);

    for (const w of ws) {
      const existing = checkStmt.get(
        w.warningType, w.category, w.arrivalBatch,
        w.pickupCycle, w.granularity, w.periodKey
      ) as any;
      if (existing) { skipped++; continue; }

      const woId = generateWorkOrderId();
      const now = new Date().toISOString();
      try {
        insertStmt.run(
          woId, w.warningType, w.warningLevel, w.category, w.arrivalBatch,
          w.pickupCycle, w.granularity, w.periodKey, w.triggerDate, w.description,
          w.metricValue, w.threshold, now
        );
        created.push({
          workOrderId: woId,
          warningType: w.warningType,
          warningLevel: w.warningLevel,
          category: w.category,
          arrivalBatch: w.arrivalBatch,
          pickupCycle: w.pickupCycle,
          granularity: w.granularity,
          periodKey: w.periodKey,
          triggerDate: w.triggerDate,
          description: w.description,
          metricValue: w.metricValue,
          threshold: w.threshold,
          status: 'pending',
          createdAt: now
        });
      } catch {}
    }
  });

  tx(warnings);
  return { created, skipped };
};

export const listWorkOrders = async (
  filter: {
    status?: WorkOrderStatus[];
    warningType?: WarningType[];
    warningLevel?: ('yellow' | 'red')[];
    startDate?: string;
    endDate?: string;
  } = {}
): Promise<WorkOrder[]> => {
  const conditions: string[] = [];
  const params: any[] = [];

  if (filter.status && filter.status.length > 0) {
    conditions.push(`status IN (${filter.status.map(() => '?').join(',')})`);
    params.push(...filter.status);
  }
  if (filter.warningType && filter.warningType.length > 0) {
    conditions.push(`warning_type IN (${filter.warningType.map(() => '?').join(',')})`);
    params.push(...filter.warningType);
  }
  if (filter.warningLevel && filter.warningLevel.length > 0) {
    conditions.push(`warning_level IN (${filter.warningLevel.map(() => '?').join(',')})`);
    params.push(...filter.warningLevel);
  }
  if (filter.startDate) {
    conditions.push(`created_at >= ?`);
    params.push(filter.startDate);
  }
  if (filter.endDate) {
    conditions.push(`created_at <= ?`);
    params.push(filter.endDate);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const stmt = woDb.prepare(`
    SELECT * FROM workorders ${whereClause} ORDER BY created_at DESC
  `);
  const rows = stmt.all(...params) as any[];

  return rows.map(r => ({
    workOrderId: r.work_order_id,
    warningType: r.warning_type,
    warningLevel: r.warning_level,
    category: r.category,
    arrivalBatch: r.arrival_batch,
    pickupCycle: r.pickup_cycle,
    granularity: r.granularity,
    periodKey: r.period_key,
    triggerDate: r.trigger_date,
    description: r.description,
    metricValue: r.metric_value,
    threshold: r.threshold,
    status: r.status,
    createdAt: r.created_at,
    assignedTo: r.assigned_to,
    remark: r.remark,
    processedAt: r.processed_at,
    resolvedAt: r.resolved_at,
    processingDurationMinutes: r.processing_duration_minutes
  }));
};

export const updateWorkOrderStatus = async (
  workOrderId: string,
  newStatus: WorkOrderStatus,
  options: { remark?: string; assignedTo?: string } = {}
): Promise<WorkOrder | null> => {
  const getStmt = woDb.prepare('SELECT * FROM workorders WHERE work_order_id = ?');
  const existing = getStmt.get(workOrderId) as any;
  if (!existing) return null;

  const now = new Date().toISOString();
  let processedAt = existing.processed_at;
  let resolvedAt = existing.resolved_at;
  let duration = existing.processing_duration_minutes;

  if (!processedAt && (newStatus === 'processing' || newStatus === 'resolved' || newStatus === 'false_alarm')) {
    processedAt = now;
  }
  if (!resolvedAt && (newStatus === 'resolved' || newStatus === 'false_alarm')) {
    resolvedAt = now;
    const start = new Date(existing.created_at).getTime();
    duration = roundTo((new Date(resolvedAt).getTime() - start) / 60000, 2);
  }

  const updateStmt = woDb.prepare(`
    UPDATE workorders SET
      status = ?,
      remark = COALESCE(?, remark),
      assigned_to = COALESCE(?, assigned_to),
      processed_at = ?,
      resolved_at = ?,
      processing_duration_minutes = ?
    WHERE work_order_id = ?
  `);
  updateStmt.run(newStatus, options.remark ?? null, options.assignedTo ?? null, processedAt, resolvedAt, duration, workOrderId);

  const updated = getStmt.get(workOrderId) as any;
  return {
    workOrderId: updated.work_order_id,
    warningType: updated.warning_type,
    warningLevel: updated.warning_level,
    category: updated.category,
    arrivalBatch: updated.arrival_batch,
    pickupCycle: updated.pickup_cycle,
    granularity: updated.granularity,
    periodKey: updated.period_key,
    triggerDate: updated.trigger_date,
    description: updated.description,
    metricValue: updated.metric_value,
    threshold: updated.threshold,
    status: updated.status,
    createdAt: updated.created_at,
    assignedTo: updated.assigned_to,
    remark: updated.remark,
    processedAt: updated.processed_at,
    resolvedAt: updated.resolved_at,
    processingDurationMinutes: updated.processing_duration_minutes
  };
};

export const getWorkOrderStats = async (): Promise<WorkOrderStats> => {
  const row = woDb.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending,
      SUM(CASE WHEN status = 'processing' THEN 1 ELSE 0 END) as processing,
      SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
      SUM(CASE WHEN status = 'false_alarm' THEN 1 ELSE 0 END) as false_alarm,
      AVG(CASE WHEN status IN ('resolved', 'false_alarm') THEN processing_duration_minutes END) as avg_duration
    FROM workorders
  `).get() as any;

  const resolved = parseInt(row.resolved || '0');
  const falseAlarm = parseInt(row.false_alarm || '0');
  const total = parseInt(row.total || '0');
  const accuracyRate = (resolved + falseAlarm) > 0
    ? roundTo((resolved / (resolved + falseAlarm)) * 100, 2)
    : 0;
  const avgProcessingMinutes = roundTo(parseFloat(row.avg_duration || '0'), 2);

  return {
    total,
    pending: parseInt(row.pending || '0'),
    processing: parseInt(row.processing || '0'),
    resolved,
    falseAlarm,
    accuracyRate,
    avgProcessingMinutes
  };
};

export const getDashboardData = async (
  filter: FilterCondition = {}
): Promise<DashboardData> => {
  const granularity: Granularity = filter.granularity || 'week';

  const [tree, dailyStats] = await Promise.all([
    buildDrillDownTree(granularity, filter),
    fetchDailyStats({
      ...filter,
      startDate: (() => {
        const d = new Date();
        d.setDate(d.getDate() - 30);
        return d.toISOString().split('T')[0];
      })()
    })
  ]);

  const totalCurrentRevenue = roundTo(tree.reduce((s, n) => s + n.totalRevenue, 0), 2);
  const totalCurrentQuantity = roundTo(tree.reduce((s, n) => s + n.totalQuantity, 0), 2);
  const totalCurrentOverdue = roundTo(tree.reduce((s, n) => s + n.totalOverdueFee, 0), 2);
  const totalPrevRevenue = roundTo(tree.reduce((s, n) => s + (n.revenueMom?.previousValue || 0), 0), 2);
  const totalPrevQuantity = roundTo(tree.reduce((s, n) => s + (n.quantityMom?.previousValue || 0), 0), 2);
  const totalLYRevenue = roundTo(tree.reduce((s, n) => s + (n.revenueMom?.lastYearValue || 0), 0), 2);
  const totalLYQuantity = roundTo(tree.reduce((s, n) => s + (n.quantityMom?.lastYearValue || 0), 0), 2);
  const totalOrderCount = tree.reduce((s, n) => s + n.orderCount, 0);

  const revenueMom = roundTo(calculateMom(totalCurrentRevenue, totalPrevRevenue), 2);
  const quantityMom = roundTo(calculateMom(totalCurrentQuantity, totalPrevQuantity), 2);
  const revenueYoY = roundTo(calculateMom(totalCurrentRevenue, totalLYRevenue), 2);
  const quantityYoY = roundTo(calculateMom(totalCurrentQuantity, totalLYQuantity), 2);

  const periodInfoResult = await aggregationClient.get(`/period/range?granularity=${granularity}`);
  const ranges = periodInfoResult.data.data;

  const warnings = getAllWarnings(dailyStats, tree, granularity, ranges.current.key);

  const healthScore = computeHealthScore(tree, warnings);

  const attribution = await computeAttribution(
    'category',
    '__all__',
    granularity,
    'revenue',
    filter
  );

  await createWorkOrders(warnings);

  return {
    summary: {
      totalRevenue: totalCurrentRevenue,
      totalQuantity: totalCurrentQuantity,
      totalOverdueFee: totalCurrentOverdue,
      revenueMom,
      quantityMom,
      revenueYoY,
      quantityYoY,
      orderCount: totalOrderCount
    },
    granularity,
    periodInfo: {
      currentRange: { start: ranges.current.start, end: ranges.current.end },
      previousRange: { start: ranges.previous.start, end: ranges.previous.end },
      lastYearRange: { start: ranges.lastYear.start, end: ranges.lastYear.end }
    },
    drillDownTree: tree,
    attribution: attribution || undefined,
    healthScore,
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
    thresholds: WARNING_THRESHOLDS,
    defaultHealthConfig: DEFAULT_HEALTH_SCORE_CONFIG,
    mainFactorThreshold: MAIN_FACTOR_THRESHOLD,
    attributionMaxError: ATTRIBUTION_MAX_ERROR
  };
};
