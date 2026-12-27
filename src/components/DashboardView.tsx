import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  BookOpen,
  Boxes,
  PackagePlus,
  PieChart,
  Receipt,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {BakeryData, ProductCategory} from '../types/bakery.ts';
import {
  EXPENSE_CATEGORIES,
  PAYMENT_CHANNELS,
  PRODUCT_CATEGORIES,
} from '../types/bakery.ts';
import {
  computeAccountingSummary,
  isInventoryPurchaseCategory,
  round2,
} from '../utils/accounting.ts';
import {
  BANGKOK_TIMEZONE,
  addDaysBangkokISO,
  formatNumber,
  formatTHB,
  formatThaiDate,
  getMonthStartISO,
  getTodayISO,
} from '../utils/format.ts';
import {ProductThumbnail} from './ProductThumbnail.tsx';

export type NavTab =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'recipes'
  | 'production'
  | 'inventory'
  | 'ledger'
  | 'reports'
  | 'closing'
  | 'settings'
  | 'manual';

interface DashboardViewProps {
  data: BakeryData;
  onNavigate: (tab: NavTab) => void;
  onSeedStarter: () => Promise<void>;
}

type ChartGranularity = 'daily' | 'weekly' | 'monthly';

interface ChartBucket {
  label: string;
  fullLabel: string;
  sales: number;
  grossProfit: number;
  income: number;
  expenses: number;
  orders: number;
}

