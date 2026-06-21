import { FormulaMeta, HealthScoreConfig, HealthScoreDetail, AggregatedStats, YoYMoMResult, AggregationKey, DrillDownLevel, AttributionResult, ContributionBreakdown } from './types';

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
    formula: '环比增长率 = ((本期数值 - 上期数值) / |上期数值|) × 100%，上期=0且本期>0时返回100%，都为0返回0%',
    description: '本期相对上一个同长度周期的增减幅度，正数表示增长，负数表示下降',
    example: '本周营收15000元，上周营收10000元，环比 = ((15000-10000)/10000 × 100% = +50%'
  },
  yoy: {
    name: '同比增长率',
    formula: '同比增长率 = ((本期数值 - 去年同期数值) / |去年同期数值|) × 100%，去年同期=0且本期>0时返回100%，都为0返回0%',
    description: '本期相对去年同一周期的增减幅度，跨年/跨月/二月闰年均按自然周期对齐计算',
    example: '2024年2月营收12000元，2023年2月营收10000元，同比 = ((12000-10000)/10000 × 100% = +20%'
  },
  avgUnitPrice: {
    name: '平均单价',
    formula: '平均单价 = 营收 / 销量',
    description: '总营收除以总销量得到的平均价格',
    example: '营收90元，销量15kg，平均单价 = 90 / 15 = 6元/kg'
  },
  salesDeclineWarning: {
    name: '连续三日销量下滑预警',
    formula: '连续三日下滑 = Day2 < Day1 且 Day3 < Day2，下滑幅度 = ((Day1 - Day3) / Day1 × 100%，连续三日逐日下降且累计幅度超过阈值触发',
    description: '连续三日销量逐日下降，且累计下滑幅度超过阈值触发预警',
    example: '三天销量：100kg → 80kg → 60kg，下滑幅度 = ((100-60)/100 × 100% = 40%，触发红色预警'
  },
  overdueFeeSpikeWarning: {
    name: '逾期扣费异常飙升预警',
    formula: '异常飙升 = (当日逾期扣费 - 近7日均值) / 近7日均值 × 100% > 阈值',
    description: '当日逾期扣费相对于近7日均值的增长幅度超过阈值触发预警',
    example: '近7日日均逾期费100元，当日500元，增幅 = ((500-100)/100 × 100% = 400%，触发红色预警'
  },
  contributionAmount: {
    name: '贡献度金额（可加性归因）',
    formula: '子项i贡献金额 = 子项i(本期 - 上期)，∑子项贡献金额 = 父项(本期 - 上期)，末项用差值修正，使∑贡献 = 父项Δ，保证误差 ≤ 0.01元',
    description: '将父维度的总变动额按子维度逐项拆解，各项贡献之和严格等于父项变动，末项承担舍入误差修正',
    example: '父项营收变动+1000元，子A贡献+600元，子B贡献+400.01元，末项B修正为+400元，合计恰好+1000元'
  },
  contributionRatio: {
    name: '贡献度占比',
    formula: '子项i贡献占比 = (子项i贡献金额 / |父项变动金额|) × 100%，按贡献绝对值排序后，Top≥30%标记为主因子',
    description: '各子项对父项总变动的贡献比例，主因子=贡献绝对值≥30%或贡献绝对值最大的前两项',
    example: '父项+1000元，子A+600元(60%主因子)，子B+300元(30%主因子)，子C+100元(10%)'
  },
  overdueRatio: {
    name: '逾期费占比',
    formula: '逾期费占比 = 逾期扣费 / 营收 × 100%',
    description: '当期逾期扣费占当期营收的比例，用于健康度评分的子项之一',
    example: '营收10000元，逾期扣费50元，占比=0.5%'
  },
  healthScore: {
    name: '经营健康度评分',
    formula: '总分 = 营收环比得分xW1 + 销量环比得分xW2 + 逾期占比得分xW3 + 预警条数得分xW4，各子项得分0~100，权重可配，满分为100',
    description: '子项得分计算：指标达到目标值得分 = min(max(实际值/目标值, 0), 1) x 100（反向指标取倒数，实际值越小得分越高）；总分>=90优秀，>=75良好，>=60正常，>=40预警，<40危险',
    example: '营收环比+10%目标5%得100分，销量+8%目标5%得100分，逾期0.3%目标0.5%得100分，预警1条目标0条得80分，W=0.3/0.3/0.2/0.2，总分=96分=优秀'
  },
  workOrderAccuracy: {
    name: '预警准确率',
    formula: '准确率 = 已解决工单数 / (已解决工单数 + 误报工单数) × 100%',
    description: '所有已关闭工单中被确认为真实问题的比例，反映预警质量',
    example: '已解决45单，误报5单，准确率=45/50=90%'
  },
  avgProcessingTime: {
    name: '平均处理时长',
    formula: '平均处理时长(分钟) = Σ(工单resolvedAt - 工单createdAt，单位分钟) / 已解决工单数',
    description: '从工单从创建到标记已解决的平均耗时（分钟），反映运营响应效率',
    example: '工单1: 30分钟，工单2: 60分钟，平均=45分钟'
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
  consecutiveDays: 3,
  revenueDrop: {
    yellow: -0.1,
    red: -0.2
  },
  quantityDrop: {
    yellow: -0.1,
    red: -0.2
  }
};

