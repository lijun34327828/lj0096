import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import routes from './routes';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3874;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

app.use(express.static(path.join(__dirname, '../../frontend/build')));

app.use('/api', routes);

app.get('/api', (req, res) => {
  res.json({
    service: '轻量化数据面板服务',
    port: PORT,
    description: '全维度经营指标展示，支持分组环比、异常预警、自定义筛选',
    features: [
      '三层维度统计（商品品类、到货批次、取货周期）',
      '本周环比上周增减幅度自动计算',
      '连续三日销量下滑预警',
      '逾期扣费异常飙升预警',
      '自定义筛选维度组合',
      '固定计算公式可核对'
    ],
    endpoints: {
      health: 'GET /api/health',
      formulas: 'GET /api/formulas',
      dimensions: 'GET /api/dimensions',
      dashboard: 'POST /api/dashboard',
      momRevenue: 'POST /api/mom/revenue',
      momQuantity: 'POST /api/mom/quantity',
      warnings: 'POST /api/warnings',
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