function formatCompactTHB(val: number): string {
  const rounded = Math.round(val);
  if (Math.abs(rounded) >= 1_000_000) return `${Math.round(rounded / 1_000_000)}M`;
  if (Math.abs(rounded) >= 10_000) return `${Math.round(rounded / 1_000)}k`;
  return formatNumber(rounded);
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  data,
  onNavigate,
  onSeedStarter,
}) => {
  const [granularity, setGranularity] = useState<ChartGranularity>('daily');
  const [opsPeriod, setOpsPeriod] = useState<'today' | 'week' | 'month'>('today');
  const [hoveredSalesIdx, setHoveredSalesIdx] = useState<number | null>(null);
  const [hoveredCompIdx, setHoveredCompIdx] = useState<number | null>(null);
  const [seeding, setSeeding] = useState(false);

  const today = getTodayISO();
  const weekStart = addDaysBangkokISO(today, -6);
  const monthStart = getMonthStartISO();

  const todaySummary = useMemo(
    () => computeAccountingSummary(data, today, today),
    [data, today]
  );

  const monthSummary = useMemo(
    () => computeAccountingSummary(data, monthStart, today),
    [data, monthStart, today]
  );

  const opsStartDate =
    opsPeriod === 'today' ? today : opsPeriod === 'week' ? weekStart : monthStart;

  const opsSummary = useMemo(
    () => computeAccountingSummary(data, opsStartDate, today),
    [data, opsStartDate, today]
  );

  const opsSpoiledUnits = useMemo(() => {
    const batchDamaged = data.productions
      .filter((b) => b.date >= opsStartDate && b.date <= today)
      .reduce((s, b) => s + b.damagedQty, 0);
    const movSpoiled = data.stockMovements
      .filter(
        (m) =>
          m.targetType === 'product' &&
          m.movementType === 'หมดอายุ/เสีย' &&
          m.date >= opsStartDate &&
          m.date <= today
      )
      .reduce((s, m) => s + Math.abs(m.quantityDelta), 0);
    return batchDamaged + movSpoiled;
  }, [data.productions, data.stockMovements, opsStartDate, today]);

  const opsBreakdowns = useMemo(() => {
    const prodMap = new Map(data.products.map((p) => [p.id, p]));
    const catMap = new Map<
      ProductCategory,
      {category: ProductCategory; units: number; revenue: number; cost: number; profit: number}
    >();
    for (const cat of PRODUCT_CATEGORIES) {
      catMap.set(cat, {category: cat, units: 0, revenue: 0, cost: 0, profit: 0});
    }
    const flavorMap = new Map<
      string,
      {
        key: string;
        category: ProductCategory;
        name: string;
        flavor: string;
        units: number;
        revenue: number;
        profit: number;
      }
    >();

    for (const s of data.sales) {
      if (s.status !== 'completed' || s.date < opsStartDate || s.date > today) continue;
      for (const item of s.items) {
        const prod = prodMap.get(item.productId);
        const rawCat = item.category || prod?.category;
        const cat: ProductCategory =
          rawCat && PRODUCT_CATEGORIES.includes(rawCat)
            ? rawCat
            : item.name.includes('วาฟเฟิล')
              ? 'วาฟเฟิล'
              : item.name.includes('บราวนี่')
                ? 'บราวนี่'
                : 'เค้ก';
        const cRow = catMap.get(cat)!;
        cRow.units += item.quantity;
        cRow.revenue = round2(cRow.revenue + item.lineTotal);
        cRow.cost = round2(cRow.cost + item.lineCost);
        cRow.profit = round2(cRow.revenue - cRow.cost);

        const flavor = item.flavorOrVariant || prod?.flavorOrVariant || '';
        const fKey = `${cat}::${item.productId}`;
        const fRow = flavorMap.get(fKey) ?? {
          key: fKey,
          category: cat,
          name: item.name,
          flavor,
          units: 0,
          revenue: 0,
          profit: 0,
        };
        fRow.units += item.quantity;
        fRow.revenue = round2(fRow.revenue + item.lineTotal);
        fRow.profit = round2(fRow.profit + (item.lineTotal - item.lineCost));
        flavorMap.set(fKey, fRow);
      }
    }

    return {
      byCategory: Array.from(catMap.values()),
      byFlavor: Array.from(flavorMap.values()).sort((a, b) => b.units - a.units),
    };
  }, [data.sales, data.products, opsStartDate, today]);

  const totalReadyStock = useMemo(
    () => round2(data.products.reduce((s, p) => s + Number(p.stockQty), 0)),
    [data.products]
  );

  const lowIngredients = useMemo(
    () => data.ingredients.filter((i) => i.stockQty <= i.minStockQty),
    [data.ingredients]
  );

  const lowProducts = useMemo(
    () => data.products.filter((p) => p.active && p.stockQty <= p.minStockQty),
    [data.products]
  );

  const chartBuckets = useMemo<ChartBucket[]>(() => {
    const activeSales = data.sales.filter((s) => s.status === 'completed');
    const activeTx = data.transactions.filter((t) => !t.voided);

    if (granularity === 'daily') {
      const buckets: ChartBucket[] = [];
      for (let i = 13; i >= 0; i--) {
        const dStr = addDaysBangkokISO(today, -i);
        const daySales = activeSales.filter((s) => s.date === dStr);
        const salesTotal = round2(daySales.reduce((sum, s) => sum + s.netTotal, 0));
        const cogsTotal = round2(daySales.reduce((sum, s) => sum + s.totalCost, 0));
        const otherIn = round2(
          activeTx
            .filter((t) => t.type === 'income' && !t.linkedSaleId && t.date === dStr)
            .reduce((sum, t) => sum + t.amount, 0)
        );
        const expOut = round2(
          activeTx
            .filter(
              (t) =>
                t.type === 'expense' &&
                !t.isInventoryPurchase &&
                !isInventoryPurchaseCategory(t.category) &&
                t.date === dStr
            )
            .reduce((sum, t) => sum + t.amount, 0)
        );
        const [, mm, dd] = dStr.split('-');
        buckets.push({
          label: `${dd}/${mm}`,
          fullLabel: formatThaiDate(dStr),
          sales: salesTotal,
          grossProfit: round2(salesTotal - cogsTotal),
          income: round2(salesTotal + otherIn),
          expenses: expOut,
          orders: daySales.length,
        });
      }
      return buckets;
    }

    if (granularity === 'weekly') {
      const buckets: ChartBucket[] = [];
      for (let w = 7; w >= 0; w--) {
        const endIso = addDaysBangkokISO(today, -w * 7);
        const startIso = addDaysBangkokISO(endIso, -6);
        const weekSales = activeSales.filter(
          (s) => s.date >= startIso && s.date <= endIso
        );
        const salesTotal = round2(weekSales.reduce((sum, s) => sum + s.netTotal, 0));
        const cogsTotal = round2(weekSales.reduce((sum, s) => sum + s.totalCost, 0));
        const otherIn = round2(
          activeTx
            .filter(
              (t) =>
                t.type === 'income' &&
                !t.linkedSaleId &&
                t.date >= startIso &&
                t.date <= endIso
            )
            .reduce((sum, t) => sum + t.amount, 0)
        );
        const expOut = round2(
          activeTx
            .filter(
              (t) =>
                t.type === 'expense' &&
                !t.isInventoryPurchase &&
                !isInventoryPurchaseCategory(t.category) &&
                t.date >= startIso &&
                t.date <= endIso
            )
            .reduce((sum, t) => sum + t.amount, 0)
        );
        const [, sm, sd] = startIso.split('-');
        const [, em, ed] = endIso.split('-');
        buckets.push({
          label: `${sd}/${sm}`,
          fullLabel: `${sd}/${sm} - ${ed}/${em}`,
          sales: salesTotal,
          grossProfit: round2(salesTotal - cogsTotal),
          income: round2(salesTotal + otherIn),
          expenses: expOut,
          orders: weekSales.length,
        });
      }
      return buckets;
    }

    // Monthly: last 6 months
    const buckets: ChartBucket[] = [];
    const [curY, curM] = today.split('-').map(Number);
    for (let m = 5; m >= 0; m--) {
      const dt = new Date(Date.UTC(curY, curM - 1 - m, 15, 5, 0, 0));
      const ym = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const monthSales = activeSales.filter((s) => s.date.startsWith(ym));
      const salesTotal = round2(monthSales.reduce((sum, s) => sum + s.netTotal, 0));
      const cogsTotal = round2(monthSales.reduce((sum, s) => sum + s.totalCost, 0));
      const otherIn = round2(
        activeTx
          .filter((t) => t.type === 'income' && !t.linkedSaleId && t.date.startsWith(ym))
          .reduce((sum, t) => sum + t.amount, 0)
      );
      const expOut = round2(
        activeTx
          .filter(
            (t) =>
              t.type === 'expense' &&
              !t.isInventoryPurchase &&
              !isInventoryPurchaseCategory(t.category) &&
              t.date.startsWith(ym)
          )
          .reduce((sum, t) => sum + t.amount, 0)
      );
      const thMonth = dt.toLocaleDateString('th-TH', {
        timeZone: BANGKOK_TIMEZONE,
        month: 'short',
        year: '2-digit',
      });
      buckets.push({
        label: thMonth,
        fullLabel: dt.toLocaleDateString('th-TH', {
          timeZone: BANGKOK_TIMEZONE,
          month: 'long',
          year: 'numeric',
        }),
        sales: salesTotal,
        grossProfit: round2(salesTotal - cogsTotal),
        income: round2(salesTotal + otherIn),
        expenses: expOut,
        orders: monthSales.length,
      });
    }
    return buckets;
  }, [data.sales, data.transactions, granularity, today]);

  // Payment channel distribution for current month
  const paymentMix = useMemo(() => {
    const activeSales = data.sales.filter(
      (s) => s.status === 'completed' && s.date >= monthStart && s.date <= today
    );
    const total = round2(activeSales.reduce((s, r) => s + r.netTotal, 0));
    const colors: Record<string, string> = {
      'เงินสด': '#EA580C',
      'โอน': '#15803D',
      'อื่น ๆ': '#8B5E3C',
    };
    return PAYMENT_CHANNELS.map((ch) => {
      const amt = round2(
        activeSales
          .filter((s) => s.paymentChannel === ch)
          .reduce((s, r) => s + r.netTotal, 0)
      );
      const pct = total > 0 ? round2((amt / total) * 100) : 0;
      return {channel: ch, amount: amt, pct, color: colors[ch] || '#EA580C'};
    });
  }, [data.sales, monthStart, today]);

  const totalPaymentMonth = useMemo(
    () => round2(paymentMix.reduce((s, p) => s + p.amount, 0)),
    [paymentMix]
  );

  // Top 5 Best Selling Products (Current Month)
  const topProducts = useMemo(() => {
    const map = new Map<
      string,
      {productId: string; name: string; imageUrl?: string; units: number; revenue: number}
    >();
    const prodMap = new Map(data.products.map((p) => [p.id, p]));
    for (const s of data.sales) {
      if (s.status !== 'completed' || s.date < monthStart || s.date > today) continue;
      for (const item of s.items) {
        const cur = map.get(item.productId) ?? {
          productId: item.productId,
          name: item.name,
          imageUrl: prodMap.get(item.productId)?.imageUrl,
          units: 0,
          revenue: 0,
        };
        cur.units += item.quantity;
        cur.revenue = round2(cur.revenue + item.lineTotal);
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [data.sales, data.products, monthStart, today]);

  const maxTopRevenue = useMemo(
    () => Math.max(1, ...topProducts.map((p) => p.revenue)),
    [topProducts]
  );

  // Expense Breakdown by Category (Current Month)
  const expenseBreakdown = useMemo(() => {
    const monthExp = data.transactions.filter(
      (t) => !t.voided && t.type === 'expense' && t.date >= monthStart && t.date <= today
    );
    return EXPENSE_CATEGORIES.map((cat) => {
      const amount = round2(
        monthExp.filter((t) => t.category === cat).reduce((s, t) => s + t.amount, 0)
      );
      return {
        category: cat,
        amount,
        isStock: isInventoryPurchaseCategory(cat),
      };
    })
      .filter((e) => e.amount > 0)
      .sort((a, b) => b.amount - a.amount);
  }, [data.transactions, monthStart, today]);

  const maxExpCat = useMemo(
    () => Math.max(1, ...expenseBreakdown.map((e) => e.amount)),
    [expenseBreakdown]
  );

  // SVG Chart 1 Geometry (Sales & Gross Profit Area + Line)
  const svgW = 640;
  const svgH = 220;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 28;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const maxSalesAxis = useMemo(() => {
    const m = Math.max(0, ...chartBuckets.map((b) => Math.max(b.sales, b.grossProfit)));
    return m > 0 ? Math.ceil(m * 1.15) : 1000;
  }, [chartBuckets]);

  const hasSalesChartData = useMemo(
    () => chartBuckets.some((b) => b.sales > 0 || b.grossProfit !== 0),
    [chartBuckets]
  );

  const salesPoints = useMemo(() => {
    const n = Math.max(1, chartBuckets.length);
    return chartBuckets.map((b, i) => {
      const x = n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW;
      const ySales = padT + plotH - (Math.max(0, b.sales) / maxSalesAxis) * plotH;
      const yProfit = padT + plotH - (Math.max(0, b.grossProfit) / maxSalesAxis) * plotH;
      return {x, ySales, yProfit, bucket: b};
    });
  }, [chartBuckets, maxSalesAxis, plotW, plotH]);

  const salesLinePath = useMemo(() => {
    if (salesPoints.length === 0) return '';
    return salesPoints
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.ySales.toFixed(1)}`)
      .join(' ');
  }, [salesPoints]);

  const salesAreaPath = useMemo(() => {
    if (salesPoints.length === 0) return '';
    const baseLine = padT + plotH;
    return `${salesLinePath} L ${salesPoints[salesPoints.length - 1].x.toFixed(
      1
    )} ${baseLine} L ${salesPoints[0].x.toFixed(1)} ${baseLine} Z`;
  }, [salesLinePath, salesPoints, plotH]);

  const profitLinePath = useMemo(() => {
    if (salesPoints.length === 0) return '';
    return salesPoints
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.yProfit.toFixed(1)}`)
      .join(' ');
  }, [salesPoints]);

  // SVG Chart 2 Geometry (Grouped Income vs Expenses Bars)
  const maxCompAxis = useMemo(() => {
    const m = Math.max(0, ...chartBuckets.map((b) => Math.max(b.income, b.expenses)));
    return m > 0 ? Math.ceil(m * 1.15) : 1000;
  }, [chartBuckets]);

  const hasCompChartData = useMemo(
    () => chartBuckets.some((b) => b.income > 0 || b.expenses > 0),
    [chartBuckets]
  );

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedStarter();
    } finally {
      setSeeding(false);
    }
  };

  const isBrandNewStore = data.products.length === 0 && data.ingredients.length === 0;

  return (
    <div className="space-y-6">
      {/* Top Command Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#EA580C] mb-0.5">
            ประจำวันที่ {formatThaiDate(today)}
          </p>
          <h1 className="text-2xl font-bold text-[#2C1E16]">
            แดชบอร์ดบริหารร้าน {data.settings.storeName}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('pos')}
            className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-medium rounded-xl transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>เปิดขายหน้าร้าน (POS)</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('production')}
            className="px-3.5 py-2.5 bg-white border border-[#E0D5C5] hover:bg-[#FAF7F2] text-[#2C1E16] text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            บันทึกการผลิต
          </button>
          <button
            type="button"
            onClick={() => onNavigate('ledger')}
            className="px-3.5 py-2.5 bg-white border border-[#E0D5C5] hover:bg-[#FAF7F2] text-[#2C1E16] text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            ลงรายรับ–รายจ่าย
          </button>
          <button
            type="button"
            onClick={() => onNavigate('closing')}
            className="px-3.5 py-2.5 bg-white border border-[#E0D5C5] hover:bg-[#FAF7F2] text-[#2C1E16] text-sm font-medium rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            ปิดยอดประจำวัน
          </button>
        </div>
      </div>

      {/* Onboarding Banner if empty */}
      {isBrandNewStore && (
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#2C1E16]">
              เริ่มต้นใช้งานระบบร้าน {data.settings.storeName}
            </h2>
            <p className="text-sm text-[#6E5849] max-w-2xl">
              เพิ่มวัตถุดิบและเมนูขนมของคุณเอง หรือกดนำเข้าชุดสินค้าและสูตรเบเกอรี่ตั้งต้น (5 เมนูพร้อมวัตถุดิบ) เพื่อเริ่มใช้งานได้ทันที
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-60 text-white text-sm font-medium rounded-xl transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>{seeding ? 'กำลังนำเข้า...' : 'นำเข้าชุดสินค้าตั้งต้น (5 เมนู)'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="px-4 py-2.5 bg-[#FAF7F2] border border-[#E0D5C5] hover:bg-[#F4EFE6] text-[#2C1E16] text-sm font-medium rounded-xl transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <PackagePlus className="w-4 h-4" />
              <span>เพิ่มสินค้าเอง</span>
            </button>
          </div>
        </div>
      )}

      {/* Hero Executive Summary Row (2 Focal Highlight Cards) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Highlight 1: Today's Net Sales & Month Context */}
        <div className="bg-[#2C1E16] text-[#FAF7F2] rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#FDBA74]">ยอดขายสุทธิวันนี้</p>
              <p className="text-3xl sm:text-4xl font-bold font-mono-num text-white mt-1.5">
                {formatTHB(todaySummary.netSales)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center text-[#FDBA74] shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10 text-xs">
            <div>
              <p className="text-[#C4B2A0]">ขายวันนี้</p>
              <p className="font-mono-num font-semibold text-white text-sm mt-0.5">
                {formatNumber(todaySummary.unitsSold)} ชิ้น ({todaySummary.salesCount} บิล)
              </p>
            </div>
            <div>
              <p className="text-[#C4B2A0]">ส่วนลดวันนี้</p>
              <p className="font-mono-num font-semibold text-white text-sm mt-0.5">
                {formatTHB(todaySummary.discounts)}
              </p>
            </div>
            <div>
              <p className="text-[#C4B2A0]">ยอดขายเดือนนี้</p>
              <p className="font-mono-num font-semibold text-[#FDBA74] text-sm mt-0.5">
                {formatTHB(monthSummary.netSales)}
              </p>
            </div>
          </div>
        </div>

        {/* Highlight 2: Today's Net Profit & Cash Position */}
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 flex flex-col justify-between gap-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-[#6E5849]">กำไรสุทธิวันนี้</p>
              <p
                className={`text-3xl sm:text-4xl font-bold font-mono-num mt-1.5 ${
                  todaySummary.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatTHB(todaySummary.netProfit)}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center text-[#EA580C] shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#EFE8DC] text-xs">
            <div>
              <p className="text-[#6E5849]">กำไรขั้นต้นวันนี้</p>
              <p
                className={`font-mono-num font-semibold text-sm mt-0.5 ${
                  todaySummary.grossProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatTHB(todaySummary.grossProfit)}
              </p>
            </div>
            <div>
              <p className="text-[#6E5849]">ค่าใช้จ่ายดำเนินงาน</p>
              <p className="font-mono-num font-semibold text-[#B91C1C] text-sm mt-0.5">
                {formatTHB(todaySummary.operatingExpenses)}
              </p>
            </div>
            <div>
              <p className="text-[#6E5849]">เงินสดคงเหลือในร้าน</p>
              <p className="font-mono-num font-semibold text-[#EA580C] text-sm mt-0.5">
                {formatTHB(todaySummary.cashBalance)}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Secondary 6 KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-[#E7DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#6E5849] mb-2">
            <span className="text-xs font-medium">ต้นทุนสินค้าที่ขายวันนี้</span>
            <Receipt className="w-4 h-4 text-[#9A8473]" />
          </div>
          <p className="text-lg font-bold font-mono-num text-[#2C1E16]">
            {formatTHB(todaySummary.cogs)}
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">COGS ตามต้นทุนต่อชิ้น</p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#6E5849] mb-2">
            <span className="text-xs font-medium">อัตรากำไรขั้นต้น</span>
            <BarChart3 className="w-4 h-4 text-[#15803D]" />
          </div>
          <p className="text-lg font-bold font-mono-num text-[#15803D]">
            {formatNumber(todaySummary.grossMarginPct)}%
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">
            เดือนนี้ {formatNumber(monthSummary.grossMarginPct)}%
          </p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#6E5849] mb-2">
            <span className="text-xs font-medium">รายจ่ายดำเนินงานวันนี้</span>
            <BookOpen className="w-4 h-4 text-[#B91C1C]" />
          </div>
          <p className="text-lg font-bold font-mono-num text-[#B91C1C]">
            {formatTHB(todaySummary.operatingExpenses)}
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">
            ซื้อสต็อก {formatTHB(todaySummary.inventoryPurchases)}
          </p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#6E5849] mb-2">
            <span className="text-xs font-medium">กำไรสุทธิเดือนนี้</span>
            <Banknote className="w-4 h-4 text-[#15803D]" />
          </div>
          <p
            className={`text-lg font-bold font-mono-num ${
              monthSummary.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
            }`}
          >
            {formatTHB(monthSummary.netProfit)}
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">
            จาก {formatNumber(monthSummary.salesCount)} บิล
          </p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#6E5849] mb-2">
            <span className="text-xs font-medium">สินค้าพร้อมขายคงเหลือ</span>
            <Boxes className="w-4 h-4 text-[#EA580C]" />
          </div>
          <p className="text-lg font-bold font-mono-num text-[#2C1E16]">
            {formatNumber(totalReadyStock)} ชิ้น
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">
            {data.products.length} เมนูในระบบ
          </p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-xl p-4">
          <div className="flex items-center justify-between text-[#6E5849] mb-2">
            <span className="text-xs font-medium">วัตถุดิบใกล้หมด</span>
            <AlertTriangle
              className={`w-4 h-4 ${
                lowIngredients.length + lowProducts.length > 0
                  ? 'text-[#B45309]'
                  : 'text-[#15803D]'
              }`}
            />
          </div>
          <p
            className={`text-lg font-bold font-mono-num ${
              lowIngredients.length + lowProducts.length > 0
                ? 'text-[#B45309]'
                : 'text-[#15803D]'
            }`}
          >
            {lowIngredients.length + lowProducts.length} รายการ
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">
            วัตถุดิบ {lowIngredients.length} · ขนม {lowProducts.length}
          </p>
        </div>
      </div>

      {/* Category / Flavor / Spoilage Operational Breakdown */}
      <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#EFE8DC]">
          <div>
            <h2 className="text-base font-bold text-[#2C1E16]">
              สรุปยอดขายแยกตามหมวดหมู่ รสชาติ และของเสีย
            </h2>
            <p className="text-xs text-[#6E5849]">
              เปรียบเทียบข้อมูลช่วงวันที่ {opsStartDate} ถึง {today} (รายวัน / รายสัปดาห์ / รายเดือน)
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F4EFE6] rounded-xl self-start sm:self-auto">
            {(
              [
                {id: 'today', label: 'วันนี้'},
                {id: 'week', label: 'สัปดาห์นี้ (7 วัน)'},
                {id: 'month', label: 'เดือนนี้'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOpsPeriod(opt.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  opsPeriod === opt.id
                    ? 'bg-white text-[#2C1E16] shadow-sm'
                    : 'text-[#6E5849] hover:text-[#2C1E16]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Period Key Numbers */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 text-xs">
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">ยอดขายสุทธิ</p>
            <p className="text-sm font-bold font-mono-num text-[#EA580C] mt-0.5">
              {formatTHB(opsSummary.netSales)}
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">จำนวนที่ขาย</p>
            <p className="text-sm font-bold font-mono-num text-[#2C1E16] mt-0.5">
              {formatNumber(opsSummary.unitsSold)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">ต้นทุนสินค้า</p>
            <p className="text-sm font-bold font-mono-num text-[#2C1E16] mt-0.5">
              {formatTHB(opsSummary.cogs)}
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">กำไรขั้นต้น</p>
            <p className="text-sm font-bold font-mono-num text-[#15803D] mt-0.5">
              {formatTHB(opsSummary.grossProfit)}
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">ค่าใช้จ่ายร้าน</p>
            <p className="text-sm font-bold font-mono-num text-[#B91C1C] mt-0.5">
              {formatTHB(opsSummary.operatingExpenses)}
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">กำไรสุทธิ</p>
            <p
              className={`text-sm font-bold font-mono-num mt-0.5 ${
                opsSummary.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              {formatTHB(opsSummary.netProfit)}
            </p>
          </div>
          <div className="bg-[#FAF7F2] rounded-xl p-3 border border-[#EFE8DC]">
            <p className="text-[#6E5849]">คงเหลือพร้อมขาย</p>
            <p className="text-sm font-bold font-mono-num text-[#2C1E16] mt-0.5">
              {formatNumber(totalReadyStock)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FEF2F2] rounded-xl p-3 border border-[#FECACA]">
            <p className="text-[#B91C1C]">จำนวนของเสีย</p>
            <p className="text-sm font-bold font-mono-num text-[#B91C1C] mt-0.5">
              {formatNumber(opsSpoiledUnits)} ชิ้น
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Category Breakdown */}
          <div>
            <h3 className="text-sm font-bold text-[#2C1E16] mb-2.5">
              ยอดขายแยกตามหมวดสินค้า
            </h3>
            <div className="overflow-x-auto border border-[#EFE8DC] rounded-xl">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold">หมวดหมู่</th>
                    <th className="py-2.5 px-3 text-right font-semibold">ชิ้นขาย</th>
                    <th className="py-2.5 px-3 text-right font-semibold">ยอดขาย</th>
                    <th className="py-2.5 px-3 text-right font-semibold">ต้นทุน</th>
                    <th className="py-2.5 px-3 text-right font-semibold">กำไรขั้นต้น</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {opsBreakdowns.byCategory.map((c) => (
                    <tr key={c.category}>
                      <td className="py-2.5 px-3 font-semibold text-[#2C1E16]">
                        {c.category}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatNumber(c.units)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num">
                        {formatTHB(c.revenue)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-[#6E5849]">
                        {formatTHB(c.cost)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#15803D]">
                        {formatTHB(c.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Flavor / Variant Breakdown */}
          <div>
            <h3 className="text-sm font-bold text-[#2C1E16] mb-2.5">
              ยอดขายแยกตามรสชาติ / ไส้ / เมนู
            </h3>
            {opsBreakdowns.byFlavor.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
                ยังไม่มีรายการขายในช่วงเวลานี้
              </div>
            ) : (
              <div className="overflow-x-auto max-h-60 border border-[#EFE8DC] rounded-xl">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 text-left font-semibold">เมนู / รสชาติ</th>
                      <th className="py-2.5 px-3 text-left font-semibold">หมวด</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ขาย</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ยอดขาย</th>
                      <th className="py-2.5 px-3 text-right font-semibold">กำไร</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DC]">
                    {opsBreakdowns.byFlavor.map((f) => (
                      <tr key={f.key}>
                        <td className="py-2 px-3">
                          <span className="font-medium text-[#2C1E16]">{f.name}</span>
                          {f.flavor && (
                            <span className="ml-1 text-xs text-[#EA580C]">
                              ({f.flavor})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-xs text-[#6E5849]">{f.category}</td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold">
                          {formatNumber(f.units)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num">
                          {formatTHB(f.revenue)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono-num font-semibold text-[#15803D]">
                          {formatTHB(f.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Charts Section */}
      <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-[#EFE8DC]">
          <div>
            <h2 className="text-base font-bold text-[#2C1E16]">
              กราฟวิเคราะห์ยอดขาย กำไร และรายรับ–รายจ่าย
            </h2>
            <p className="text-xs text-[#6E5849]">
              เลือกมุมมองช่วงเวลาและชี้บนกราฟเพื่อดูยอดเงินรายละเอียด
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#F4EFE6] rounded-xl self-start sm:self-auto">
            {(
              [
                {id: 'daily', label: 'รายวัน (14 วัน)'},
                {id: 'weekly', label: 'รายสัปดาห์ (8 สัปดาห์)'},
                {id: 'monthly', label: 'รายเดือน (6 เดือน)'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setGranularity(opt.id);
                  setHoveredSalesIdx(null);
                  setHoveredCompIdx(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  granularity === opt.id
                    ? 'bg-white text-[#2C1E16] shadow-sm'
                    : 'text-[#6E5849] hover:text-[#2C1E16]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-8">
          {/* Chart 1: Smooth Area + Line Chart (Sales & Gross Profit) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#2C1E16]">
                แนวโน้มยอดขายสุทธิและกำไรขั้นต้น
              </h3>
              <div className="flex items-center gap-4 text-xs text-[#6E5849]">
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-1 bg-[#EA580C] rounded-full inline-block" />
                  ยอดขายสุทธิ
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-1 bg-[#15803D] rounded-full inline-block" />
                  กำไรขั้นต้น
                </span>
              </div>
            </div>

            <div className="relative bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3">
              {hoveredSalesIdx !== null && chartBuckets[hoveredSalesIdx] && (
                <div className="mb-2 px-3 py-1.5 bg-white border border-[#E7DFD3] rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#2C1E16]">
                    {chartBuckets[hoveredSalesIdx].fullLabel}
                  </span>
                  <span className="font-mono-num text-[#EA580C] font-semibold">
                    ยอดขาย {formatTHB(chartBuckets[hoveredSalesIdx].sales)}
                  </span>
                  <span className="font-mono-num text-[#15803D] font-semibold">
                    กำไรขั้นต้น {formatTHB(chartBuckets[hoveredSalesIdx].grossProfit)}
                  </span>
                  <span className="text-[#6E5849] tabular-nums">
                    ({chartBuckets[hoveredSalesIdx].orders} บิล)
                  </span>
                </div>
              )}

              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-56 overflow-visible"
                role="img"
                aria-label="กราฟแนวโน้มยอดขายสุทธิและกำไรขั้นต้น"
              >
                <defs>
                  <linearGradient id="somxingSalesFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EA580C" stopOpacity="0.24" />
                    <stop offset="100%" stopColor="#EA580C" stopOpacity="0.02" />
                  </linearGradient>
                </defs>

                {/* Horizontal Gridlines & Y-Axis Labels */}
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = padT + plotH - ratio * plotH;
                  const val = ratio * maxSalesAxis;
                  return (
                    <g key={ratio}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke="#E7DFD3"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#6E5849] text-[10px] font-mono"
                      >
                        {formatCompactTHB(val)}
                      </text>
                    </g>
                  );
                })}

                {/* Area & Lines */}
                {salesAreaPath && (
                  <path d={salesAreaPath} fill="url(#somxingSalesFill)" />
                )}
                {salesLinePath && (
                  <path
                    d={salesLinePath}
                    fill="none"
                    stroke="#EA580C"
                    strokeWidth={2.5}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}
                {profitLinePath && (
                  <path
                    d={profitLinePath}
                    fill="none"
                    stroke="#15803D"
                    strokeWidth={2}
                    strokeDasharray="5 3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                )}

                {/* Interactive Columns + Dots + X Labels */}
                {salesPoints.map((pt, idx) => {
                  const isActive = hoveredSalesIdx === idx;
                  const showLabel =
                    chartBuckets.length <= 8 || idx % 2 === 0 || idx === chartBuckets.length - 1;
                  return (
                    <g
                      key={pt.bucket.label}
                      onMouseEnter={() => setHoveredSalesIdx(idx)}
                      onMouseLeave={() => setHoveredSalesIdx(null)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <line
                          x1={pt.x}
                          y1={padT}
                          x2={pt.x}
                          y2={padT + plotH}
                          stroke="#D6C7B8"
                          strokeWidth={1}
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.ySales}
                        r={isActive ? 5 : 3}
                        fill="#EA580C"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      <circle
                        cx={pt.x}
                        cy={pt.yProfit}
                        r={isActive ? 4.5 : 2.5}
                        fill="#15803D"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                      />
                      {/* Invisible wider hit zone */}
                      <rect
                        x={pt.x - plotW / Math.max(1, chartBuckets.length) / 2}
                        y={padT}
                        width={plotW / Math.max(1, chartBuckets.length)}
                        height={plotH + padB}
                        fill="transparent"
                      />
                      {showLabel && (
                        <text
                          x={pt.x}
                          y={svgH - 6}
                          textAnchor="middle"
                          className="fill-[#6E5849] text-[10px]"
                        >
                          {pt.bucket.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {!hasSalesChartData && (
                <p className="text-center text-xs text-[#6E5849] mt-1">
                  ยังไม่มีรายการขายในช่วงเวลานี้ — เมื่อขายสินค้าผ่านหน้า POS กราฟจะอัปเดตทันที
                </p>
              )}
            </div>
          </div>

          {/* Chart 2: Grouped Bar SVG Chart (Income vs Operating Expenses) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#2C1E16]">
                เปรียบเทียบรายรับรวม vs ค่าใช้จ่ายดำเนินงาน
              </h3>
              <div className="flex items-center gap-4 text-xs text-[#6E5849]">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#15803D] inline-block" />
                  รายรับรวม
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#B91C1C] inline-block" />
                  รายจ่ายดำเนินงาน
                </span>
              </div>
            </div>

            <div className="relative bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3">
              {hoveredCompIdx !== null && chartBuckets[hoveredCompIdx] && (
                <div className="mb-2 px-3 py-1.5 bg-white border border-[#E7DFD3] rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#2C1E16]">
                    {chartBuckets[hoveredCompIdx].fullLabel}
                  </span>
                  <span className="font-mono-num text-[#15803D] font-semibold">
                    รายรับ {formatTHB(chartBuckets[hoveredCompIdx].income)}
                  </span>
                  <span className="font-mono-num text-[#B91C1C] font-semibold">
                    รายจ่าย {formatTHB(chartBuckets[hoveredCompIdx].expenses)}
                  </span>
                </div>
              )}

              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-56 overflow-visible"
                role="img"
                aria-label="กราฟเปรียบเทียบรายรับรวมและค่าใช้จ่ายดำเนินงาน"
              >
                {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                  const y = padT + plotH - ratio * plotH;
                  const val = ratio * maxCompAxis;
                  return (
                    <g key={ratio}>
                      <line
                        x1={padL}
                        y1={y}
                        x2={svgW - padR}
                        y2={y}
                        stroke="#E7DFD3"
                        strokeDasharray={ratio === 0 ? undefined : '3 3'}
                        strokeWidth={1}
                      />
                      <text
                        x={padL - 8}
                        y={y + 4}
                        textAnchor="end"
                        className="fill-[#6E5849] text-[10px] font-mono"
                      >
                        {formatCompactTHB(val)}
                      </text>
                    </g>
                  );
                })}

                {chartBuckets.map((b, idx) => {
                  const slotW = plotW / Math.max(1, chartBuckets.length);
                  const centerX = padL + idx * slotW + slotW / 2;
                  const barW = Math.min(18, Math.max(6, slotW * 0.28));
                  const gap = 3;
                  const inH = Math.max(b.income > 0 ? 3 : 0, (b.income / maxCompAxis) * plotH);
                  const exH = Math.max(
                    b.expenses > 0 ? 3 : 0,
                    (b.expenses / maxCompAxis) * plotH
                  );
                  const isActive = hoveredCompIdx === idx;
                  const showLabel =
                    chartBuckets.length <= 8 || idx % 2 === 0 || idx === chartBuckets.length - 1;

                  return (
                    <g
                      key={b.label}
                      onMouseEnter={() => setHoveredCompIdx(idx)}
                      onMouseLeave={() => setHoveredCompIdx(null)}
                      className="cursor-pointer"
                    >
                      {isActive && (
                        <rect
                          x={padL + idx * slotW + 2}
                          y={padT}
                          width={slotW - 4}
                          height={plotH}
                          rx={6}
                          fill="#EFE8DC"
                          fillOpacity={0.55}
                        />
                      )}
                      {/* Income Bar */}
                      <rect
                        x={centerX - barW - gap / 2}
                        y={padT + plotH - inH}
                        width={barW}
                        height={inH}
                        rx={3}
                        fill="#15803D"
                      />
                      {/* Expense Bar */}
                      <rect
                        x={centerX + gap / 2}
                        y={padT + plotH - exH}
                        width={barW}
                        height={exH}
                        rx={3}
                        fill="#B91C1C"
                      />
                      {/* Hit Zone */}
                      <rect
                        x={padL + idx * slotW}
                        y={padT}
                        width={slotW}
                        height={plotH + padB}
                        fill="transparent"
                      />
                      {showLabel && (
                        <text
                          x={centerX}
                          y={svgH - 6}
                          textAnchor="middle"
                          className="fill-[#6E5849] text-[10px]"
                        >
                          {b.label}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>

              {!hasCompChartData && (
                <p className="text-center text-xs text-[#6E5849] mt-1">
                  ยังไม่มีรายการรายรับ–รายจ่ายในช่วงเวลานี้
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Analytical Row: Payment Mix Donut + Top Products + Expense Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Card A: Payment Channel Donut Chart (This Month) */}
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2C1E16] flex items-center gap-2">
              <PieChart className="w-4 h-4 text-[#EA580C]" />
              <span>สัดส่วนช่องทางรับเงิน (เดือนนี้)</span>
            </h2>
          </div>

          <div className="flex items-center gap-5 pt-2">
            <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0">
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#EFE8DC"
                strokeWidth="16"
              />
              {totalPaymentMonth > 0 &&
                (() => {
                  const r = 44;
                  const circ = 2 * Math.PI * r;
                  let offset = 0;
                  return paymentMix.map((pm) => {
                    if (pm.amount <= 0) return null;
                    const segLen = (pm.amount / totalPaymentMonth) * circ;
                    const dashArray = `${segLen} ${circ - segLen}`;
                    const curOffset = offset;
                    offset += segLen;
                    return (
                      <circle
                        key={pm.channel}
                        cx="60"
                        cy="60"
                        r={r}
                        fill="none"
                        stroke={pm.color}
                        strokeWidth="16"
                        strokeDasharray={dashArray}
                        strokeDashoffset={-curOffset}
                        transform="rotate(-90 60 60)"
                      />
                    );
                  });
                })()}
              <text
                x="60"
                y="57"
                textAnchor="middle"
                className="fill-[#6E5849] text-[9px]"
              >
                ยอดขายเดือนนี้
              </text>
              <text
                x="60"
                y="70"
                textAnchor="middle"
                className="fill-[#2C1E16] text-[11px] font-bold font-mono"
              >
                {formatCompactTHB(totalPaymentMonth)}
              </text>
            </svg>

            <div className="flex-1 space-y-2.5 text-xs">
              {paymentMix.map((pm) => (
                <div key={pm.channel} className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium text-[#2C1E16]">
                      <span
                        className="w-2.5 h-2.5 rounded-sm inline-block"
                        style={{backgroundColor: pm.color}}
                      />
                      {pm.channel}
                    </span>
                    <span className="font-mono-num text-[#6E5849]">
                      {formatNumber(pm.pct)}%
                    </span>
                  </div>
                  <p className="font-mono-num font-semibold text-[#2C1E16] pl-4">
                    {formatTHB(pm.amount)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Card B: Top 5 Best-Selling Products (This Month) */}
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2C1E16]">สินค้าขายดีเดือนนี้</h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>รายงานเต็ม</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {topProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
              ยังไม่มีรายการขายในเดือนนี้
            </div>
          ) : (
            <div className="space-y-3">
              {topProducts.map((tp, idx) => {
                const widthPct = Math.max(8, Math.round((tp.revenue / maxTopRevenue) * 100));
                return (
                  <div key={tp.productId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <ProductThumbnail
                          src={tp.imageUrl}
                          alt={tp.name}
                          className="w-7 h-7 rounded-md"
                        />
                        <span className="font-medium text-[#2C1E16] truncate">
                          {idx + 1}. {tp.name}
                        </span>
                      </div>
                      <span className="font-mono-num text-[#2C1E16] font-semibold shrink-0">
                        {formatNumber(tp.units)} ชิ้น · {formatTHB(tp.revenue)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#F4EFE6] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#EA580C] rounded-full"
                        style={{width: `${widthPct}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Card C: Expense Breakdown by Category (This Month) */}
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#2C1E16]">สรุปรายจ่ายเดือนนี้</h2>
            <button
              type="button"
              onClick={() => onNavigate('ledger')}
              className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>ดูบัญชี</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {expenseBreakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
              ยังไม่มีการบันทึกรายจ่ายในเดือนนี้
            </div>
          ) : (
            <div className="space-y-3">
              {expenseBreakdown.slice(0, 5).map((ex) => {
                const widthPct = Math.max(8, Math.round((ex.amount / maxExpCat) * 100));
                return (
                  <div key={ex.category} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#2C1E16] truncate">
                        {ex.category}
                        {ex.isStock ? ' (สต็อก)' : ''}
                      </span>
                      <span className="font-mono-num font-semibold text-[#2C1E16] shrink-0">
                        {formatTHB(ex.amount)}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-[#F4EFE6] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          ex.isStock ? 'bg-[#8B5E3C]' : 'bg-[#B91C1C]'
                        }`}
                        style={{width: `${widthPct}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Operational Row: Low Stock Alerts & Recent Sales */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Low Stock Warnings */}
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#2C1E16] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#B45309]" />
              <span>แจ้งเตือนวัตถุดิบและสินค้าใกล้หมด</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>จัดการคลัง</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {lowIngredients.length === 0 && lowProducts.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
              {data.ingredients.length === 0 && data.products.length === 0
                ? 'ยังไม่มีรายการวัตถุดิบหรือสินค้าในคลัง'
                : 'สต็อกวัตถุดิบและสินค้าพร้อมขายทุกรายการอยู่ในเกณฑ์ปกติ'}
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DC]">
              {lowIngredients.slice(0, 5).map((ing) => (
                <div key={ing.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#2C1E16]">{ing.name}</p>
                    <p className="text-xs text-[#6E5849]">
                      วัตถุดิบ · ขั้นต่ำ {formatNumber(ing.minStockQty)} {ing.unit}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-[#B45309] font-mono-num">
                      เหลือ {formatNumber(ing.stockQty)} {ing.unit}
                    </p>
                    <p className="text-xs text-[#B45309]">ต้องสั่งซื้อเพิ่ม</p>
                  </div>
                </div>
              ))}
              {lowProducts.slice(0, 5).map((prod) => (
                <div key={prod.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[#2C1E16]">{prod.name}</p>
                    <p className="text-xs text-[#6E5849]">
                      สินค้าพร้อมขาย · ขั้นต่ำ {formatNumber(prod.minStockQty)} ชิ้น
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-[#B45309] font-mono-num">
                      เหลือ {formatNumber(prod.stockQty)} ชิ้น
                    </p>
                    <p className="text-xs text-[#B45309]">ควรผลิตเพิ่ม</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Sales Summary */}
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#2C1E16]">รายการขายล่าสุด</h2>
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>ดูประวัติทั้งหมด</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {data.sales.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
              ยังไม่มีรายการขายในระบบ
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DC]">
              {data.sales.slice(0, 6).map((sale) => (
                <div key={sale.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#2C1E16] truncate">
                      {sale.receiptNo} · {sale.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}
                    </p>
                    <p className="text-xs text-[#6E5849]">
                      {sale.date} · {sale.paymentChannel} · พนักงาน: {sale.cashierName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-semibold font-mono-num ${
                        sale.status === 'voided'
                          ? 'line-through text-[#9A8473]'
                          : 'text-[#2C1E16]'
                      }`}
                    >
                      {formatTHB(sale.netTotal)}
                    </p>
                    <p
                      className={`text-xs ${
                        sale.status === 'voided' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {sale.status === 'voided' ? 'ยกเลิกบิลแล้ว' : 'สำเร็จ'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
