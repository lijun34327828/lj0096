# 生鲜经营数据面板系统

## 系统架构

```
┌─────────────────┐     ┌─────────────────┐
│  3874 数据面板   │────▶│  8876 聚合计算   │
│  (前后端一体)    │     │  (纯计算服务)    │
└─────────────────┘     └─────────────────┘
          │                        │
          └──────────┬─────────────┘
                     ▼
              ┌─────────────┐
              │  PostgreSQL │
              └─────────────┘
```

### 服务端口
- **8876** - 生鲜订单聚合统计计算服务
- **3874** - 轻量化数据面板服务（前端+后端）
- **5432** - PostgreSQL 数据库

## 核心功能

### 1. 三层维度统计
- 商品品类
- 到货批次
- 取货周期

### 2. 环比计算
- 本周相对上周增减幅度
- 公式: `((本期 - 上期) / |上期|) × 100%`

### 3. 异常预警
- **连续三日销量下滑预警**
  - 黄色预警: 累计下滑 ≥ 20%
  - 红色预警: 累计下滑 ≥ 35%

- **逾期扣费异常飙升预警**
  - 黄色预警: 相对近7日均值增幅 ≥ 200%
  - 红色预警: 相对近7日均值增幅 ≥ 300%

### 4. 自定义筛选
- 多维度组合筛选
- 日期范围筛选
- 实时刷新

### 5. 数据核对
- 固定计算公式公开
- 支持手工录入订单明细核对

## 快速开始

### 方式一：使用 Docker Compose

```bash
# 启动所有服务
docker-compose up -d

# 生成示例数据
cd scripts && npm install && npm run generate-data
```

### 方式二：本地启动

```bash
# 1. 启动数据库
docker-compose up -d postgres

# 2. 启动8876服务
cd service-8876
npm install
npm run dev

# 3. 启动3874后端
cd ../dashboard-3874/backend
npm install
npm run dev

# 4. 启动3874前端
cd ../frontend
npm install
npm start

# 5. 生成示例数据（新开终端）
cd ../../scripts
npm install
npm run generate-data
```

### 方式三：Windows 一键启动

双击运行 `start-all.bat`

## API 接口

### 8876 聚合服务

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |
| POST | `/api/orders` | 插入单条订单 |
| POST | `/api/orders/batch` | 批量插入订单 |
| POST | `/api/aggregate` | 三层维度聚合统计 |
| POST | `/api/daily` | 日维度统计 |
| POST | `/api/weekly/:weekStart` | 周维度统计 |
| GET | `/api/dimensions` | 获取维度枚举值 |
| POST | `/api/verify` | 数据核对 |

### 3874 面板服务

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/health` | 健康检查 |
| GET | `/api/formulas` | 获取计算公式 |
| GET | `/api/dimensions` | 获取维度枚举值 |
| POST | `/api/dashboard` | 获取面板全量数据 |
| POST | `/api/mom/revenue` | 营收环比计算 |
| POST | `/api/mom/quantity` | 销量环比计算 |
| POST | `/api/warnings` | 获取预警信息 |
| POST | `/api/verify` | 手工核对 |

## 目录结构

```
lj0096/
├── shared/                    # 共享类型和工具
│   ├── types.ts              # 类型定义
│   └── formulas.ts           # 固定计算公式
├── service-8876/              # 8876 订单聚合服务
│   ├── src/
│   │   ├── index.ts          # 服务入口
│   │   ├── routes.ts         # 路由定义
│   │   └── db.ts             # 数据库操作
│   ├── package.json
│   └── tsconfig.json
├── dashboard-3874/            # 3874 数据面板
│   ├── backend/              # 后端服务
│   │   └── src/
│   │       ├── index.ts      # 服务入口
│   │       ├── routes.ts     # 路由定义
│   │       └── services.ts   # 业务逻辑（环比、预警）
│   └── frontend/             # React 前端
│       └── src/
│           ├── App.tsx       # 主应用
│           ├── api.ts        # API 封装
│           ├── types.ts      # 前端类型
│           └── components/   # UI组件
│               ├── SummaryCards.tsx
│               ├── WarningPanel.tsx
│               ├── StatsTable.tsx
│               ├── FilterPanel.tsx
│               └── TrendChart.tsx
├── scripts/                   # 辅助脚本
│   └── generate-sample-data.ts
├── docker-compose.yml
└── start-all.bat
```

## 固定计算公式

| 指标 | 公式 |
|------|------|
| 营收 | `Σ(商品数量 × 单价)` |
| 销量 | `Σ(商品数量)` |
| 环比增长率 | `((本期 - 上期) / \|上期\|) × 100%` |
| 平均单价 | `营收 / 销量` |
| 连续三日下滑 | `Day2 < Day1 且 Day3 < Day2，下滑率 = ((Day1-Day3)/Day1) × 100%` |
| 逾期费飙升 | `(当日 - 近7日均值) / 近7日均值 × 100% > 阈值` |

## 访问地址

- 数据面板: http://localhost:3000
- 8876服务: http://localhost:8876
- 3874后端API: http://localhost:3874/api
