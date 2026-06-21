import { Pool } from 'pg';
import dotenv from 'dotenv';
import { OrderItem, AggregatedStats, DailyStats, FilterCondition } from '../../shared/types';
import { calculateRevenue, calculateQuantity, calculateAvgUnitPrice, roundTo } from '../../shared/formulas';

dotenv.config();

export const pool = new Pool({
  host: process.env.DB_HOST,
  port: parseInt(process.env.DB_PORT || '5432'),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
});

export const initDatabase = async () => {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id SERIAL PRIMARY KEY,
      order_id VARCHAR(50) UNIQUE NOT NULL,
      order_date DATE NOT NULL,
      product_id VARCHAR(50) NOT NULL,
      product_name VARCHAR(200) NOT NULL,
      category VARCHAR(100) NOT NULL,
      arrival_batch VARCHAR(100) NOT NULL,
      pickup_cycle VARCHAR(50) NOT NULL,
      quantity DECIMAL(10,2) NOT NULL,
      unit_price DECIMAL(10,2) NOT NULL,
      revenue DECIMAL(12,2) NOT NULL,
      overdue_fee DECIMAL(10,2) DEFAULT 0,
      actual_pickup_date DATE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_orders_date ON orders(order_date);
    CREATE INDEX IF NOT EXISTS idx_orders_category ON orders(category);
    CREATE INDEX IF NOT EXISTS idx_orders_batch ON orders(arrival_batch);
    CREATE INDEX IF NOT EXISTS idx_orders_cycle ON orders(pickup_cycle);
  `);
  console.log('[8876] Database initialized');
};

export const insertOrder = async (order: OrderItem): Promise<void> => {
  await pool.query(`
    INSERT INTO orders (
      order_id, order_date, product_id, product_name, category,
      arrival_batch, pickup_cycle, quantity, unit_price, revenue,
      overdue_fee, actual_pickup_date
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    ON CONFLICT (order_id) DO UPDATE SET
      quantity = EXCLUDED.quantity,
      revenue = EXCLUDED.revenue,
      overdue_fee = EXCLUDED.overdue_fee,
      actual_pickup_date = EXCLUDED.actual_pickup_date
  `, [
    order.orderId, order.orderDate, order.productId, order.productName,
    order.category, order.arrivalBatch, order.pickupCycle,
    order.quantity, order.unitPrice, order.revenue,
    order.overdueFee, order.actualPickupDate || null
  ]);
};

export const batchInsertOrders = async (orders: OrderItem[]): Promise<number> => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const order of orders) {
      await insertOrder(order);
    }
    await client.query('COMMIT');
    return orders.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const buildWhereClause = (filter: FilterCondition): { clause: string; params: any[] } => {
  const conditions: string[] = [];
  const params: any[] = [];
  let paramIndex = 1;

  if (filter.categories && filter.categories.length > 0) {
    conditions.push(`category = ANY($${paramIndex})`);
    params.push(filter.categories);
    paramIndex++;
  }

  if (filter.arrivalBatches && filter.arrivalBatches.length > 0) {
    conditions.push(`arrival_batch = ANY($${paramIndex})`);
    params.push(filter.arrivalBatches);
    paramIndex++;
  }

  if (filter.pickupCycles && filter.pickupCycles.length > 0) {
    conditions.push(`pickup_cycle = ANY($${paramIndex})`);
    params.push(filter.pickupCycles);
    paramIndex++;
  }

  if (filter.startDate) {
    conditions.push(`order_date >= $${paramIndex}`);
    params.push(filter.startDate);
    paramIndex++;
  }

  if (filter.endDate) {
    conditions.push(`order_date <= $${paramIndex}`);
    params.push(filter.endDate);
    paramIndex++;
  }

  return {
    clause: conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '',
    params
  };
};

export const aggregateByThreeDimensions = async (
  filter: FilterCondition
): Promise<AggregatedStats[]> => {
  const { clause, params } = buildWhereClause(filter);

  const result = await pool.query(`
    SELECT
      category,
      arrival_batch,
      pickup_cycle,
      SUM(quantity) as total_quantity,
      SUM(revenue) as total_revenue,
      SUM(overdue_fee) as total_overdue_fee,
      COUNT(DISTINCT order_id) as order_count,
      AVG(unit_price) as avg_unit_price,
      MAX(order_date) as stat_date
    FROM orders
    ${clause}
    GROUP BY category, arrival_batch, pickup_cycle
    ORDER BY total_revenue DESC
  `, params);

  return result.rows.map(row => ({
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
};

export const getDailyStats = async (
  filter: FilterCondition
): Promise<DailyStats[]> => {
  const { clause, params } = buildWhereClause(filter);

  const result = await pool.query(`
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
  `, params);

  return result.rows.map(row => ({
    category: row.category,
    arrivalBatch: row.arrival_batch,
    pickupCycle: row.pickup_cycle,
    date: row.date,
    quantity: roundTo(parseFloat(row.quantity), 2),
    revenue: roundTo(parseFloat(row.revenue), 2),
    overdueFee: roundTo(parseFloat(row.overdue_fee), 2)
  }));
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

export const getDistinctValues = async (): Promise<{
  categories: string[];
  arrivalBatches: string[];
  pickupCycles: string[];
}> => {
  const [catResult, batchResult, cycleResult] = await Promise.all([
    pool.query('SELECT DISTINCT category FROM orders ORDER BY category'),
    pool.query('SELECT DISTINCT arrival_batch FROM orders ORDER BY arrival_batch'),
    pool.query('SELECT DISTINCT pickup_cycle FROM orders ORDER BY pickup_cycle')
  ]);

  return {
    categories: catResult.rows.map(r => r.category),
    arrivalBatches: batchResult.rows.map(r => r.arrival_batch),
    pickupCycles: cycleResult.rows.map(r => r.pickup_cycle)
  };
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

  const manualRevenue = calculateRevenue(manualQuantities, manualUnitPrices);
  const manualQuantity = calculateQuantity(manualQuantities);

  return {
    dbRevenue,
    manualRevenue,
    dbQuantity,
    manualQuantity,
    isMatch: Math.abs(dbRevenue - manualRevenue) < 0.01 && Math.abs(dbQuantity - manualQuantity) < 0.01
  };
};
