import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import routes from './routes';
import { initDatabase } from './db';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 8876;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use('/api', routes);

app.get('/', (req, res) => {
  res.json({
    service: '生鲜订单聚合统计计算服务',
    port: PORT,
    description: '按商品品类、到货批次、取货周期三层维度汇总销量、营收；支持日/周/月多粒度切换，返回环比+同比；缓存LRU+写时失效',
    endpoints: {
      health: 'GET /api/health',
      cacheStats: 'GET /api/cache/stats',
      cacheClear: 'POST /api/cache/clear',
      dataCount: 'GET /api/datacount',
      insertOrder: 'POST /api/orders',
      batchInsert: 'POST /api/orders/batch',
      aggregate: 'POST /api/aggregate',
      periodRange: 'GET /api/period/range?granularity=day|week|month',
      multiperiod: 'POST /api/multiperiod (granularity, filter, anchor) - 同接口返回本期/上期/去年同期三组',
      drilldown: 'POST /api/drilldown (level, granularity, filter) - 按层级聚合',
      dailyStats: 'POST /api/daily',
      weeklyStats: 'POST /api/weekly/:weekStart',
      dimensions: 'GET /api/dimensions',
      verify: 'POST /api/verify'
    }
  });
});

const startServer = async () => {
  try {
    await initDatabase();
    app.listen(PORT, () => {
      console.log(`[8876] 订单聚合统计服务已启动，监听端口 ${PORT}`);
      console.log(`[8876] 服务地址: http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('[8876] 启动失败:', error);
    process.exit(1);
  }
};

startServer();
