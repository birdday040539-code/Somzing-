import React, {useMemo, useState} from 'react';
import {FileSpreadsheet, Printer} from 'lucide-react';
import type {BakeryData, ProductCategory} from '../types/bakery.ts';
import {EXPENSE_CATEGORIES, PRODUCT_CATEGORIES} from '../types/bakery.ts';
import {
  computeAccountingSummary,
  isInventoryPurchaseCategory,
  round2,
} from '../utils/accounting.ts';
import {exportSheetsToExcel} from '../utils/exportExcel.ts';
import {
  addDaysBangkokISO,
  formatNumber,
  formatTHB,
  formatThaiDateTime,
  getMonthStartISO,
  getTodayISO,
} from '../utils/format.ts';

interface ReportsViewProps {
  data: BakeryData;
}

type ReportType =
  | 'daily_sales'
  | 'monthly_sales'
  | 'gross_profit'
  | 'net_profit'
  | 'production_cost'
  | 'expense_by_category'
  | 'best_sellers'
  | 'inventory_stock';

const REPORT_OPTIONS: Array<{id: ReportType; label: string}> = [
  {id: 'daily_sales', label: '1. ยอดขายรายวัน'},
  {id: 'monthly_sales', label: '2. ยอดขายรายเดือน'},
  {id: 'gross_profit', label: '3. กำไรขั้นต้น'},
  {id: 'net_profit', label: '4. กำไรสุทธิ'},
  {id: 'production_cost', label: '5. ต้นทุนการผลิต'},
  {id: 'expense_by_category', label: '6. รายจ่ายแยกประเภท'},
  {id: 'best_sellers', label: '7. สินค้าขายดี'},
  {id: 'inventory_stock', label: '8. สินค้าคงเหลือ'},
];

