import axios from 'axios';
import { OrderItem } from '../shared/types';
import dayjs from 'dayjs';

const CATEGORIES = ['叶菜类', '根茎类', '果实类', '肉类', '水产类', '禽蛋类'];
const BATCHES = ['2026-06-A', '2026-06-B', '2026-06-C', '2026-06-D'];
const CYCLES = ['次日达', '隔日达', '周配', '月配'];
const PRODUCTS: Record<string, { name: string; price: number }[]> = {
  '叶菜类': [
    { name: '菠菜', price: 6.5 },
    { name: '生菜', price: 5.8 },
    { name: '油麦菜', price: 7.2 },
    { name: '小白菜', price: 4.5 }
  ],
  '根茎类': [
    { name: '土豆', price: 3.2 },
    { name: '胡萝卜', price: 4.8 },
    { name: '白萝卜', price: 2.5 },
    { name: '红薯', price: 5.5 }
  ],
  '果实类': [
    { name: '番茄', price: 6.8 },
    { name: '黄瓜', price: 5.2 },
    { name: '茄子', price: 7.5 },
    { name: '青椒', price: 8.0 }
  ],
  '肉类': [
    { name: '猪肉', price: 28.0 },
    { name: '牛肉', price: 68.0 },
    { name: '羊肉', price: 58.0 },
    { name: '鸡肉', price: 18.0 }
  ],
  '水产类': [
    { name: '草鱼', price: 15.0 },
    { name: '鲫鱼', price: 18.0 },
    { name: '虾', price: 45.0 },
    { name: '蟹', price: 88.0 }
  ],
  '禽蛋类': [
    { name: '鸡蛋', price: 12.0 },
    { name: '鸭蛋', price: 15.0 },
    { name: '鹌鹑蛋', price: 22.0 },
    { name: '皮蛋', price: 18.0 }
  ]
};

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFloat(min: number, max: number): number {
  return Math.round((Math.random() * (max - min) + min) * 100) / 100;
}

function generateOrder(date: string, orderNum: number, createWarning: boolean = false): OrderItem {
  const category = CATEGORIES[randomInt(0, CATEGORIES.length - 1)];
  const productList = PRODUCTS[category];
  const product = productList[randomInt(0, productList.length - 1)];
  const batch = BATCHES[randomInt(0, BATCHES.length - 1)];
  const cycle = CYCLES[randomInt(0, CYCLES.length - 1)];

  let quantity: number;
  if (createWarning && category === '叶菜类') {
    quantity = randomFloat(2, 5);
  } else {
    quantity = randomFloat(5, 50);
  }

  const priceFluctuation = randomFloat(0.85, 1.15);
  const unitPrice = Math.round(product.price * priceFluctuation * 100) / 100;
  const revenue = Math.round(quantity * unitPrice * 100) / 100;

  let overdueFee = 0;
  if (Math.random() < 0.15) {
    overdueFee = Math.round(revenue * randomFloat(0.05, 0.15) * 100) / 100;
  }

  if (createWarning && category === '水产类') {
    overdueFee = Math.round(revenue * randomFloat(1.5, 3) * 100) / 100;
  }

  return {
    orderId: `ORD-${date.replace(/-/g, '')}-${String(orderNum).padStart(4, '0')}`,
    orderDate: date,
    productId: `${category.substring(0, 2)}-${product.name.substring(0, 2)}`.toUpperCase(),
    productName: product.name,
    category,
    arrivalBatch: batch,
    pickupCycle: cycle,
    quantity,
    unitPrice,
    revenue,
    overdueFee,
    actualPickupDate: Math.random() < 0.9 ? date : undefined
  };
}

function generateWarningDeclineData(baseDate: string): OrderItem[] {
  const orders: OrderItem[] = [];
  let orderNum = 1;

  for (let i = 2; i >= 0; i--) {
    const date = dayjs(baseDate).subtract(i, 'day').format('YYYY-MM-DD');
    const dailyOrderCount = randomInt(8, 15);

    for (let j = 0; j < dailyOrderCount; j++) {
      const order = generateOrder(date, orderNum++, true);
      if (order.category === '叶菜类') {
        const declineFactor = 1 - (2 - i) * 0.25;
        order.quantity = Math.round(order.quantity * declineFactor * 100) / 100;
        order.revenue = Math.round(order.quantity * order.unitPrice * 100) / 100;
      }
      orders.push(order);
    }
  }

  return orders;
}

function generateOverdueSpikeData(baseDate: string): OrderItem[] {
  const orders: OrderItem[] = [];
  let orderNum = 100;

  for (let i = 7; i >= 0; i--) {
    const date = dayjs(baseDate).subtract(i, 'day').format('YYYY-MM-DD');
    const dailyOrderCount = randomInt(10, 20);

    for (let j = 0; j < dailyOrderCount; j++) {
      const order = generateOrder(date, orderNum++, i === 0);
      orders.push(order);
    }
  }

  return orders;
}

async function generateSampleData() {
  console.log('开始生成示例数据...');

  const today = dayjs('2026-06-21');
  const allOrders: OrderItem[] = [];
  let orderNum = 1;

  for (let dayOffset = 13; dayOffset >= 0; dayOffset--) {
    const date = today.subtract(dayOffset, 'day').format('YYYY-MM-DD');
    const dailyOrderCount = randomInt(30, 60);

    console.log(`生成 ${date} 的 ${dailyOrderCount} 条订单...`);

    for (let i = 0; i < dailyOrderCount; i++) {
      allOrders.push(generateOrder(date, orderNum++));
    }
  }

  const declineOrders = generateWarningDeclineData(today.format('YYYY-MM-DD'));
  allOrders.push(...declineOrders);
  console.log(`生成 ${declineOrders.length} 条销量连续下滑预警数据...`);

  const spikeOrders = generateOverdueSpikeData(today.format('YYYY-MM-DD'));
  allOrders.push(...spikeOrders);
  console.log(`生成 ${spikeOrders.length} 条逾期费飙升预警数据...`);

  console.log(`共生成 ${allOrders.length} 条订单数据，开始上传...`);

  try {
    const response = await axios.post('http://localhost:8876/api/orders/batch', allOrders);
    console.log('上传成功:', response.data);
  } catch (error) {
    console.error('上传失败:', (error as Error).message);
    console.log('请确保8876服务已启动，或手动插入数据');
    console.log('JSON数据预览（前3条）:');
    console.log(JSON.stringify(allOrders.slice(0, 3), null, 2));
  }

  console.log('示例数据生成完成！');
}

generateSampleData();
