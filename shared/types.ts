export type Granularity = 'day' | 'week' | 'month';

export type DrillDownLevel = 'category' | 'arrivalBatch' | 'pickupCycle';

export interface OrderItem {
  orderId: string;
  orderDate: string;
  productId: string;
  productName: string;
  category: string;
  arrivalBatch: string;
  pickupCycle: string;
  quantity: number;
  unitPrice: number;
  revenue: number;
  overdueFee: number;
  actualPickupDate?: string;
}

export interface AggregationKey {
  category: string;
  arrivalBatch: string;
  pickupCycle: string;
}

export interface AggregatedStats extends AggregationKey {
  totalQuantity: number;
  totalRevenue: number;
  totalOverdueFee: number;
  orderCount: number;
  avgUnitPrice: number;
  statDate: string;
}

export interface PeriodAggregatedStats extends AggregatedStats {
  periodKey: string;
  periodLabel: string;
  granularity: Granularity;
}

export interface MultiPeriodStats {
  current: PeriodAggregatedStats[];
  previous: PeriodAggregatedStats[];
  lastYear: PeriodAggregatedStats[];
  periodInfo: {
    granularity: Granularity;
    currentRange: { start: string; end: string };
    previousRange: { start: string; end: string };
    lastYearRange: { start: string; end: string };
  };
}

export interface YoYMoMResult extends AggregationKey {
  currentValue: number;
  previousValue: number;
  lastYearValue: number;
  momRate: number;
  momValue: number;
  yoyRate: number;
  yoyValue: number;
  indicator: 'quantity' | 'revenue' | 'overdueFee';
}

export interface DrillDownNode extends AggregationKey {
  level: DrillDownLevel;
  key: string;
  displayName: string;
  totalQuantity: number;
  totalRevenue: number;
  totalOverdueFee: number;
  orderCount: number;
  revenueMom: YoYMoMResult | null;
  quantityMom: YoYMoMResult | null;
  overdueMom: YoYMoMResult | null;
  children: DrillDownNode[] | null;
  expanded: boolean;
}

export interface DailyStats extends AggregationKey {
  date: string;
  quantity: number;
  revenue: number;
  overdueFee: number;
}

export interface WeeklyComparison {
  currentWeek: AggregatedStats[];
  previousWeek: AggregatedStats[];
}

export interface MomResult extends AggregationKey {
  currentValue: number;
  previousValue: number;
  momRate: number;
  momValue: number;
  indicator: 'quantity' | 'revenue' | 'overdueFee';
}

export interface ContributionBreakdown {
  key: string;
  displayName: string;
  level: DrillDownLevel;
  currentValue: number;
  previousValue: number;
  deltaValue: number;
  contributionAmount: number;
  contributionRatio: number;
  isMainFactor: boolean;
}

export interface AttributionResult {
  parentKey: string;
  parentLevel: DrillDownLevel;
  indicator: 'revenue' | 'quantity';
  parentDelta: number;
  parentCurrent: number;
  parentPrevious: number;
  totalContribution: number;
  maxAbsError: number;
  breakdowns: ContributionBreakdown[];
}

export interface HealthScoreConfig {
  revenueMomWeight: number;
  quantityMomWeight: number;
  overdueRatioWeight: number;
  warningCountWeight: number;
  revenueMomTarget: number;
  quantityMomTarget: number;
  overdueRatioTarget: number;
  warningCountTarget: number;
}

export interface HealthScoreDetail {
  revenueMomScore: number;
  quantityMomScore: number;
  overdueRatioScore: number;
  warningCountScore: number;
  totalScore: number;
  level: 'excellent' | 'good' | 'normal' | 'warning' | 'danger';
  weights: HealthScoreConfig;
  rawMetrics: {
    revenueMom: number;
    quantityMom: number;
    overdueRatio: number;
    warningCount: number;
  };
}

export type WarningType = 'sales_decline' | 'overdue_fee_spike' | 'revenue_drop' | 'quantity_drop';

export type WorkOrderStatus = 'pending' | 'processing' | 'resolved' | 'false_alarm';

export interface WarningRecord extends AggregationKey {
  warningType: WarningType;
  warningLevel: 'yellow' | 'red';
  triggerDate: string;
  description: string;
  metricValue: number;
  threshold: number;
  granularity: Granularity;
  periodKey: string;
}

export interface WorkOrder {
  workOrderId: string;
  warningType: WarningType;
  warningLevel: 'yellow' | 'red';
  category: string;
  arrivalBatch: string;
  pickupCycle: string;
  granularity: Granularity;
  periodKey: string;
  triggerDate: string;
  description: string;
  metricValue: number;
  threshold: number;
  status: WorkOrderStatus;
  createdAt: string;
  assignedTo?: string;
  remark?: string;
  processedAt?: string;
  resolvedAt?: string;
  processingDurationMinutes?: number;
}

export interface WorkOrderStats {
  total: number;
  pending: number;
  processing: number;
  resolved: number;
  falseAlarm: number;
  accuracyRate: number;
  avgProcessingMinutes: number;
}

export interface FilterCondition {
  categories?: string[];
  arrivalBatches?: string[];
  pickupCycles?: string[];
  startDate?: string;
  endDate?: string;
  groupBy?: ('category' | 'arrivalBatch' | 'pickupCycle')[];
  granularity?: Granularity;
  drillDownLevel?: DrillDownLevel;
  parentKey?: string;
  parentLevel?: DrillDownLevel;
}

export interface DashboardData {
  summary: {
    totalRevenue: number;
    totalQuantity: number;
    totalOverdueFee: number;
    revenueMom: number;
    quantityMom: number;
    revenueYoY: number;
    quantityYoY: number;
    orderCount: number;
  };
  granularity: Granularity;
  periodInfo: {
    currentRange: { start: string; end: string };
    previousRange: { start: string; end: string };
    lastYearRange: { start: string; end: string };
  };
  drillDownTree: DrillDownNode[];
  attribution?: AttributionResult;
  healthScore: HealthScoreDetail;
  warnings: WarningRecord[];
  dailyTrend: DailyStats[];
  lastUpdated: string;
}

export interface FormulaMeta {
  name: string;
  formula: string;
  description: string;
  example: string;
}

export interface VerificationResult {
  panelValue: number;
  manualValue: number;
  diff: number;
  diffPercent: number;
  isMatch: boolean;
}

export interface CacheStats {
  hit: number;
  miss: number;
  evict: number;
  size: number;
}