export const DEFAULT_HEALTH_SCORE_CONFIG: HealthScoreConfig = {
  revenueMomWeight: 0.30,
  quantityMomWeight: 0.30,
  overdueRatioWeight: 0.20,
  warningCountWeight: 0.20,
  revenueMomTarget: 5,
  quantityMomTarget: 5,
  overdueRatioTarget: 0.5,
  warningCountTarget: 0
};

export const MAIN_FACTOR_THRESHOLD = 0.30;
export const ATTRIBUTION_MAX_ERROR = 0.01;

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

export const calculateYoY = (current: number, lastYear: number): number => {
  if (lastYear === 0) return current > 0 ? 100 : 0;
  return ((current - lastYear) / Math.abs(lastYear)) * 100;
};

export const calculateYoYMoM = (
  current: number,
  previous: number,
  lastYear: number
): { momRate: number; momValue: number; yoyRate: number; yoyValue: number } => {
  return {
    momRate: roundTo(calculateMom(current, previous), 2),
    momValue: roundTo(current - previous, 2),
    yoyRate: roundTo(calculateYoY(current, lastYear), 2),
    yoyValue: roundTo(current - lastYear, 2)
  };
};

export const calculateContributionAttribution = (
  parentDelta: number,
  childrenRaw: Array<{
    key: string;
    displayName: string;
    level: DrillDownLevel;
    currentValue: number;
    previousValue: number;
  }>
): AttributionResult => {
  const parentCurrent = childrenRaw.reduce((s, c) => s + c.currentValue, 0);
  const parentPrevious = childrenRaw.reduce((s, c) => s + c.previousValue, 0);
  const expectedDelta = roundTo(parentCurrent - parentPrevious, 2);

  const rawContributions = childrenRaw.map(c => ({
    ...c,
    deltaValue: roundTo(c.currentValue - c.previousValue, 2),
    contributionAmount: roundTo(c.currentValue - c.previousValue, 2)
  }));

  rawContributions.sort((a, b) => Math.abs(b.contributionAmount) - Math.abs(a.contributionAmount));

  const sumBeforeFix = rawContributions.reduce((s, c) => s + c.contributionAmount, 0);
  const diff = roundTo(expectedDelta - sumBeforeFix, 2);

  if (rawContributions.length > 0 && Math.abs(diff) >= ATTRIBUTION_MAX_ERROR / 2) {
    rawContributions[rawContributions.length - 1].contributionAmount = roundTo(
      rawContributions[rawContributions.length - 1].contributionAmount + diff,
      2
    );
  }

  const absParentDelta = Math.abs(expectedDelta);
  const breakdowns: ContributionBreakdown[] = rawContributions.map((c, idx) => {
    const contributionRatio = absParentDelta > 0
      ? roundTo((Math.abs(c.contributionAmount) / absParentDelta) * 100, 2)
      : 0;
    const isMainFactor = contributionRatio >= MAIN_FACTOR_THRESHOLD * 100 || idx < 2;
    return {
      key: c.key,
      displayName: c.displayName,
      level: c.level,
      currentValue: roundTo(c.currentValue, 2),
      previousValue: roundTo(c.previousValue, 2),
      deltaValue: c.deltaValue,
      contributionAmount: roundTo(c.contributionAmount, 2),
      contributionRatio,
      isMainFactor
    };
  });

  const totalContribution = roundTo(breakdowns.reduce((s, b) => s + b.contributionAmount, 0), 2);
  const maxAbsError = Math.max(...breakdowns.map(b => Math.abs(b.contributionAmount - b.deltaValue)), 0);

  return {
    parentKey: 'root',
    parentLevel: 'category',
    indicator: 'revenue',
    parentDelta: expectedDelta,
    parentCurrent: roundTo(parentCurrent, 2),
    parentPrevious: roundTo(parentPrevious, 2),
    totalContribution,
    maxAbsError: roundTo(maxAbsError, 4),
    breakdowns
  };
};

