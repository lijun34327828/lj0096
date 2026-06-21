import Database from 'better-sqlite3';
import path from 'path';
import crypto from 'crypto';
import {
  OrderItem, AggregatedStats, DailyStats, FilterCondition, Granularity,
  PeriodAggregatedStats, MultiPeriodStats, DrillDownLevel, CacheStats
} from '../../shared/types';
import { roundTo } from '../../shared/formulas';

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data.db');
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('temp_store = MEMORY');
db.pragma('mmap_size = 30000000000');

interface CacheEntry<T> {
  value: T;
  timestamp: number;
  ttl: number;
}

class LRUCache<K, V> {
  private cache: Map<K, CacheEntry<V>>;
  private maxSize: number;
  private ttl: number;
  private _hits: number = 0;
  private _misses: number = 0;
  private _evicts: number = 0;

  constructor(maxSize: number = 500, ttlMs: number = 5 * 60 * 1000) {
    this.cache = new Map();
    this.maxSize = maxSize;
    this.ttl = ttlMs;
  }

  get(key: K): V | undefined {
    const entry = this.cache.get(key);
    if (!entry) { this._misses++; return undefined; }
    if (Date.now() - entry.timestamp > this.ttl) {
      this.cache.delete(key);
      this._evicts++;
      this._misses++;
      return undefined;
    }
    this._hits++;
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.value;
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) this.cache.delete(key);
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
        this._evicts++;
      }
    }
    this.cache.set(key, { value, timestamp: Date.now(), ttl: this.ttl });
  }

  clear(): void {
    this._evicts += this.cache.size;
    this.cache.clear();
  }

  invalidateByPattern(patternFn: (key: K) => boolean): void {
    for (const key of Array.from(this.cache.keys())) {
      if (patternFn(key)) {
        this.cache.delete(key);
        this._evicts++;
      }
    }
  }

  stats(): CacheStats {
    return { hit: this._hits, miss: this._misses, evict: this._evicts, size: this.cache.size };
  }
}

const aggregationCache = new LRUCache<string, any>(1000, 5 * 60 * 1000);
const dimensionsCache = new LRUCache<string, any>(10, 10 * 60 * 1000);

const getCacheKey = (prefix: string, params: any): string => {
  const serialized = JSON.stringify(params);
  return `${prefix}:${crypto.createHash('md5').update(serialized).digest('hex')}`;
};

export const clearAllCaches = (): void => {
  aggregationCache.clear();
  dimensionsCache.clear();
};

export const getCacheStatistics = (): { aggregation: CacheStats; dimensions: CacheStats } => {
  return {
    aggregation: aggregationCache.stats(),
    dimensions: dimensionsCache.stats()
  };
};

export const initDatabase = async () => {
  db.exec(`
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT UNIQUE NOT NULL,
      order_date TEXT NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      category TEXT NOT NULL,
      arrival_batch TEXT NOT NULL,
      pickup_cycle TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit_price REAL NOT NULL,
      revenue REAL NOT NULL,
      overdue_fee REAL DEFAULT 0,
      actual_pickup_date TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date);
    CREATE INDEX IF NOT EXISTS idx_orders_category ON orders(category);
    CREATE INDEX IF NOT EXISTS idx_orders_batch ON orders(arrival_batch);
    CREATE INDEX IF NOT EXISTS idx_orders_cycle ON orders(pickup_cycle);
    CREATE INDEX IF NOT EXISTS idx_orders_cat_date ON orders(category, order_date);
    CREATE INDEX IF NOT EXISTS idx_orders_batch_date ON orders(arrival_batch, order_date);
    CREATE INDEX IF NOT EXISTS idx_orders_cycle_date ON orders(pickup_cycle, order_date);

    CREATE TABLE IF NOT EXISTS import_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      batch_id TEXT UNIQUE NOT NULL,
      total_count INTEGER NOT NULL,
      success_count INTEGER DEFAULT 0,
      failed_count INTEGER DEFAULT 0,
      status TEXT DEFAULT 'processing',
      error_message TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      finished_at TEXT
    );
  `);

  try { db.exec(`ALTER TABLE orders ADD COLUMN updated_at TEXT`); } catch {}
  try { db.exec(`ALTER TABLE orders ADD COLUMN created_at TEXT DEFAULT CURRENT_TIMESTAMP`); } catch {}
  try { db.exec(`ALTER TABLE import_batches ADD COLUMN error_message TEXT`); } catch {}
  try { db.exec(`ALTER TABLE import_batches ADD COLUMN finished_at TEXT`); } catch {}
  console.log('[8876] SQLite 数据库初始化完成:', DB_PATH);
};

