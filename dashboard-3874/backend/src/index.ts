import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import routes from './routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3875;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use(express.static(path.join(__dirname, '../../frontend/build')));

app.use('/api', routes);

app.get('/api', (req, res) => {
  res.json({
    service: '轻量化数据面板服务',
    port: PORT,
    description: '多周期对比+贡献度归因+健康度+工单闭环；3874=编排层，8876=聚合计算层',
    features: [
      '日/周/月多粒度任意切换，环比+同比同时返回',
      '品类→到货批次→取货周期逐层下钻，每层带环比+同比',
      '异常贡献度可加性归因，∑子贡献=父变动，误差≤0.01元',
      '经营健康度评分（营收环比+销量环比+逾期占比+预警条数，权重可配）',
      '预警工单闭环：待处理/处理中/已解决/误报，幂等开单+准确率+平均处理时长',
      '8876缓存LRU+写时失效，批量导入事务保障',
      '固定计算公式可核对（含新增贡献度、同比、健康度）'
    ],
    endpoints: {
      health: 'GET /api/health',
      formulas: 'GET /api/formulas',
      dimensions: 'GET /api/dimensions',
      dashboard: 'POST /api/dashboard  (filter.granularity=day|week|month)',
      drilldownTree: 'POST /api/drilldown/tree  (三层维度树+环比+同比)',
      attribution: 'POST /api/attribution  (可加性归因：∑子项=父项Δ)',
      healthscore: 'POST /api/healthscore  (含自定义权重config)',
      momRevenue: 'POST /api/mom/revenue',
      momQuantity: 'POST /api/mom/quantity',
      warnings: 'POST /api/warnings',
      workorderList: 'GET /api/workorders?status=pending,processing',
      workorderStats: 'GET /api/workorders/stats (准确率+平均处理时长)',
      workorderUpdate: 'PATCH /api/workorders/:id/status (status+remark+assignedTo)',
      verify: 'POST /api/verify',
      aggregate: 'POST /api/aggregate'
    }
  });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../../frontend/build/index.html'));
});

app.listen(PORT, () => {
  console.log(`[3874] 数据面板服务已启动，监听端口 ${PORT}`);
  console.log(`[3874] 面板地址: http://localhost:${PORT}`);
});