export const ReportsView: React.FC<ReportsViewProps> = ({data}) => {
  const today = getTodayISO();
  const [reportType, setReportType] = useState<ReportType>('daily_sales');
  const [startDate, setStartDate] = useState(getMonthStartISO());
  const [endDate, setEndDate] = useState(today);

  const inRange = (d: string) => {
    if (startDate && d < startDate) return false;
    if (endDate && d > endDate) return false;
    return true;
  };

  const summary = useMemo(
    () => computeAccountingSummary(data, startDate, endDate),
    [data, startDate, endDate]
  );

  // 1. Daily Sales
  const dailySalesRows = useMemo(() => {
    const map = new Map<
      string,
      {date: string; orders: number; units: number; gross: number; discount: number; net: number; cogs: number}
    >();
    for (const s of data.sales) {
      if (s.status !== 'completed' || !inRange(s.date)) continue;
      const cur = map.get(s.date) ?? {
        date: s.date,
        orders: 0,
        units: 0,
        gross: 0,
        discount: 0,
        net: 0,
        cogs: 0,
      };
      cur.orders += 1;
      cur.units += s.items.reduce((sum, i) => sum + i.quantity, 0);
      cur.gross = round2(cur.gross + s.grossTotal);
      cur.discount = round2(cur.discount + s.discount);
      cur.net = round2(cur.net + s.netTotal);
      cur.cogs = round2(cur.cogs + s.totalCost);
      map.set(s.date, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [data.sales, startDate, endDate]);

  // 2. Monthly Sales
  const monthlySalesRows = useMemo(() => {
    const map = new Map<
      string,
      {month: string; orders: number; units: number; gross: number; discount: number; net: number; cogs: number}
    >();
    for (const s of data.sales) {
      if (s.status !== 'completed' || !inRange(s.date)) continue;
      const ym = s.date.slice(0, 7);
      const cur = map.get(ym) ?? {
        month: ym,
        orders: 0,
        units: 0,
        gross: 0,
        discount: 0,
        net: 0,
        cogs: 0,
      };
      cur.orders += 1;
      cur.units += s.items.reduce((sum, i) => sum + i.quantity, 0);
      cur.gross = round2(cur.gross + s.grossTotal);
      cur.discount = round2(cur.discount + s.discount);
      cur.net = round2(cur.net + s.netTotal);
      cur.cogs = round2(cur.cogs + s.totalCost);
      map.set(ym, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [data.sales, startDate, endDate]);

  // 5. Production Cost Report
  const productionRows = useMemo(() => {
    return data.productions.filter((p) => inRange(p.date));
  }, [data.productions, startDate, endDate]);

  // 6. Expenses by Category
  const expenseCategoryRows = useMemo(() => {
    const rangeExpenses = data.transactions.filter(
      (t) => !t.voided && t.type === 'expense' && inRange(t.date)
    );
    return EXPENSE_CATEGORIES.map((cat) => {
      const catTx = rangeExpenses.filter((t) => t.category === cat);
      const total = round2(catTx.reduce((s, t) => s + t.amount, 0));
      return {
        category: cat,
        count: catTx.length,
        total,
        isInventoryPurchase: isInventoryPurchaseCategory(cat),
      };
    });
  }, [data.transactions, startDate, endDate]);

  // 7. Best Sellers (with category & flavor/variant breakdown)
  const bestSellerRows = useMemo(() => {
    const prodMap = new Map(data.products.map((p) => [p.id, p]));
    const map = new Map<
      string,
      {
        productId: string;
        sku: string;
        name: string;
        category: ProductCategory;
        flavorOrVariant: string;
        units: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >();
    for (const s of data.sales) {
      if (s.status !== 'completed' || !inRange(s.date)) continue;
      for (const item of s.items) {
        const prod = prodMap.get(item.productId);
        const rawCat = item.category || prod?.category;
        const category: ProductCategory =
          rawCat && PRODUCT_CATEGORIES.includes(rawCat)
            ? rawCat
            : item.name.includes('วาฟเฟิล')
              ? 'วาฟเฟิล'
              : item.name.includes('บราวนี่')
                ? 'บราวนี่'
                : 'เค้ก';
        const cur = map.get(item.productId) ?? {
          productId: item.productId,
          sku: item.sku,
          name: item.name,
          category,
          flavorOrVariant: item.flavorOrVariant || prod?.flavorOrVariant || '',
          units: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        cur.units += item.quantity;
        cur.revenue = round2(cur.revenue + item.lineTotal);
        cur.cost = round2(cur.cost + item.lineCost);
        cur.profit = round2(cur.revenue - cur.cost);
        map.set(item.productId, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.units - a.units);
  }, [data.sales, data.products, startDate, endDate]);

  const waffleComparisonRows = useMemo(
    () => bestSellerRows.filter((b) => b.category === 'วาฟเฟิล'),
    [bestSellerRows]
  );

  const cakeBrownieComparisonRows = useMemo(
    () =>
      bestSellerRows.filter(
        (b) => b.category === 'เค้ก' || b.category === 'บราวนี่'
      ),
    [bestSellerRows]
  );

  const applyPreset = (preset: 'today' | '7d' | 'month' | 'all') => {
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
    } else if (preset === '7d') {
      setStartDate(addDaysBangkokISO(today, -6));
      setEndDate(today);
    } else if (preset === 'month') {
      setStartDate(getMonthStartISO());
      setEndDate(today);
    } else {
      setStartDate('');
      setEndDate('');
    }
  };

  const handleExportExcel = () => {
    exportSheetsToExcel(`somxing-report-${today}.xlsx`, [
      {
        sheetName: 'สรุปกำไรขาดทุน',
        rows: [
          {'รายการ': 'ยอดขายรวม (Gross Sales)', 'จำนวนเงิน (บาท)': summary.grossSales},
          {'รายการ': 'หัก ส่วนลด', 'จำนวนเงิน (บาท)': summary.discounts},
          {'รายการ': 'ยอดขายสุทธิ (Net Sales)', 'จำนวนเงิน (บาท)': summary.netSales},
          {'รายการ': 'หัก ต้นทุนสินค้าที่ขาย (COGS)', 'จำนวนเงิน (บาท)': summary.cogs},
          {'รายการ': 'กำไรขั้นต้น (Gross Profit)', 'จำนวนเงิน (บาท)': summary.grossProfit},
          {'รายการ': 'บวก รายได้อื่น / ออเดอร์พิเศษ', 'จำนวนเงิน (บาท)': summary.otherIncome},
          {'รายการ': 'หัก ค่าใช้จ่ายดำเนินงาน', 'จำนวนเงิน (บาท)': summary.operatingExpenses},
          {'รายการ': 'กำไรสุทธิ (Net Profit)', 'จำนวนเงิน (บาท)': summary.netProfit},
          {'รายการ': 'ซื้อวัตถุดิบและบรรจุภัณฑ์ (สต็อก)', 'จำนวนเงิน (บาท)': summary.inventoryPurchases},
          {'รายการ': 'เงินสดคงเหลือสุทธิ', 'จำนวนเงิน (บาท)': summary.cashBalance},
        ],
      },
      {
        sheetName: 'ยอดขายรายวัน',
        rows: dailySalesRows.map((r) => ({
          'วันที่': r.date,
          'จำนวนบิล': r.orders,
          'จำนวนชิ้น': r.units,
          'ยอดขายรวม': r.gross,
          'ส่วนลด': r.discount,
          'ยอดขายสุทธิ': r.net,
          'ต้นทุนขาย': r.cogs,
          'กำไรขั้นต้น': round2(r.net - r.cogs),
        })),
      },
      {
        sheetName: 'ยอดขายรายเดือน',
        rows: monthlySalesRows.map((r) => ({
          'เดือน': r.month,
          'จำนวนบิล': r.orders,
          'จำนวนชิ้น': r.units,
          'ยอดขายสุทธิ': r.net,
          'ต้นทุนขาย': r.cogs,
          'กำไรขั้นต้น': round2(r.net - r.cogs),
        })),
      },
      {
        sheetName: 'ต้นทุนการผลิต',
        rows: productionRows.map((p) => ({
          'วันที่': p.date,
          'ล็อต': p.lotNumber,
          'สินค้า': p.productName,
          'จำนวนผลิต': p.producedQty,
          'เสีย/ชำรุด': p.damagedQty,
          'พร้อมขาย': p.goodQty,
          'ต้นทุนรวมต่อรอบ': p.batchCost,
          'ต้นทุนต่อชิ้น': p.unitCost,
        })),
      },
      {
        sheetName: 'รายจ่ายแยกประเภท',
        rows: expenseCategoryRows.map((e) => ({
          'หมวดหมู่': e.category,
          'ประเภทบัญชี': e.isInventoryPurchase ? 'ต้นทุนสต็อก (ไม่หักซ้ำ COGS)' : 'ค่าใช้จ่ายดำเนินงาน',
          'จำนวนรายการ': e.count,
          'จำนวนเงิน (บาท)': e.total,
        })),
      },
      {
        sheetName: 'สินค้าขายดี',
        rows: bestSellerRows.map((b, idx) => ({
          'อันดับ': idx + 1,
          'หมวดหมู่': b.category,
          'รหัส': b.sku,
          'ชื่อสินค้า': b.name,
          'รสชาติ/ไส้': b.flavorOrVariant || '-',
          'จำนวนขาย (ชิ้น)': b.units,
          'ยอดขาย (บาท)': b.revenue,
          'ต้นทุน (บาท)': b.cost,
          'กำไรขั้นต้น (บาท)': b.profit,
        })),
      },
      {
        sheetName: 'เปรียบเทียบวาฟเฟิลแต่ละไส้',
        rows: waffleComparisonRows.map((b, idx) => ({
          'อันดับ': idx + 1,
          'สินค้า': b.name,
          'ไส้/หน้า': b.flavorOrVariant || '-',
          'จำนวนขาย (ชิ้น)': b.units,
          'ยอดขาย': b.revenue,
          'ต้นทุนรวม': b.cost,
          'ต้นทุนเฉลี่ย/ชิ้น': b.units > 0 ? round2(b.cost / b.units) : 0,
          'กำไรรวม': b.profit,
        })),
      },
      {
        sheetName: 'เปรียบเทียบเค้กและบราวนี่',
        rows: cakeBrownieComparisonRows.map((b, idx) => ({
          'อันดับ': idx + 1,
          'หมวดหมู่': b.category,
          'ชื่อสินค้า': b.name,
          'รสชาติ/สูตร': b.flavorOrVariant || '-',
          'จำนวนขาย (ชิ้น)': b.units,
          'ยอดขาย': b.revenue,
          'ต้นทุนรวม': b.cost,
          'กำไรรวม': b.profit,
        })),
      },
      {
        sheetName: 'สินค้าคงเหลือ',
        rows: data.products.map((p) => ({
          'รหัส': p.sku,
          'สินค้า': p.name,
          'คงเหลือ (ชิ้น)': p.stockQty,
          'ต้นทุนต่อชิ้น': p.totalCostPerUnit,
          'มูลค่าคงเหลือ': round2(p.stockQty * p.totalCostPerUnit),
        })),
      },
      {
        sheetName: 'วัตถุดิบคงเหลือ',
        rows: data.ingredients.map((i) => ({
          'รหัส': i.code,
          'วัตถุดิบ': i.name,
          'คงเหลือ': i.stockQty,
          'หน่วย': i.unit,
          'ต้นทุนต่อหน่วย': i.unitCost,
          'มูลค่าคงเหลือ': round2(i.stockQty * i.unitCost),
        })),
      },
    ]);
  };

  const activeTitle =
    REPORT_OPTIONS.find((r) => r.id === reportType)?.label || 'รายงาน';

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#2C1E16]">รายงานและส่งออกข้อมูล</h1>
          <p className="text-sm text-[#6E5849]">
            เลือกช่วงวันที่เพื่อตรวจสอบรายงานการขาย กำไร ต้นทุน สต็อก และส่งออก Excel / PDF
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-tour="reports-export-excel"
            onClick={handleExportExcel}
            className="px-4 py-2 bg-[#15803D] hover:bg-[#166534] text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>ส่งออก Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            data-tour="reports-export-pdf"
            onClick={() => window.print()}
            className="px-4 py-2 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-medium rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์ / ส่งออก PDF</span>
          </button>
        </div>
      </div>

      {/* Filters & Report Selector */}
      <div className="bg-white border border-[#E7DFD3] rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-[#6E5849] mb-1">
                ตั้งแต่วันที่
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#6E5849] mb-1">
                ถึงวันที่
              </label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {id: 'today', label: 'วันนี้'},
                {id: '7d', label: '7 วันล่าสุด'},
                {id: 'month', label: 'เดือนนี้'},
                {id: 'all', label: 'ทั้งหมด'},
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                className="px-3 py-1.5 text-xs font-medium bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div data-tour="reports-tabs" className="flex flex-wrap gap-1.5 pt-3 border-t border-[#EFE8DC]">
          {REPORT_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportType(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                reportType === opt.id
                  ? 'bg-[#EA580C] text-white'
                  : 'bg-[#FAF7F2] text-[#6E5849] hover:text-[#2C1E16] border border-[#E0D5C5]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Printable Report Content */}
      <div className="bg-white border border-[#E7DFD3] rounded-xl p-6 print-container space-y-6">
        <div className="border-b border-[#EFE8DC] pb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs text-[#6E5849]">{data.settings.storeName}</p>
            <h2 className="text-lg font-bold text-[#2C1E16]">{activeTitle}</h2>
          </div>
          <div className="text-left sm:text-right text-xs text-[#6E5849] tabular-nums space-y-0.5">
            <p>
              ช่วงวันที่: {startDate || 'เริ่มต้น'} ถึง {endDate || 'ปัจจุบัน'}
            </p>
            <p>เวลาพิมพ์ (Asia/Bangkok): {formatThaiDateTime(new Date().toISOString())}</p>
          </div>
        </div>

        {/* 1. Daily Sales */}
        {reportType === 'daily_sales' && (
          <div className="overflow-x-auto">
            {dailySalesRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6E5849]">ไม่มีข้อมูลยอดขายในช่วงวันที่เลือก</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left">วันที่</th>
                    <th className="py-3 px-4 text-right">บิล</th>
                    <th className="py-3 px-4 text-right">จำนวนชิ้น</th>
                    <th className="py-3 px-4 text-right">ยอดขายรวม</th>
                    <th className="py-3 px-4 text-right">ส่วนลด</th>
                    <th className="py-3 px-4 text-right">ยอดขายสุทธิ</th>
                    <th className="py-3 px-4 text-right">ต้นทุนขาย</th>
                    <th className="py-3 px-4 text-right">กำไรขั้นต้น</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {dailySalesRows.map((r) => (
                    <tr key={r.date}>
                      <td className="py-2.5 px-4 tabular-nums">{r.date}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{r.orders}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatNumber(r.units)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatTHB(r.gross)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatTHB(r.discount)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatTHB(r.net)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatTHB(r.cogs)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#15803D]">
                        {formatTHB(r.net - r.cogs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 2. Monthly Sales */}
        {reportType === 'monthly_sales' && (
          <div className="overflow-x-auto">
            {monthlySalesRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6E5849]">ไม่มีข้อมูลยอดขายรายเดือนในช่วงที่เลือก</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left">เดือน</th>
                    <th className="py-3 px-4 text-right">บิล</th>
                    <th className="py-3 px-4 text-right">จำนวนชิ้น</th>
                    <th className="py-3 px-4 text-right">ยอดขายสุทธิ</th>
                    <th className="py-3 px-4 text-right">ต้นทุนขาย</th>
                    <th className="py-3 px-4 text-right">กำไรขั้นต้น</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {monthlySalesRows.map((r) => (
                    <tr key={r.month}>
                      <td className="py-2.5 px-4 font-mono-num">{r.month}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{r.orders}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatNumber(r.units)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold">{formatTHB(r.net)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatTHB(r.cogs)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#15803D]">
                        {formatTHB(r.net - r.cogs)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 3. Gross Profit */}
        {reportType === 'gross_profit' && (
          <div className="max-w-xl space-y-3 text-sm">
            <div className="flex justify-between py-2 border-b border-[#EFE8DC]">
              <span>ยอดขายรวม (Gross Sales)</span>
              <span className="font-mono-num">{formatTHB(summary.grossSales)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#EFE8DC] text-[#B91C1C]">
              <span>หัก ส่วนลด</span>
              <span className="font-mono-num">-{formatTHB(summary.discounts)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#EFE8DC] font-semibold">
              <span>ยอดขายสุทธิ (Net Sales)</span>
              <span className="font-mono-num">{formatTHB(summary.netSales)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#EFE8DC] text-[#B91C1C]">
              <span>หัก ต้นทุนสินค้าที่ขาย (จำนวนขาย × ต้นทุนต่อชิ้น)</span>
              <span className="font-mono-num">-{formatTHB(summary.cogs)}</span>
            </div>
            <div className="flex justify-between py-3 bg-[#FAF7F2] px-4 rounded-xl font-bold text-base">
              <span>กำไรขั้นต้น (Gross Profit)</span>
              <span
                className={`font-mono-num ${
                  summary.grossProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatTHB(summary.grossProfit)} ({formatNumber(summary.grossMarginPct)}%)
              </span>
            </div>
          </div>
        )}

        {/* 4. Net Profit */}
        {reportType === 'net_profit' && (
          <div className="max-w-xl space-y-3 text-sm">
            <div className="flex justify-between py-2 border-b border-[#EFE8DC]">
              <span>กำไรขั้นต้น (ยอดขายสุทธิ − ต้นทุนสินค้าที่ขาย)</span>
              <span className="font-mono-num font-semibold">{formatTHB(summary.grossProfit)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#EFE8DC] text-[#15803D]">
              <span>บวก รายได้จากออเดอร์พิเศษและรายได้อื่น ๆ</span>
              <span className="font-mono-num">+{formatTHB(summary.otherIncome)}</span>
            </div>
            <div className="flex justify-between py-2 border-b border-[#EFE8DC] text-[#B91C1C]">
              <span>หัก ค่าใช้จ่ายดำเนินงาน (ไม่รวมการซื้อวัตถุดิบสต็อก)</span>
              <span className="font-mono-num">-{formatTHB(summary.operatingExpenses)}</span>
            </div>
            <div className="flex justify-between py-3 bg-[#FAF7F2] px-4 rounded-xl font-bold text-base">
              <span>กำไรสุทธิ (Net Profit)</span>
              <span
                className={`font-mono-num ${
                  summary.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatTHB(summary.netProfit)}
              </span>
            </div>
            <div className="pt-3 text-xs text-[#6E5849] space-y-1">
              <p>
                หมายเหตุทางบัญชี: ยอดซื้อวัตถุดิบและบรรจุภัณฑ์ในช่วงนี้ ({formatTHB(summary.inventoryPurchases)})
                ถูกบันทึกเป็นสินทรัพย์สต็อกและสะท้อนในต้นทุนขาย (COGS) แล้ว จึงไม่นำมาหักซ้ำในกำไรสุทธิ
              </p>
              <p className="font-medium text-[#2C1E16]">
                เงินสดคงเหลือสุทธิ ณ วันสิ้นงวด: {formatTHB(summary.cashBalance)}
              </p>
            </div>
          </div>
        )}

        {/* 5. Production Cost */}
        {reportType === 'production_cost' && (
          <div className="overflow-x-auto">
            {productionRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6E5849]">ไม่มีข้อมูลการผลิตในช่วงวันที่เลือก</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left">วันที่</th>
                    <th className="py-3 px-4 text-left">ล็อต</th>
                    <th className="py-3 px-4 text-left">สินค้า</th>
                    <th className="py-3 px-4 text-right">ผลิต</th>
                    <th className="py-3 px-4 text-right">เสีย</th>
                    <th className="py-3 px-4 text-right">พร้อมขาย</th>
                    <th className="py-3 px-4 text-right">ต้นทุนรวม/รอบ</th>
                    <th className="py-3 px-4 text-right">ต้นทุน/ชิ้น</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {productionRows.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4 tabular-nums">{p.date}</td>
                      <td className="py-2.5 px-4 font-mono-num">{p.lotNumber}</td>
                      <td className="py-2.5 px-4">{p.productName}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{p.producedQty}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-[#B91C1C]">{p.damagedQty}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#15803D]">{p.goodQty}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatTHB(p.batchCost)}</td>
                      <td className="py-2.5 px-4 text-right font-mono-num">{formatTHB(p.unitCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* 6. Expenses by Category */}
        {reportType === 'expense_by_category' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                <tr>
                  <th className="py-3 px-4 text-left">หมวดหมู่รายจ่าย</th>
                  <th className="py-3 px-4 text-left">ประเภททางบัญชี</th>
                  <th className="py-3 px-4 text-right">จำนวนรายการ</th>
                  <th className="py-3 px-4 text-right">ยอดรวม (บาท)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DC]">
                {expenseCategoryRows.map((row) => (
                  <tr key={row.category}>
                    <td className="py-2.5 px-4 font-medium">{row.category}</td>
                    <td className="py-2.5 px-4 text-xs text-[#6E5849]">
                      {row.isInventoryPurchase
                        ? 'ซื้อสต็อก (ไม่หักซ้ำกับ COGS)'
                        : 'ค่าใช้จ่ายดำเนินงาน (หักกำไรสุทธิ)'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{row.count}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                      {formatTHB(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* 7. Best Sellers & Flavor Comparison */}
        {reportType === 'best_sellers' && (
          <div className="space-y-6">
            {bestSellerRows.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#6E5849]">ไม่มีข้อมูลการขายในช่วงวันที่เลือก</p>
            ) : (
              <>
                {/* #1 Best-Selling Highlight */}
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <p className="text-xs font-bold text-[#9A3412]">
                      สินค้าขายดีอันดับ 1 ในช่วงที่เลือก
                    </p>
                    <h3 className="text-xl font-bold text-[#2C1E16] mt-1">
                      {bestSellerRows[0].name}
                      {bestSellerRows[0].flavorOrVariant
                        ? ` (${bestSellerRows[0].flavorOrVariant})`
                        : ''}
                    </h3>
                    <p className="text-xs text-[#6E5849] mt-0.5">
                      หมวด {bestSellerRows[0].category} · รหัส {bestSellerRows[0].sku}
                    </p>
                  </div>
                  <div className="grid grid-cols-3 gap-4 text-right">
                    <div>
                      <p className="text-xs text-[#6E5849]">ขายได้</p>
                      <p className="text-lg font-extrabold font-mono-num text-[#EA580C]">
                        {formatNumber(bestSellerRows[0].units)} ชิ้น
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6E5849]">ยอดขาย</p>
                      <p className="text-lg font-bold font-mono-num text-[#2C1E16]">
                        {formatTHB(bestSellerRows[0].revenue)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#6E5849]">กำไรขั้นต้น</p>
                      <p className="text-lg font-bold font-mono-num text-[#15803D]">
                        {formatTHB(bestSellerRows[0].profit)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* All Products Ranking Table */}
                <div className="overflow-x-auto">
                  <h3 className="text-sm font-bold text-[#2C1E16] mb-2">
                    จัดอันดับยอดขาย ต้นทุน และกำไรทุกเมนู
                  </h3>
                  <table className="w-full text-sm">
                    <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                      <tr>
                        <th className="py-3 px-4 text-left">อันดับ</th>
                        <th className="py-3 px-4 text-left">หมวด</th>
                        <th className="py-3 px-4 text-left">ชื่อขนม / รสชาติ</th>
                        <th className="py-3 px-4 text-right">จำนวนขาย</th>
                        <th className="py-3 px-4 text-right">ยอดขายรวม</th>
                        <th className="py-3 px-4 text-right">ต้นทุนขาย</th>
                        <th className="py-3 px-4 text-right">กำไรขั้นต้น</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFE8DC]">
                      {bestSellerRows.map((b, idx) => (
                        <tr key={b.productId}>
                          <td className="py-2.5 px-4 font-mono-num font-bold text-[#EA580C]">
                            #{idx + 1}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#6E5849]">{b.category}</td>
                          <td className="py-2.5 px-4 font-medium">
                            {b.name}
                            {b.flavorOrVariant && (
                              <span className="ml-1.5 text-xs text-[#EA580C]">
                                · {b.flavorOrVariant}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                            {formatNumber(b.units)} ชิ้น
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num">
                            {formatTHB(b.revenue)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num">
                            {formatTHB(b.cost)}
                          </td>
                          <td className="py-2.5 px-4 text-right font-mono-num font-semibold text-[#15803D]">
                            {formatTHB(b.profit)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Comparison Grid: Waffles vs Cakes & Brownies */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t border-[#EFE8DC]">
                  <div>
                    <h3 className="text-sm font-bold text-[#2C1E16] mb-2">
                      เปรียบเทียบวาฟเฟิลแต่ละหน้าและไส้
                    </h3>
                    {waffleComparisonRows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl">
                        ยังไม่มียอดขายหมวดวาฟเฟิลในช่วงวันที่เลือก
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-[#EFE8DC] rounded-xl">
                        <table className="w-full text-xs sm:text-sm">
                          <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                            <tr>
                              <th className="py-2.5 px-3 text-left">ไส้ / หน้า</th>
                              <th className="py-2.5 px-3 text-right">ขาย (ชิ้น)</th>
                              <th className="py-2.5 px-3 text-right">ยอดขาย</th>
                              <th className="py-2.5 px-3 text-right">ต้นทุนรวม</th>
                              <th className="py-2.5 px-3 text-right">กำไร</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFE8DC]">
                            {waffleComparisonRows.map((w) => (
                              <tr key={w.productId}>
                                <td className="py-2 px-3 font-medium">
                                  {w.flavorOrVariant || w.name}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                  {formatNumber(w.units)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num">
                                  {formatTHB(w.revenue)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num text-[#6E5849]">
                                  {formatTHB(w.cost)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num font-semibold text-[#15803D]">
                                  {formatTHB(w.profit)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-[#2C1E16] mb-2">
                      เปรียบเทียบเค้กและบราวนี่แต่ละชนิด
                    </h3>
                    {cakeBrownieComparisonRows.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl">
                        ยังไม่มียอดขายหมวดเค้กและบราวนี่ในช่วงวันที่เลือก
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-[#EFE8DC] rounded-xl">
                        <table className="w-full text-xs sm:text-sm">
                          <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                            <tr>
                              <th className="py-2.5 px-3 text-left">ชนิด / รสชาติ</th>
                              <th className="py-2.5 px-3 text-left">หมวด</th>
                              <th className="py-2.5 px-3 text-right">ขาย (ชิ้น)</th>
                              <th className="py-2.5 px-3 text-right">ยอดขาย</th>
                              <th className="py-2.5 px-3 text-right">กำไร</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EFE8DC]">
                            {cakeBrownieComparisonRows.map((cb) => (
                              <tr key={cb.productId}>
                                <td className="py-2 px-3 font-medium">
                                  {cb.name}
                                  {cb.flavorOrVariant ? ` (${cb.flavorOrVariant})` : ''}
                                </td>
                                <td className="py-2 px-3 text-xs text-[#6E5849]">
                                  {cb.category}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num font-semibold">
                                  {formatNumber(cb.units)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num">
                                  {formatTHB(cb.revenue)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono-num font-semibold text-[#15803D]">
                                  {formatTHB(cb.profit)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* 8. Inventory Valuation */}
        {reportType === 'inventory_stock' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-sm font-bold text-[#2C1E16] mb-2">
                สินค้าพร้อมขายคงเหลือ (มูลค่าทุนรวม{' '}
                {formatTHB(
                  data.products.reduce((s, p) => s + p.stockQty * p.totalCostPerUnit, 0)
                )}
                )
              </h3>
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-2.5 px-4 text-left">รหัส</th>
                    <th className="py-2.5 px-4 text-left">ชื่อสินค้า</th>
                    <th className="py-2.5 px-4 text-right">คงเหลือ</th>
                    <th className="py-2.5 px-4 text-right">ต้นทุน/ชิ้น</th>
                    <th className="py-2.5 px-4 text-right">มูลค่าคงเหลือ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {data.products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 px-4 font-mono-num text-xs">{p.sku}</td>
                      <td className="py-2 px-4">{p.name}</td>
                      <td className="py-2 px-4 text-right font-mono-num">
                        {formatNumber(p.stockQty)} ชิ้น
                      </td>
                      <td className="py-2 px-4 text-right font-mono-num">
                        {formatTHB(p.totalCostPerUnit)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono-num font-semibold">
                        {formatTHB(p.stockQty * p.totalCostPerUnit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <h3 className="text-sm font-bold text-[#2C1E16] mb-2">
                วัตถุดิบคงเหลือ (มูลค่าทุนรวม{' '}
                {formatTHB(
                  data.ingredients.reduce((s, i) => s + i.stockQty * i.unitCost, 0)
                )}
                )
              </h3>
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-2.5 px-4 text-left">รหัส</th>
                    <th className="py-2.5 px-4 text-left">วัตถุดิบ</th>
                    <th className="py-2.5 px-4 text-right">คงเหลือ</th>
                    <th className="py-2.5 px-4 text-right">ต้นทุน/หน่วย</th>
                    <th className="py-2.5 px-4 text-right">มูลค่าคงเหลือ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {data.ingredients.map((i) => (
                    <tr key={i.id}>
                      <td className="py-2 px-4 font-mono-num text-xs">{i.code}</td>
                      <td className="py-2 px-4">{i.name}</td>
                      <td className="py-2 px-4 text-right font-mono-num">
                        {formatNumber(i.stockQty)} {i.unit}
                      </td>
                      <td className="py-2 px-4 text-right font-mono-num">
                        {formatTHB(i.unitCost)}
                      </td>
                      <td className="py-2 px-4 text-right font-mono-num font-semibold">
                        {formatTHB(i.stockQty * i.unitCost)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