export const insertOrder = async (order: OrderItem): Promise<void> => {
  const stmt = db.prepare(`
    INSERT INTO orders (
      order_id, order_date, product_id, product_name, category,
      arrival_batch, pickup_cycle, quantity, unit_price, revenue,
      overdue_fee, actual_pickup_date, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT(order_id) DO UPDATE SET
      quantity = excluded.quantity,
      revenue = excluded.revenue,
      overdue_fee = excluded.overdue_fee,
      actual_pickup_date = excluded.actual_pickup_date,
      updated_at = CURRENT_TIMESTAMP
  `);
  const result = stmt.run(
    order.orderId, order.orderDate, order.productId, order.productName,
    order.category, order.arrivalBatch, order.pickupCycle,
    order.quantity, order.unitPrice, order.revenue,
    order.overdueFee, order.actualPickupDate || null
  );

  const affectedDates = new Set<string>();
  affectedDates.add(order.orderDate);
  if (order.actualPickupDate) affectedDates.add(order.actualPickupDate);
  invalidateCachesForDates(Array.from(affectedDates));
  dimensionsCache.clear();
};

export const batchInsertOrders = async (orders: OrderItem[], batchId?: string): Promise<{ count: number; batchId: string }> => {
  const actualBatchId = batchId || `BATCH_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const insertTx = db.transaction((orderList: OrderItem[], bid: string) => {
    const batchStmt = db.prepare(`
      INSERT OR IGNORE INTO import_batches (batch_id, total_count, status)
      VALUES (?, ?, 'processing')
    `);
    try { batchStmt.run(bid, orderList.length); } catch {}

    const stmt = db.prepare(`
      INSERT INTO orders (
        order_id, order_date, product_id, product_name, category,
        arrival_batch, pickup_cycle, quantity, unit_price, revenue,
        overdue_fee, actual_pickup_date, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT(order_id) DO UPDATE SET
        quantity = excluded.quantity,
        revenue = excluded.revenue,
        overdue_fee = excluded.overdue_fee,
        actual_pickup_date = excluded.actual_pickup_date,
        updated_at = CURRENT_TIMESTAMP
    `);

    const affectedDates = new Set<string>();
    let successCount = 0;
    let failedCount = 0;

    for (const order of orderList) {
      try {
        stmt.run(
          order.orderId, order.orderDate, order.productId, order.productName,
          order.category, order.arrivalBatch, order.pickupCycle,
          order.quantity, order.unitPrice, order.revenue,
          order.overdueFee, order.actualPickupDate || null
        );
        successCount++;
        affectedDates.add(order.orderDate);
        if (order.actualPickupDate) affectedDates.add(order.actualPickupDate);
      } catch {
        failedCount++;
      }
    }

    const updateStmt = db.prepare(`
      UPDATE import_batches SET
        success_count = ?,
        failed_count = ?,
        status = 'completed',
        finished_at = CURRENT_TIMESTAMP
      WHERE batch_id = ?
    `);
    updateStmt.run(successCount, failedCount, bid);

    invalidateCachesForDates(Array.from(affectedDates));
    dimensionsCache.clear();

    return successCount;
  });

  try {
    const count = insertTx(orders, actualBatchId);
    return { count, batchId: actualBatchId };
  } catch (error) {
    db.prepare(`
      UPDATE import_batches SET
        status = 'failed',
        error_message = ?,
        finished_at = CURRENT_TIMESTAMP
      WHERE batch_id = ?
    `).run((error as Error).message.slice(0, 500), actualBatchId);
    throw error;
  }
};

const invalidateCachesForDates = (dates: string[]): void => {
  if (dates.length === 0) return;
  const minDate = dates.reduce((a, b) => a < b ? a : b);
  const maxDate = dates.reduce((a, b) => a > b ? a : b);

  const rangesToInvalidate: Array<{ start: string; end: string }> = [];

  const startD = new Date(minDate);
  const endD = new Date(maxDate);
  for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) {
    rangesToInvalidate.push({
      start: d.toISOString().split('T')[0],
      end: d.toISOString().split('T')[0]
    });
  }

  for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 7)) {
    const day = d.getDay();
    const weekStart = new Date(d);
    weekStart.setDate(d.getDate() - (day === 0 ? -6 : 1 - day));
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekStart.getDate() + 6);
    rangesToInvalidate.push({
      start: weekStart.toISOString().split('T')[0],
      end: weekEnd.toISOString().split('T')[0]
    });
  }

  for (let d = new Date(startD); d <= endD; d.setMonth(d.getMonth() + 1)) {
    const monthStart = new Date(d.getFullYear(), d.getMonth(), 1);
    const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    rangesToInvalidate.push({
      start: monthStart.toISOString().split('T')[0],
      end: monthEnd.toISOString().split('T')[0]
    });
  }

  aggregationCache.clear();
};

const buildWhereClause = (filter: FilterCondition): { clause: string; params: any[] } => {
  const conditions: string[] = [];
  const params: any[] = [];

  if (filter.categories && filter.categories.length > 0) {
    const placeholders = filter.categories.map(() => '?').join(',');
    conditions.push(`category IN (${placeholders})`);
    params.push(...filter.categories);
  }

  if (filter.arrivalBatches && filter.arrivalBatches.length > 0) {
    const placeholders = filter.arrivalBatches.map(() => '?').join(',');
    conditions.push(`arrival_batch IN (${placeholders})`);
    params.push(...filter.arrivalBatches);
  }

  if (filter.pickupCycles && filter.pickupCycles.length > 0) {
    const placeholders = filter.pickupCycles.map(() => '?').join(',');
    conditions.push(`pickup_cycle IN (${placeholders})`);
    params.push(...filter.pickupCycles);
  }

  if (filter.startDate) {
    conditions.push(`order_date >= ?`);
    params.push(filter.startDate);
  }

  if (filter.endDate) {
    conditions.push(`order_date <= ?`);
    params.push(filter.endDate);
  }

  if (filter.parentKey && filter.parentLevel) {
    if (filter.parentLevel === 'category') {
      conditions.push(`category = ?`);
      params.push(filter.parentKey);
    } else if (filter.parentLevel === 'arrivalBatch') {
      const [cat, batch] = filter.parentKey.split('||');
      if (cat) { conditions.push(`category = ?`); params.push(cat); }
      if (batch) { conditions.push(`arrival_batch = ?`); params.push(batch); }
    }
  }

  return {
    clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params
  };
};

export const getPeriodRange = (
  granularity: Granularity,
  anchor: Date = new Date()
): {
  current: { start: string; end: string; key: string; label: string };
  previous: { start: string; end: string; key: string; label: string };
  lastYear: { start: string; end: string; key: string; label: string };
} => {
  const fmt = (d: Date) => d.toISOString().split('T')[0];
  const addMonths = (d: Date, n: number): Date => {
    const r = new Date(d);
    const targetMonth = r.getMonth() + n;
    const year = r.getFullYear() + Math.floor(targetMonth / 12);
    const month = ((targetMonth % 12) + 12) % 12;
    const day = Math.min(r.getDate(), new Date(year, month + 1, 0).getDate());
    return new Date(year, month, day);
  };

  if (granularity === 'day') {
    const cur = new Date(anchor);
    cur.setHours(0, 0, 0, 0);
    const prev = new Date(cur); prev.setDate(cur.getDate() - 1);
    const ly = new Date(cur); ly.setFullYear(cur.getFullYear() - 1);

    return {
      current: { start: fmt(cur), end: fmt(cur), key: fmt(cur), label: fmt(cur) },
      previous: { start: fmt(prev), end: fmt(prev), key: fmt(prev), label: fmt(prev) },
      lastYear: { start: fmt(ly), end: fmt(ly), key: fmt(ly), label: fmt(ly) }
    };
  }

  if (granularity === 'week') {
    const cur = new Date(anchor);
    cur.setHours(0, 0, 0, 0);
    const day = cur.getDay();
    const mondayOffset = day === 0 ? -6 : 1 - day;
    const curStart = new Date(cur); curStart.setDate(cur.getDate() + mondayOffset);
    const curEnd = new Date(curStart); curEnd.setDate(curStart.getDate() + 6);
    const prevStart = new Date(curStart); prevStart.setDate(curStart.getDate() - 7);
    const prevEnd = new Date(prevStart); prevEnd.setDate(prevStart.getDate() + 6);
    const lyStart = new Date(curStart); lyStart.setFullYear(curStart.getFullYear() - 1);
    const lyDay = lyStart.getDay();
    const lyMondayOffset = lyDay === 0 ? -6 : 1 - lyDay;
    lyStart.setDate(lyStart.getDate() + lyMondayOffset);
    const lyEnd = new Date(lyStart); lyEnd.setDate(lyStart.getDate() + 6);

    return {
      current: { start: fmt(curStart), end: fmt(curEnd), key: fmt(curStart), label: `${fmt(curStart)}~${fmt(curEnd)}` },
      previous: { start: fmt(prevStart), end: fmt(prevEnd), key: fmt(prevStart), label: `${fmt(prevStart)}~${fmt(prevEnd)}` },
      lastYear: { start: fmt(lyStart), end: fmt(lyEnd), key: fmt(lyStart), label: `${fmt(lyStart)}~${fmt(lyEnd)}` }
    };
  }

  const cur = new Date(anchor);
  const curStart = new Date(cur.getFullYear(), cur.getMonth(), 1);
  const curEnd = new Date(cur.getFullYear(), cur.getMonth() + 1, 0);
  const prevStart = new Date(cur.getFullYear(), cur.getMonth() - 1, 1);
  const prevEnd = new Date(cur.getFullYear(), cur.getMonth(), 0);
  const lyStart = new Date(cur.getFullYear() - 1, cur.getMonth(), 1);
  const lyEnd = new Date(cur.getFullYear() - 1, cur.getMonth() + 1, 0);

  const monthLabel = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  return {
    current: { start: fmt(curStart), end: fmt(curEnd), key: monthLabel(curStart), label: monthLabel(curStart) },
    previous: { start: fmt(prevStart), end: fmt(prevEnd), key: monthLabel(prevStart), label: monthLabel(prevStart) },
    lastYear: { start: fmt(lyStart), end: fmt(lyEnd), key: monthLabel(lyStart), label: monthLabel(lyStart) }
  };
};

const aggregateByDimensions = (
  rows: any[],
  granularity: Granularity,
  periodKey: string,
  periodLabel: string
): PeriodAggregatedStats[] => {
  return rows.map(row => ({
    category: row.category,
    arrivalBatch: row.arrival_batch,
    pickupCycle: row.pickup_cycle,
    totalQuantity: roundTo(parseFloat(row.total_quantity), 2),
    totalRevenue: roundTo(parseFloat(row.total_revenue), 2),
    totalOverdueFee: roundTo(parseFloat(row.total_overdue_fee), 2),
    orderCount: parseInt(row.order_count),
    avgUnitPrice: roundTo(parseFloat(row.avg_unit_price), 2),
    statDate: row.stat_date || periodKey,
    periodKey,
    periodLabel,
    granularity
  }));
};

const executeAggregationSQL = (
  startDate: string,
  endDate: string,
  filter: FilterCondition
): any[] => {
  const baseFilter: FilterCondition = { ...filter, startDate, endDate };
  const { clause, params } = buildWhereClause(baseFilter);

  const stmt = db.prepare(`
    SELECT
      category,
      arrival_batch,
      pickup_cycle,
      SUM(quantity) as total_quantity,
      SUM(revenue) as total_revenue,
      SUM(overdue_fee) as total_overdue_fee,
      COUNT(DISTINCT order_id) as order_count,
      CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END as avg_unit_price,
      MAX(order_date) as stat_date
    FROM orders
    ${clause}
    GROUP BY category, arrival_batch, pickup_cycle
    ORDER BY total_revenue DESC
  `);

  return stmt.all(...params) as any[];
};

export const getMultiPeriodAggregation = async (
  granularity: Granularity,
  filter: FilterCondition = {},
  anchor?: Date
): Promise<MultiPeriodStats> => {
  const cacheKey = getCacheKey('multiperiod', { granularity, filter, anchor: anchor?.toISOString() });
  const cached = aggregationCache.get(cacheKey);
  if (cached) return cached;

  const ranges = getPeriodRange(granularity, anchor);

  const [curRows, prevRows, lyRows] = [
    executeAggregationSQL(ranges.current.start, ranges.current.end, filter),
    executeAggregationSQL(ranges.previous.start, ranges.previous.end, filter),
    executeAggregationSQL(ranges.lastYear.start, ranges.lastYear.end, filter)
  ];

  const result: MultiPeriodStats = {
    current: aggregateByDimensions(curRows, granularity, ranges.current.key, ranges.current.label),
    previous: aggregateByDimensions(prevRows, granularity, ranges.previous.key, ranges.previous.label),
    lastYear: aggregateByDimensions(lyRows, granularity, ranges.lastYear.key, ranges.lastYear.label),
    periodInfo: {
      granularity,
      currentRange: { start: ranges.current.start, end: ranges.current.end },
      previousRange: { start: ranges.previous.start, end: ranges.previous.end },
      lastYearRange: { start: ranges.lastYear.start, end: ranges.lastYear.end }
    }
  };

  aggregationCache.set(cacheKey, result);
  return result;
};

export const aggregateByThreeDimensions = async (
  filter: FilterCondition
): Promise<AggregatedStats[]> => {
  const cacheKey = getCacheKey('3dim', filter);
  const cached = aggregationCache.get(cacheKey);
  if (cached) return cached;

  const { clause, params } = buildWhereClause(filter);

  const stmt = db.prepare(`
    SELECT
      category,
      arrival_batch,
      pickup_cycle,
      SUM(quantity) as total_quantity,
      SUM(revenue) as total_revenue,
      SUM(overdue_fee) as total_overdue_fee,
      COUNT(DISTINCT order_id) as order_count,
      CASE WHEN SUM(quantity) > 0 THEN SUM(revenue) / SUM(quantity) ELSE 0 END as avg_unit_price,
      MAX(order_date) as stat_date
    FROM orders
    ${clause}
    GROUP BY category, arrival_batch, pickup_cycle
    ORDER BY total_revenue DESC
  `);

  const rows = stmt.all(...params) as any[];
  const result = rows.map(row => ({
    category: row.category,
    arrivalBatch: row.arrival_batch,
    pickupCycle: row.pickup_cycle,
    totalQuantity: roundTo(parseFloat(row.total_quantity), 2),
    totalRevenue: roundTo(parseFloat(row.total_revenue), 2),
    totalOverdueFee: roundTo(parseFloat(row.total_overdue_fee), 2),
    orderCount: parseInt(row.order_count),
    avgUnitPrice: roundTo(parseFloat(row.avg_unit_price), 2),
    statDate: row.stat_date
  }));

  aggregationCache.set(cacheKey, result);
  return result;
};

export const getDailyStats = async (
  filter: FilterCondition
): Promise<DailyStats[]> => {
  const cacheKey = getCacheKey('daily', filter);
  const cached = aggregationCache.get(cacheKey);
  if (cached) return cached;

  const { clause, params } = buildWhereClause(filter);

  const stmt = db.prepare(`
    SELECT
      category,
      arrival_batch,
      pickup_cycle,
      order_date as date,
      SUM(quantity) as quantity,
      SUM(revenue) as revenue,
      SUM(overdue_fee) as overdue_fee
    FROM orders
    ${clause}
    GROUP BY category, arrival_batch, pickup_cycle, order_date
    ORDER BY order_date ASC
  `);

  const rows = stmt.all(...params) as any[];
  const result = rows.map(row => ({
    category: row.category,
    arrivalBatch: row.arrival_batch,
    pickupCycle: row.pickup_cycle,
    date: row.date,
    quantity: roundTo(parseFloat(row.quantity), 2),
    revenue: roundTo(parseFloat(row.revenue), 2),
    overdueFee: roundTo(parseFloat(row.overdue_fee), 2)
  }));

  aggregationCache.set(cacheKey, result);
  return result;
};

export const getWeeklyStats = async (
  weekStart: string,
  filter: FilterCondition
): Promise<AggregatedStats[]> => {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const weekFilter: FilterCondition = {
    ...filter,
    startDate: weekStart,
    endDate: weekEnd.toISOString().split('T')[0]
  };

  return aggregateByThreeDimensions(weekFilter);
};

export const getDrillDownLevel = async (
  level: DrillDownLevel,
  granularity: Granularity,
  filter: FilterCondition = {},
  anchor?: Date
): Promise<{
  current: AggregatedStats[];
  previous: AggregatedStats[];
  lastYear: AggregatedStats[];
  ranges: ReturnType<typeof getPeriodRange>;
}> => {
  const multi = await getMultiPeriodAggregation(granularity, filter, anchor);

  const aggregateToLevel = (items: PeriodAggregatedStats[], targetLevel: DrillDownLevel): AggregatedStats[] => {
    const getKey = (s: PeriodAggregatedStats): string => {
      if (targetLevel === 'category') return s.category;
      if (targetLevel === 'arrivalBatch') return `${s.category}||${s.arrivalBatch}`;
      return `${s.category}||${s.arrivalBatch}||${s.pickupCycle}`;
    };

    const grouped = new Map<string, AggregatedStats>();
    for (const stat of items) {
      const key = getKey(stat);
      const existing = grouped.get(key);
      if (existing) {
        existing.totalQuantity = roundTo(existing.totalQuantity + stat.totalQuantity, 2);
        existing.totalRevenue = roundTo(existing.totalRevenue + stat.totalRevenue, 2);
        existing.totalOverdueFee = roundTo(existing.totalOverdueFee + stat.totalOverdueFee, 2);
        existing.orderCount += stat.orderCount;
        existing.avgUnitPrice = existing.totalQuantity > 0
          ? roundTo(existing.totalRevenue / existing.totalQuantity, 2)
          : 0;
      } else {
        grouped.set(key, {
          category: stat.category,
          arrivalBatch: stat.arrivalBatch,
          pickupCycle: stat.pickupCycle,
          totalQuantity: roundTo(stat.totalQuantity, 2),
          totalRevenue: roundTo(stat.totalRevenue, 2),
          totalOverdueFee: roundTo(stat.totalOverdueFee, 2),
          orderCount: stat.orderCount,
          avgUnitPrice: roundTo(stat.avgUnitPrice, 2),
          statDate: stat.statDate
        });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => b.totalRevenue - a.totalRevenue);
  };

  const ranges = getPeriodRange(granularity, anchor);

  return {
    current: aggregateToLevel(multi.current, level),
    previous: aggregateToLevel(multi.previous, level),
    lastYear: aggregateToLevel(multi.lastYear, level),
    ranges
  };
};

export const getDistinctValues = async (): Promise<{
  categories: string[];
  arrivalBatches: string[];
  pickupCycles: string[];
}> => {
  const cacheKey = 'distinct_values';
  const cached = dimensionsCache.get(cacheKey);
  if (cached) return cached;

  const catStmt = db.prepare('SELECT DISTINCT category FROM orders ORDER BY category');
  const batchStmt = db.prepare('SELECT DISTINCT arrival_batch FROM orders ORDER BY arrival_batch');
  const cycleStmt = db.prepare('SELECT DISTINCT pickup_cycle FROM orders ORDER BY pickup_cycle');

  const result = {
    categories: (catStmt.all() as any[]).map(r => r.category),
    arrivalBatches: (batchStmt.all() as any[]).map(r => r.arrival_batch),
    pickupCycles: (cycleStmt.all() as any[]).map(r => r.pickup_cycle)
  };

  dimensionsCache.set(cacheKey, result);
  return result;
};

export const verifyAggregation = async (
  filter: FilterCondition,
  manualQuantities: number[],
  manualUnitPrices: number[]
): Promise<{
  dbRevenue: number;
  manualRevenue: number;
  dbQuantity: number;
  manualQuantity: number;
  isMatch: boolean;
}> => {
  const stats = await aggregateByThreeDimensions(filter);
  const dbRevenue = stats.reduce((sum, s) => sum + s.totalRevenue, 0);
  const dbQuantity = stats.reduce((sum, s) => sum + s.totalQuantity, 0);

  const manualRevenue = manualQuantities.reduce((sum, qty, idx) => sum + qty * (manualUnitPrices[idx] || 0), 0);
  const manualQuantity = manualQuantities.reduce((sum, qty) => sum + qty, 0);

  return {
    dbRevenue,
    manualRevenue,
    dbQuantity,
    manualQuantity,
    isMatch: Math.abs(dbRevenue - manualRevenue) < 0.01 && Math.abs(dbQuantity - manualQuantity) < 0.01
  };
};

export const getDataCount = async (): Promise<{ orderCount: number; totalRevenue: number }> => {
  const row = db.prepare(`
    SELECT
      COUNT(DISTINCT order_id) as order_count,
      COALESCE(SUM(revenue), 0) as total_revenue
    FROM orders
  `).get() as any;
  return {
    orderCount: parseInt(row.order_count || '0'),
    totalRevenue: roundTo(parseFloat(row.total_revenue || '0'), 2)
  };
};
