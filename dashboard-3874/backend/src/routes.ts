import { Router, Request, Response } from 'express';
import {
  getDashboardData,
  fetchDimensions,
  verifyManualCalculation,
  getFormulas,
  fetchAggregatedStats,
  calculateMomForDimension,
  getAllWarnings,
  fetchDailyStats,
  buildDrillDownTree,
  computeAttribution,
  computeHealthScore,
  listWorkOrders,
  updateWorkOrderStatus,
  getWorkOrderStats,
  createWorkOrders,
  aggregationClient
} from './services';
import {
  FilterCondition, OrderItem, Granularity, DrillDownLevel,
  WorkOrderStatus, WarningType, HealthScoreConfig
} from '../../../shared/types';
import { DEFAULT_HEALTH_SCORE_CONFIG } from '../../../shared/formulas';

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

router.post('/drilldown/tree', async (req: Request, res: Response) => {
  try {
    const { granularity = 'week', filter = {}, anchor } = req.body || {};
    const anchorDate = anchor ? new Date(anchor) : undefined;
    const data = await buildDrillDownTree(
      granularity as Granularity,
      filter as FilterCondition,
      anchorDate
    );
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error building drilldown tree:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/attribution', async (req: Request, res: Response) => {
  try {
    const {
      parentLevel = 'category',
      parentKey,
      granularity = 'week',
      indicator = 'revenue',
      filter = {},
      anchor
    } = req.body || {};
    const anchorDate = anchor ? new Date(anchor) : undefined;
    const data = await computeAttribution(
      parentLevel as DrillDownLevel,
      parentKey as string,
      granularity as Granularity,
      indicator as 'revenue' | 'quantity',
      filter as FilterCondition,
      anchorDate
    );
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error computing attribution:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/healthscore', async (req: Request, res: Response) => {
  try {
    const { filter = {}, config } = req.body || {};
    const granularity: Granularity = (filter as FilterCondition).granularity || 'week';
    const [tree, dailyStats] = await Promise.all([
      buildDrillDownTree(granularity, filter as FilterCondition),
      fetchDailyStats({
        ...(filter as FilterCondition),
        startDate: (() => {
          const d = new Date();
          d.setDate(d.getDate() - 30);
          return d.toISOString().split('T')[0];
        })()
      })
    ]);

    const periodInfoResult = await aggregationClient.get(`/period/range?granularity=${granularity}`);
    const ranges = periodInfoResult.data.data;
    const warnings = getAllWarnings(dailyStats, tree, granularity, ranges.current.key);

    const healthConfig: HealthScoreConfig = {
      ...DEFAULT_HEALTH_SCORE_CONFIG,
      ...(config || {})
    };
    const data = computeHealthScore(tree, warnings, healthConfig);
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error computing health score:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/mom/revenue', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const granularity: Granularity = filter.granularity || 'week';

    const aggResult = await aggregationClient.post('/multiperiod', { granularity, filter });
    const { current, previous } = aggResult.data.data;

    const dimensions: ('category' | 'arrivalBatch' | 'pickupCycle')[] = ['category', 'arrivalBatch', 'pickupCycle'];
    const momResults: any[] = [];
    for (const dim of dimensions) {
      const momMap = calculateMomForDimension(current, previous, dim, 'revenue');
      momResults.push(...Array.from(momMap.values()));
    }
    res.json({ success: true, data: momResults });
  } catch (error) {
    console.error('[3874] Error calculating revenue MOM:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/mom/quantity', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const granularity: Granularity = filter.granularity || 'week';

    const aggResult = await aggregationClient.post('/multiperiod', { granularity, filter });
    const { current, previous } = aggResult.data.data;

    const dimensions: ('category' | 'arrivalBatch' | 'pickupCycle')[] = ['category', 'arrivalBatch', 'pickupCycle'];
    const momResults: any[] = [];
    for (const dim of dimensions) {
      const momMap = calculateMomForDimension(current, previous, dim, 'quantity');
      momResults.push(...Array.from(momMap.values()));
    }
    res.json({ success: true, data: momResults });
  } catch (error) {
    console.error('[3874] Error calculating quantity MOM:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.post('/warnings', async (req: Request, res: Response) => {
  try {
    const filter: FilterCondition = req.body || {};
    const granularity: Granularity = filter.granularity || 'week';

    const [dailyStats, tree, periodRes] = await Promise.all([
      fetchDailyStats({
        ...filter,
        startDate: (() => {
          const d = new Date();
          d.setDate(d.getDate() - 30);
          return d.toISOString().split('T')[0];
        })()
      }),
      buildDrillDownTree(granularity, filter),
      aggregationClient.get(`/period/range?granularity=${granularity}`)
    ]);

    const periodKey = periodRes.data.data.current.key;
    const warnings = getAllWarnings(dailyStats, tree, granularity, periodKey);

    if (req.query.autoCreateWO !== 'false') {
      await createWorkOrders(warnings);
    }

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

router.get('/workorders', async (req: Request, res: Response) => {
  try {
    const statusParam = req.query.status as string;
    const warningTypeParam = req.query.warningType as string;
    const warningLevelParam = req.query.warningLevel as string;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    const filter: Parameters<typeof listWorkOrders>[0] = {};
    if (statusParam) filter.status = statusParam.split(',') as WorkOrderStatus[];
    if (warningTypeParam) filter.warningType = warningTypeParam.split(',') as WarningType[];
    if (warningLevelParam) filter.warningLevel = warningLevelParam.split(',') as ('yellow' | 'red')[];
    if (startDate) filter.startDate = startDate;
    if (endDate) filter.endDate = endDate;

    const data = await listWorkOrders(filter);
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error listing workorders:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.get('/workorders/stats', async (req: Request, res: Response) => {
  try {
    const data = await getWorkOrderStats();
    res.json({ success: true, data });
  } catch (error) {
    console.error('[3874] Error getting workorder stats:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

router.patch('/workorders/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, remark, assignedTo } = req.body;
    const data = await updateWorkOrderStatus(
      id,
      status as WorkOrderStatus,
      { remark, assignedTo }
    );
    if (!data) {
      res.status(404).json({ success: false, error: 'Work order not found' });
    } else {
      res.json({ success: true, data });
    }
  } catch (error) {
    console.error('[3874] Error updating workorder status:', error);
    res.status(500).json({ success: false, error: (error as Error).message });
  }
});

export default router;
