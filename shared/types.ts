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

export interface WarningRecord extends AggregationKey {
  warningType: 'sales_decline' | 'overdue_fee_spike';
  warningLevel: 'yellow' | 'red';
  triggerDate: string;
  description: string;
  metricValue: number;
  threshold: number;
}

export interface FilterCondition {
  categories?: string[];
  arrivalBatches?: string[];
  pickupCycles?: string[];
  startDate?: string;
  endDate?: string;
  groupBy?: ('category' | 'arrivalBatch' | 'pickupCycle')[];
}

export interface DashboardData {
  summary: {
    totalRevenue: number;
    totalQuantity: number;
    totalOverdueFee: number;
    revenueMom: number;
    quantityMom: number;
    orderCount: number;
  };
  categoryStats: (AggregatedStats & { mom: MomResult })[];
  batchStats: (AggregatedStats & { mom: MomResult })[];
  cycleStats: (AggregatedStats & { mom: MomResult })[];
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
