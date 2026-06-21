import {
  calculateMom,
  checkConsecutiveDecline,
  checkOverdueFeeSpike,
  calculateRevenue,
  calculateQuantity,
  calculateAvgUnitPrice,
  WARNING_THRESHOLDS,
  roundTo
} from '../shared/formulas';

interface TestCase {
  name: string;
  passed: boolean;
  expected: any;
  actual: any;
}

const testResults: TestCase[] = [];

function test(name: string, fn: () => { expected: any; actual: any; equal: boolean }) {
  try {
    const result = fn();
    testResults.push({
      name,
      passed: result.equal,
      expected: result.expected,
      actual: result.actual
    });
  } catch (error) {
    testResults.push({
      name,
      passed: false,
      expected: 'no error',
      actual: (error as Error).message
    });
  }
}

test('营收计算 - 正常情况', () => {
  const quantities = [10, 5, 20];
  const unitPrices = [5, 8, 3];
  const expected = 10 * 5 + 5 * 8 + 20 * 3;
  const actual = calculateRevenue(quantities, unitPrices);
  return { expected, actual, equal: actual === expected };
});

test('销量计算 - 正常情况', () => {
  const quantities = [10, 5, 20, 3.5];
  const expected = 38.5;
  const actual = calculateQuantity(quantities);
  return { expected, actual, equal: actual === expected };
});

test('平均单价计算 - 正常情况', () => {
  const revenue = 150;
  const quantity = 30;
  const expected = 5;
  const actual = calculateAvgUnitPrice(revenue, quantity);
  return { expected, actual, equal: actual === expected };
});

test('环比计算 - 增长50%', () => {
  const current = 150;
  const previous = 100;
  const expected = 50;
  const actual = calculateMom(current, previous);
  return { expected, actual, equal: actual === expected };
});

test('环比计算 - 下降30%', () => {
  const current = 70;
  const previous = 100;
  const expected = -30;
  const actual = calculateMom(current, previous);
  return { expected, actual, equal: actual === expected };
});

test('环比计算 - 上期为0，本期有值', () => {
  const current = 100;
  const previous = 0;
  const expected = 1;
  const actual = calculateMom(current, previous);
  return { expected, actual, equal: actual === expected };
});

test('环比计算 - 负数值处理', () => {
  const current = -50;
  const previous = -100;
  const expected = 50;
  const actual = calculateMom(current, previous);
  return { expected, actual, equal: actual === expected };
});

test('连续三日下滑检测 - 确认为连续下滑', () => {
  const values = [100, 80, 60];
  const result = checkConsecutiveDecline(values);
  return {
    expected: { isConsecutive: true, declineRate: 40 },
    actual: { isConsecutive: result.isConsecutive, declineRate: roundTo(result.declineRate, 2) },
    equal: result.isConsecutive && Math.abs(result.declineRate - 40) < 0.01
  };
});

test('连续三日下滑检测 - 非连续下滑', () => {
  const values = [100, 120, 110];
  const result = checkConsecutiveDecline(values);
  return {
    expected: { isConsecutive: false },
    actual: { isConsecutive: result.isConsecutive },
    equal: !result.isConsecutive
  };
});

test('连续三日下滑检测 - 刚好达到黄色预警阈值', () => {
  const values = [100, 90, 80];
  const result = checkConsecutiveDecline(values);
  const isYellowWarning = result.declineRate >= WARNING_THRESHOLDS.salesDecline.yellow * 100;
  return {
    expected: { isConsecutive: true, isYellowWarning: true, declineRate: 20 },
    actual: { isConsecutive: result.isConsecutive, isYellowWarning, declineRate: roundTo(result.declineRate, 2) },
    equal: result.isConsecutive && isYellowWarning && Math.abs(result.declineRate - 20) < 0.01
  };
});

test('连续三日下滑检测 - 达到红色预警阈值', () => {
  const values = [100, 70, 40];
  const result = checkConsecutiveDecline(values);
  const isRedWarning = result.declineRate >= WARNING_THRESHOLDS.salesDecline.red * 100;
  return {
    expected: { isConsecutive: true, isRedWarning: true, declineRate: 60 },
    actual: { isConsecutive: result.isConsecutive, isRedWarning, declineRate: roundTo(result.declineRate, 2) },
    equal: result.isConsecutive && isRedWarning && Math.abs(result.declineRate - 60) < 0.01
  };
});

