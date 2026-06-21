import { Router, Request, Response } from 'express';
import {
  aggregateByThreeDimensions,
  getDailyStats,
  getWeeklyStats,
  getDistinctValues,
  insertOrder,
  batchInsertOrders,
  verifyAggregation,
} from './db';
import { OrderItem, FilterCondition } from '../../shared/types';
import { roundTo } from '../../shared/formulas';

const router = Router();

router.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'order-aggregation-8876', timestamp: new Date().toISOString() });
});

router.post('/orders', async (req: Request, res: Response) => {
  try {
    const order: OrderItem = req.body;
    await insertOrder(order);
    res.json({ success: true, message: 'Order inserted', orderId: order.orderId });
  } catch (error) {
    console.error('[8876] Error inserting order:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/orders/batch', async (req: Request, res: Response) => {
  try {
    const orders: OrderItem[] = req.body;
    const count = await batchInsertOrders(orders);
    res.json({ success: true, message: `${count} orders inserted`, count });
  } catch (error) {
    console.error('[8876] Error batch inserting orders:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/aggregate', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const stats = await aggregateByThreeDimensions(filter);
    res.json({
      success: true,
      data: stats,
      summary: {
        totalRevenue: roundTo(stats.reduce((sum, s) => sum + s.totalRevenue, 0), 2),
        totalQuantity: roundTo(stats.reduce((sum, s) => sum + s.totalQuantity, 0), 2),
        totalOverdueFee: roundTo(stats.reduce((sum, s) => sum + s.totalOverdueFee, 0), 2),
        groupCount: stats.length
      }
    });
  } catch (error) {
    console.error('[8876] Error aggregating:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/daily', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const stats = await getDailyStats(filter);
    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('[8876] Error getting daily stats:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/weekly/:weekStart', async (req: Request, res: Response) => {
  try {
    const { weekStart } = req.params;
    const filter: FilterCondition = req.body || {};
    const stats = await getWeeklyStats(weekStart, filter);
    res.json({ success: true, data: stats });
  } catch (error) {
    console.error('[8876] Error getting weekly stats:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/dimensions', async (req: Request, res: Response) => {
  try {
    const values = await getDistinctValues();
    res.json({ success: true, data: values });
  } catch (error) {
    console.error('[8876] Error getting dimensions:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/verify', async (req: Request, res: Response) => {
  try {
    const { filter, manualQuantities, manualUnitPrices } = req.body;
    const result = await verifyAggregation(filter, manualQuantities, manualUnitPrices);
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('[8876] Error verifying:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;
