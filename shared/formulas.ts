import { FormulaMeta } from '../shared/types';

export const FORMULAS: Record<string, FormulaMeta> = {
  revenue: {
    name: '营收',
    formula: '营收 = Σ(商品数量 × 单价)',
    description: '所有订单商品的销售金额总和，不含逾期扣费',
    example: '订单A: 10kg × 5元 = 50元，订单B: 5kg × 8元 = 40元，营收 = 90元'
  },
  quantity: {
    name: '销量',
    formula: '销量 = Σ(商品数量)',
    description: '所有订单商品的数量总和',
    example: '订单A: 10kg，订单B: 5kg，销量 = 15kg'
  },
  overdueFee: {
    name: '逾期扣费',
    formula: '逾期扣费 = Σ(单笔订单逾期费用)',
    description: '所有订单产生的逾期扣费金额总和',
    example: '订单A逾期扣费5元，订单B逾期扣费3元，总计 = 8元'
  },
  mom: {
    name: '环比增长率',
    formula: '环比增长率 = ((本期数值 - 上期数值) / |上期数值|) × 100%',
    description: '本周相对上周的增减幅度，正数表示增长，负数表示下降',
    example: '本周销量150kg，上周销量100kg，环比 = ((150-100)/100) × 100% = +50%'
  },
  avgUnitPrice: {
    name: '平均单价',
    formula: '平均单价 = 营收 / 销量',
    description: '总营收除以总销量得到的平均价格',
    example: '营收90元，销量15kg，平均单价 = 90 / 15 = 6元/kg'
  },
  salesDeclineWarning: {
    name: '连续三日销量下滑预警',
    formula: '连续三日下滑 = Day2 < Day1 且 Day3 < Day2，下滑幅度 = ((Day1 - Day3) / Day1) × 100%',
    description: '连续三日销量逐日下降，且累计下滑幅度超过阈值触发预警',
    example: '三天销量：100kg → 80kg → 60kg，下滑幅度 = ((100-60)/100) × 100% = 40%，触发红色预警'
  },
  overdueFeeSpikeWarning: {
    name: '逾期扣费异常飙升预警',
    formula: '异常飙升 = (当日逾期扣费 - 近7日均值) / 近7日均值 × 100% > 阈值',
    description: '当日逾期扣费相对于近7日均值的增长幅度超过阈值触发预警',
    example: '近7日日均逾期费100元，当日500元，增幅 = ((500-100)/100) × 100% = 400%，触发红色预警'
  }
};

export const WARNING_THRESHOLDS = {
  salesDecline: {
    yellow: 0.2,
    red: 0.35
  },
  overdueFeeSpike: {
    yellow: 2.0,
    red: 3.0
  },
  consecutiveDays: 3
};

export const calculateRevenue = (quantities: number[], unitPrices: number[]): number => {
  return quantities.reduce((sum, qty, idx) => sum + qty * unitPrices[idx], 0);
};

export const calculateQuantity = (quantities: number[]): number => {
  return quantities.reduce((sum, qty) => sum + qty, 0);
};

export const calculateMom = (current: number, previous: number): number => {
  if (previous === 0) return current > 0 ? 1 : 0;
  return ((current - previous) / Math.abs(previous)) * 100;
};

export const calculateAvgUnitPrice = (revenue: number, quantity: number): number => {
  return quantity > 0 ? revenue / quantity : 0;
};

export const checkConsecutiveDecline = (dailyValues: number[]): {
  isConsecutive: boolean;
  declineRate: number;
  days: number[];
} => {
  if (dailyValues.length < 3) {
    return { isConsecutive: false, declineRate: 0, days: [] };
  }

  const recent = dailyValues.slice(-3);
  const isConsecutive = recent[1] < recent[0] && recent[2] < recent[1];
  const declineRate = recent[0] > 0
    ? ((recent[0] - recent[2]) / recent[0]) * 100
    : 0;

  return { isConsecutive, declineRate, days: recent };
};

export const checkOverdueFeeSpike = (dailyFees: number[]): {
  isSpike: boolean;
  spikeRate: number;
  today: number;
  sevenDayAvg: number;
} => {
  if (dailyFees.length < 8) {
    return { isSpike: false, spikeRate: 0, today: 0, sevenDayAvg: 0 };
  }

  const today = dailyFees[dailyFees.length - 1];
  const previousSeven = dailyFees.slice(-8, -1);
  const sevenDayAvg = previousSeven.reduce((sum, val) => sum + val, 0) / 7;

  const spikeRate = sevenDayAvg > 0
    ? ((today - sevenDayAvg) / sevenDayAvg) * 100
    : today > 0 ? 100 : 0;

  const isSpike = spikeRate >= WARNING_THRESHOLDS.overdueFeeSpike.yellow * 100;

  return { isSpike, spikeRate, today, sevenDayAvg };
};

export const roundTo = (value: number, decimals: number = 2): number => {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
};
