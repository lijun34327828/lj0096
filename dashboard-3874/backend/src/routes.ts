import { Router, Request, Response } from 'express';
import {
  getDashboardData,
  fetchDimensions,
  verifyManualCalculation,
  getFormulas,
  fetchAggregatedStats,
  calculateMomForGroup,
  getAllWarnings,
  fetchDailyStats,
  getWeekRange,
  fetchWeeklyStats
} from './services';
import { FilterCondition, OrderItem } from '../../../shared/types';

const router = Router();

router.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'dashboard-3874', timestamp: new Date().toISOString() });
});

router.get('/formulas', (req: Request, res: Response) => {
  try {
    const data = getFormulas();
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error getting formulas:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/dimensions', async (req: Request, res: Response) => {
  try {
    const data = await fetchDimensions();
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error getting dimensions:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/dashboard', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const data = await getDashboardData(filter);
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error getting dashboard data:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/mom/revenue', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const { currentWeekStart, previousWeekStart } = getWeekRange();

    const [currentWeek, previousWeek] = await Promise.all([
      fetchWeeklyStats(currentWeekStart, filter),
      fetchWeeklyStats(previousWeekStart, filter)
    ]);

    const momResults = calculateMomForGroup(currentWeek, previousWeek, 'revenue');
    res.json({ success: true, data: momResults });
  } catch (error) {
    console.error('[3874] Error calculating revenue MOM:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/mom/quantity', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const { currentWeekStart, previousWeekStart } = getWeekRange();

    const [currentWeek, previousWeek] = await Promise.all([
      fetchWeeklyStats(currentWeekStart, filter),
      fetchWeeklyStats(previousWeekStart, filter)
    ]);

    const momResults = calculateMomForGroup(currentWeek, previousWeek, 'quantity');
    res.json({ success: true, data: momResults });
  } catch (error) {
    console.error('[3874] Error calculating quantity MOM:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/warnings', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const dailyStats = await fetchDailyStats(filter);
    const warnings = getAllWarnings(dailyStats);
    res.json({ success: true, data: warnings });
  } catch (error) {
    console.error('[3874] Error getting warnings:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/verify', async (req: Request, res: Response) => {
  try {
    const { filter, manualOrders } = req.body;
    const result = await verifyManualCalculation(filter, manualOrders as OrderItem[]);
    res.json({ success: true, data: result });
  } catch (error) {
    console.error('[3874] Error verifying:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/aggregate', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const data = await fetchAggregatedStats(filter);
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error aggregating:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;