export const calculateHealthScore = (
  metrics: {
    revenueMom: number;
    quantityMom: number;
    overdueRatio: number;
    warningCount: number;
  },
  config: HealthScoreConfig = DEFAULT_HEALTH_SCORE_CONFIG
): HealthScoreDetail => {
  const calcSubScore = (actual: number, target: number, inverse: boolean = false): number => {
    if (target === 0) {
      if (actual === 0) return 100;
      return inverse ? Math.max(0, 100 - actual * 20) : Math.min(100, actual * 100);
    }
    const ratio = inverse ? (actual <= target ? 1 : target / actual) : (actual >= target ? 1 : actual / target);
    return roundTo(Math.max(0, Math.min(1, ratio)) * 100, 2);
  };

  const revenueMomScore = calcSubScore(metrics.revenueMom, config.revenueMomTarget);
  const quantityMomScore = calcSubScore(metrics.quantityMom, config.quantityMomTarget);
  const overdueRatioScore = calcSubScore(metrics.overdueRatio, config.overdueRatioTarget, true);
  const warningCountScore = calcSubScore(metrics.warningCount, config.warningCountTarget, true);

  const totalScore = roundTo(
    revenueMomScore * config.revenueMomWeight +
    quantityMomScore * config.quantityMomWeight +
    overdueRatioScore * config.overdueRatioWeight +
    warningCountScore * config.warningCountWeight,
    2
  );

  let level: HealthScoreDetail['level'];
  if (totalScore >= 90) level = 'excellent';
  else if (totalScore >= 75) level = 'good';
  else if (totalScore >= 60) level = 'normal';
  else if (totalScore >= 40) level = 'warning';
  else level = 'danger';

  return {
    revenueMomScore,
    quantityMomScore,
    overdueRatioScore,
    warningCountScore,
    totalScore,
    level,
    weights: config,
    rawMetrics: { ...metrics }
  };
};

export const getHealthScoreLevelText = (level: HealthScoreDetail['level']): string => {
  const map = { excellent: '优秀', good: '良好', normal: '正常', warning: '预警', danger: '危险' };
  return map[level];
};

export const getHealthScoreLevelColor = (level: HealthScoreDetail['level']): string => {
  const map = { excellent: '#52c41a', good: '#1890ff', normal: '#8c8c8c', warning: '#faad14', danger: '#ff4d4f' };
  return map[level];
};