test('连续三日下滑检测 - 数据不足3天', () => {
  const values = [100, 80];
  const result = checkConsecutiveDecline(values);
  return {
    expected: { isConsecutive: false },
    actual: { isConsecutive: result.isConsecutive },
    equal: !result.isConsecutive
  };
});

test('逾期费飙升检测 - 正常无飙升', () => {
  const values = [100, 110, 95, 105, 100, 102, 98, 110];
  const result = checkOverdueFeeSpike(values);
  return {
    expected: { isSpike: false },
    actual: { isSpike: result.isSpike },
    equal: !result.isSpike
  };
});

test('逾期费飙升检测 - 达到黄色预警', () => {
  const values = [100, 100, 100, 100, 100, 100, 100, 350];
  const result = checkOverdueFeeSpike(values);
  const isYellow = result.spikeRate >= WARNING_THRESHOLDS.overdueFeeSpike.yellow * 100;
  const isRed = result.spikeRate >= WARNING_THRESHOLDS.overdueFeeSpike.red * 100;
  return {
    expected: { isSpike: true, isYellow: true, isRed: false, spikeRate: 250 },
    actual: { isSpike: result.isSpike, isYellow, isRed, spikeRate: roundTo(result.spikeRate, 2) },
    equal: result.isSpike && isYellow && !isRed && Math.abs(result.spikeRate - 250) < 0.01
  };
});

test('逾期费飙升检测 - 达到红色预警', () => {
  const values = [100, 100, 100, 100, 100, 100, 100, 500];
  const result = checkOverdueFeeSpike(values);
  const isRed = result.spikeRate >= WARNING_THRESHOLDS.overdueFeeSpike.red * 100;
  return {
    expected: { isSpike: true, isRed: true, spikeRate: 400 },
    actual: { isSpike: result.isSpike, isRed, spikeRate: roundTo(result.spikeRate, 2) },
    equal: result.isSpike && isRed && Math.abs(result.spikeRate - 400) < 0.01
  };
});

test('逾期费飙升检测 - 数据不足8天', () => {
  const values = [100, 200, 300, 500, 1000];
  const result = checkOverdueFeeSpike(values);
  return {
    expected: { isSpike: false },
    actual: { isSpike: result.isSpike },
    equal: !result.isSpike
  };
});

test('四舍五入函数 - 保留2位小数', () => {
  const value = 123.45678;
  const expected = 123.46;
  const actual = roundTo(value, 2);
  return { expected, actual, equal: actual === expected };
});

test('四舍五入函数 - 保留0位小数', () => {
  const value = 123.6;
  const expected = 124;
  const actual = roundTo(value, 0);
  return { expected, actual, equal: actual === expected };
});

console.log('========================================');
console.log('  固定计算公式单元测试');
console.log('========================================\n');

testResults.forEach((result, index) => {
  const status = result.passed ? '✓ 通过' : '✗ 失败';
  const color = result.passed ? '\x1b[32m' : '\x1b[31m';
  const reset = '\x1b[0m';

  console.log(`${color}${status}${reset} ${index + 1}. ${result.name}`);

  if (!result.passed) {
    console.log(`   期望: ${JSON.stringify(result.expected)}`);
    console.log(`   实际: ${JSON.stringify(result.actual)}`);
  }
});

const passedCount = testResults.filter(r => r.passed).length;
const totalCount = testResults.length;
const passRate = (passedCount / totalCount * 100).toFixed(1);

console.log('\n========================================');
console.log(`测试结果: ${passedCount}/${totalCount} 通过 (${passRate}%)`);
console.log('========================================');

if (passedCount === totalCount) {
  console.log('\n\x1b[32m✓ 所有测试通过！计算公式验证正确。\x1b[0m');
  console.log('\n预警阈值配置:');
  console.log(`  销量连续下滑 - 黄色预警: ${WARNING_THRESHOLDS.salesDecline.yellow * 100}%`);
  console.log(`  销量连续下滑 - 红色预警: ${WARNING_THRESHOLDS.salesDecline.red * 100}%`);
  console.log(`  逾期费飙升 - 黄色预警: ${WARNING_THRESHOLDS.overdueFeeSpike.yellow * 100}%`);
  console.log(`  逾期费飙升 - 红色预警: ${WARNING_THRESHOLDS.overdueFeeSpike.red * 100}%`);
  process.exit(0);
} else {
  console.log('\n\x1b[31m✗ 部分测试失败，请检查计算公式。\x1b[0m');
  process.exit(1);
}
