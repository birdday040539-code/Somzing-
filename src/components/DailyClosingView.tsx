import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  ClipboardCheck,
  Printer,
  QrCode,
  Receipt,
} from 'lucide-react';
import type {BakeryData, PaymentChannel} from '../types/bakery.ts';
import {computeAccountingSummary, round2} from '../utils/accounting.ts';
import {api} from '../utils/api.ts';
import {
  addDaysBangkokISO,
  formatExactTHB,
  formatNumber,
  formatTHB,
  formatThaiDate,
  formatThaiDateTime,
  getTodayISO,
} from '../utils/format.ts';

interface DailyClosingViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

export const DailyClosingView: React.FC<DailyClosingViewProps> = ({
  data,
  onDataChange,
}) => {
  const today = getTodayISO();
  const [selectedDate, setSelectedDate] = useState(today);
  const [billFilter, setBillFilter] = useState<'all' | PaymentChannel>('all');
  const [countedCashStr, setCountedCashStr] = useState('');
  const [countedTransferStr, setCountedTransferStr] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const dayMetrics = useMemo(() => {
    const dayBatches = data.productions.filter((b) => b.date === selectedDate);
    const producedUnits = dayBatches.reduce((s, b) => s + b.producedQty, 0);
    const batchDamagedUnits = dayBatches.reduce((s, b) => s + b.damagedQty, 0);

    const spoilageMovUnits = data.stockMovements
      .filter(
        (m) =>
          m.targetType === 'product' &&
          m.movementType === 'หมดอายุ/เสีย' &&
          m.date === selectedDate
      )
      .reduce((s, m) => s + Math.abs(m.quantityDelta), 0);

    const spoiledUnits = batchDamagedUnits + spoilageMovUnits;

    const completedSales = data.sales.filter(
      (s) => s.status === 'completed' && s.date === selectedDate
    );

    let soldUnits = 0;
    let normalPriceUnits = 0;
    let discountedUnits = 0;
    let cashSales = 0;
    let transferSales = 0;
    let otherChannelSales = 0;
    let grossSales = 0;
    let discounts = 0;
    let netSales = 0;
    let cogs = 0;

    for (const s of completedSales) {
      grossSales = round2(grossSales + s.grossTotal);
      discounts = round2(discounts + s.discount);
      netSales = round2(netSales + s.netTotal);
      cogs = round2(cogs + s.totalCost);

      if (s.paymentChannel === 'เงินสด') cashSales = round2(cashSales + s.netTotal);
      else if (s.paymentChannel === 'โอน')
        transferSales = round2(transferSales + s.netTotal);
      else otherChannelSales = round2(otherChannelSales + s.netTotal);

      const hasBillDiscount = (s.billDiscount ?? 0) > 0;
      for (const it of s.items) {
        soldUnits += it.quantity;
        const isItemDiscounted =
          Boolean(it.isClearance) || (it.itemDiscount ?? 0) > 0 || hasBillDiscount;
        if (isItemDiscounted) discountedUnits += it.quantity;
        else normalPriceUnits += it.quantity;
      }
    }

    const summary = computeAccountingSummary(data, selectedDate, selectedDate);
    const remainingStockUnits = data.products.reduce((s, p) => s + p.stockQty, 0);

    return {
      producedUnits,
      soldUnits,
      normalPriceUnits,
      discountedUnits,
      remainingStockUnits,
      spoiledUnits,
      cashSales,
      transferSales,
      otherChannelSales,
      grossSales,
      discounts,
      netSales,
      cogs,
      operatingExpenses: summary.operatingExpenses,
      grossProfit: summary.grossProfit,
      netProfit: summary.netProfit,
      completedSales,
    };
  }, [data, selectedDate]);

  const savedClosing = useMemo(
    () => data.dailyClosings.find((c) => c.date === selectedDate) || null,
    [data.dailyClosings, selectedDate]
  );

  useEffect(() => {
    if (savedClosing) {
      setCountedCashStr(String(savedClosing.countedCashAmount));
      setCountedTransferStr(String(savedClosing.countedTransferAmount));
      setNote(savedClosing.note || '');
    } else {
      setCountedCashStr(String(dayMetrics.cashSales));
      setCountedTransferStr(String(dayMetrics.transferSales));
      setNote('');
    }
  }, [savedClosing, selectedDate, dayMetrics.cashSales, dayMetrics.transferSales]);

  const countedCash =
    countedCashStr === '' ? dayMetrics.cashSales : Number(countedCashStr) || 0;
  const countedTransfer =
    countedTransferStr === ''
      ? dayMetrics.transferSales
      : Number(countedTransferStr) || 0;
  const cashVariance = round2(countedCash - dayMetrics.cashSales);
  const transferVariance = round2(countedTransfer - dayMetrics.transferSales);

  const filteredBills = useMemo(() => {
    if (billFilter === 'all') return dayMetrics.completedSales;
    return dayMetrics.completedSales.filter((s) => s.paymentChannel === billFilter);
  }, [dayMetrics.completedSales, billFilter]);

  const handleSaveClosing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.saveDailyClosing({
        date: selectedDate,
        producedUnits: dayMetrics.producedUnits,
        soldUnits: dayMetrics.soldUnits,
        normalPriceUnits: dayMetrics.normalPriceUnits,
        discountedUnits: dayMetrics.discountedUnits,
        endingStockUnits: dayMetrics.remainingStockUnits,
        spoiledUnits: dayMetrics.spoiledUnits,
        expectedCashSales: dayMetrics.cashSales,
        expectedTransferSales: dayMetrics.transferSales,
        expectedOtherSales: dayMetrics.otherChannelSales,
        grossSales: dayMetrics.grossSales,
        discounts: dayMetrics.discounts,
        netSales: dayMetrics.netSales,
        cogs: dayMetrics.cogs,
        operatingExpenses: dayMetrics.operatingExpenses,
        grossProfit: dayMetrics.grossProfit,
        netProfit: dayMetrics.netProfit,
        countedCashAmount: countedCash,
        countedTransferAmount: countedTransfer,
        cashVariance,
        transferVariance,
        note: note.trim(),
      });
      onDataChange(updated);
      setSuccess(`บันทึกปิดยอดประจำวันที่ ${formatThaiDate(selectedDate)} เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกปิดยอดประจำวันได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#2C1E16]">ปิดยอดประจำวัน (Daily Closing)</h1>
          <p className="text-sm text-[#6E5849]">
            สรุปจำนวนผลิต ขายปกติ/ลดราคา คงเหลือ ของเสีย ต้นทุน กำไร และกระทบยอดเงินสด/เงินโอนกับบิลขายจริง
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedDate(today)}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              selectedDate === today
                ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                : 'bg-white text-[#2C1E16] border-[#E0D5C5]'
            }`}
          >
            วันนี้
          </button>
          <button
            type="button"
            onClick={() => setSelectedDate(addDaysBangkokISO(today, -1))}
            className={`px-3 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
              selectedDate === addDaysBangkokISO(today, -1)
                ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                : 'bg-white text-[#2C1E16] border-[#E0D5C5]'
            }`}
          >
            เมื่อวาน
          </button>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="px-3 py-1.5 bg-white border border-[#E0D5C5] rounded-lg text-sm"
          />
          <button
            type="button"
            onClick={() => window.print()}
            className="px-4 py-2 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>พิมพ์ใบปิดยอด / PDF</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm flex items-center gap-2 no-print">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-sm flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Closing Summary Sheet */}
      <div className="bg-white border border-[#E7DFD3] rounded-2xl p-6 space-y-6 print-container">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-[#EFE8DC]">
          <div>
            <p className="text-xs text-[#6E5849]">{data.settings.storeName}</p>
            <h2 className="text-lg font-bold text-[#2C1E16]">
              ใบสรุปปิดยอดประจำวันที่ {formatThaiDate(selectedDate)}
            </h2>
          </div>
          {savedClosing ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0FDF4] border border-[#BBF7D0] text-xs font-semibold text-[#15803D]">
              <ClipboardCheck className="w-4 h-4" />
              บันทึกปิดยอดแล้ว ({formatThaiDateTime(savedClosing.closedAt)} · โดย{' '}
              {savedClosing.closedBy})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFF7ED] border border-[#FED7AA] text-xs font-semibold text-[#9A3412]">
              ยังไม่บันทึกปิดยอดวันนี้ (แสดงยอดเรียลไทม์จากบิลและล็อต)
            </span>
          )}
        </div>

        {/* Unit Flow Strip (Produced / Sold / Normal vs Discounted / Remaining / Spoiled) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3.5">
            <p className="text-xs text-[#6E5849]">จำนวนผลิตวันนี้</p>
            <p className="text-xl font-bold font-mono-num text-[#2C1E16] mt-1">
              {formatNumber(dayMetrics.producedUnits)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3.5">
            <p className="text-xs text-[#6E5849]">จำนวนที่ขายได้</p>
            <p className="text-xl font-bold font-mono-num text-[#EA580C] mt-1">
              {formatNumber(dayMetrics.soldUnits)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3.5">
            <p className="text-xs text-[#6E5849]">ขายราคาปกติ</p>
            <p className="text-xl font-bold font-mono-num text-[#15803D] mt-1">
              {formatNumber(dayMetrics.normalPriceUnits)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3.5">
            <p className="text-xs text-[#6E5849]">ขายลดราคา / เคลียร์</p>
            <p className="text-xl font-bold font-mono-num text-[#B45309] mt-1">
              {formatNumber(dayMetrics.discountedUnits)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3.5">
            <p className="text-xs text-[#6E5849]">จำนวนคงเหลือพร้อมขาย</p>
            <p className="text-xl font-bold font-mono-num text-[#2C1E16] mt-1">
              {formatNumber(dayMetrics.remainingStockUnits)} ชิ้น
            </p>
          </div>
          <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-3.5">
            <p className="text-xs text-[#B91C1C]">จำนวนของเสีย/หมดอายุ</p>
            <p className="text-xl font-bold font-mono-num text-[#B91C1C] mt-1">
              {formatNumber(dayMetrics.spoiledUnits)} ชิ้น
            </p>
          </div>
        </div>

        {/* Financial Breakdown */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Revenue & Profit */}
          <div className="border border-[#EFE8DC] rounded-xl p-4 space-y-2.5 text-sm">
            <h3 className="font-bold text-[#2C1E16] pb-2 border-b border-[#EFE8DC]">
              สรุปยอดขาย ต้นทุน และกำไรประจำวัน
            </h3>
            <div className="flex justify-between">
              <span className="text-[#6E5849]">ยอดขายราคาเต็ม ({dayMetrics.completedSales.length} บิล)</span>
              <span className="font-mono-num">{formatExactTHB(dayMetrics.grossSales)}</span>
            </div>
            <div className="flex justify-between text-[#B91C1C]">
              <span>หัก ส่วนลดรวม</span>
              <span className="font-mono-num">-{formatExactTHB(dayMetrics.discounts)}</span>
            </div>
            <div className="flex justify-between font-semibold border-t border-[#EFE8DC] pt-2">
              <span>ยอดขายสุทธิ (Net Sales)</span>
              <span className="font-mono-num text-[#EA580C]">
                {formatExactTHB(dayMetrics.netSales)}
              </span>
            </div>
            <div className="flex justify-between text-[#6E5849]">
              <span>หัก ต้นทุนสินค้าที่ขาย (COGS)</span>
              <span className="font-mono-num">-{formatExactTHB(dayMetrics.cogs)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>กำไรขั้นต้น (Gross Profit)</span>
              <span
                className={`font-mono-num ${
                  dayMetrics.grossProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatExactTHB(dayMetrics.grossProfit)}
              </span>
            </div>
            <div className="flex justify-between text-[#6E5849]">
              <span>หัก ค่าใช้จ่ายดำเนินงานวันนี้</span>
              <span className="font-mono-num">
                -{formatExactTHB(dayMetrics.operatingExpenses)}
              </span>
            </div>
            <div className="flex justify-between font-bold text-base bg-[#FAF7F2] px-3 py-2.5 rounded-lg">
              <span>กำไรสุทธิ (Net Profit)</span>
              <span
                className={`font-mono-num ${
                  dayMetrics.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                }`}
              >
                {formatExactTHB(dayMetrics.netProfit)}
              </span>
            </div>
          </div>

          {/* Cash & Transfer Reconciliation Form */}
          <form
            onSubmit={handleSaveClosing}
            className="border border-[#EFE8DC] rounded-xl p-4 space-y-3 text-sm"
          >
            <h3 className="font-bold text-[#2C1E16] pb-2 border-b border-[#EFE8DC]">
              กระทบยอดเงินสดและเงินโอนประจำวัน
            </h3>

            <div className="grid grid-cols-3 gap-2 text-center bg-[#FAF7F2] rounded-xl p-3">
              <div>
                <p className="text-[11px] text-[#6E5849] flex items-center justify-center gap-1">
                  <Banknote className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>ยอดขายเงินสด</span>
                </p>
                <p className="text-base font-bold font-mono-num text-[#2C1E16] mt-0.5">
                  {formatExactTHB(dayMetrics.cashSales)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6E5849] flex items-center justify-center gap-1">
                  <QrCode className="w-3.5 h-3.5 text-[#003D6B]" />
                  <span>ยอดขายเงินโอน</span>
                </p>
                <p className="text-base font-bold font-mono-num text-[#2C1E16] mt-0.5">
                  {formatExactTHB(dayMetrics.transferSales)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#6E5849]">ช่องทางอื่น ๆ</p>
                <p className="text-base font-bold font-mono-num text-[#2C1E16] mt-0.5">
                  {formatExactTHB(dayMetrics.otherChannelSales)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  เงินสดที่นับได้จริง (บาท)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={countedCashStr}
                  onChange={(e) => setCountedCashStr(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg font-mono-num font-bold text-sm"
                />
                <p
                  className={`text-[11px] font-mono-num mt-1 ${
                    cashVariance === 0
                      ? 'text-[#15803D]'
                      : cashVariance > 0
                        ? 'text-[#B45309]'
                        : 'text-[#B91C1C]'
                  }`}
                >
                  {cashVariance === 0
                    ? 'ตรงกับยอดขายเงินสดในระบบพอดี'
                    : `ผลต่างเงินสด: ${cashVariance > 0 ? '+' : ''}${formatExactTHB(cashVariance)}`}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ยอดโอนเข้าบัญชีจริง (บาท)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={countedTransferStr}
                  onChange={(e) => setCountedTransferStr(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg font-mono-num font-bold text-sm"
                />
                <p
                  className={`text-[11px] font-mono-num mt-1 ${
                    transferVariance === 0
                      ? 'text-[#15803D]'
                      : transferVariance > 0
                        ? 'text-[#B45309]'
                        : 'text-[#B91C1C]'
                  }`}
                >
                  {transferVariance === 0
                    ? 'ตรงกับยอดขายเงินโอนในระบบพอดี'
                    : `ผลต่างเงินโอน: ${transferVariance > 0 ? '+' : ''}${formatExactTHB(
                        transferVariance
                      )}`}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                หมายเหตุการปิดยอดประจำวัน
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="เช่น ตรวจนับเงินในลิ้นชักและรายการสลิปครบถ้วน"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 px-4 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-semibold rounded-xl inline-flex items-center justify-center gap-2 cursor-pointer no-print"
            >
              <ClipboardCheck className="w-4 h-4" />
              <span>
                {saving
                  ? 'กำลังบันทึกปิดยอด...'
                  : savedClosing
                    ? 'อัปเดตบันทึกปิดยอดประจำวัน'
                    : 'บันทึกปิดยอดประจำวัน'}
              </span>
            </button>
          </form>
        </div>

        {/* Reconciliation Against Individual Real Sales Bills */}
        <div className="space-y-3 pt-2 border-t border-[#EFE8DC]">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h3 className="text-sm font-bold text-[#2C1E16] flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[#EA580C]" />
              <span>
                รายการบิลขายจริงสำหรับตรวจสอบยอด ({dayMetrics.completedSales.length} บิล)
              </span>
            </h3>
            <div className="flex items-center gap-1 p-1 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg self-start no-print">
              {(['all', 'เงินสด', 'โอน', 'อื่น ๆ'] as const).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setBillFilter(ch)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    billFilter === ch
                      ? 'bg-[#2C1E16] text-white'
                      : 'text-[#6E5849] hover:text-[#2C1E16]'
                  }`}
                >
                  {ch === 'all' ? 'ทั้งหมด' : ch}
                </button>
              ))}
            </div>
          </div>

          {filteredBills.length === 0 ? (
            <div className="py-6 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
              ไม่มีบิลขายที่เสร็จสมบูรณ์ในวันที่เลือก
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-2.5 px-3 text-left font-semibold">เลขที่ใบเสร็จ</th>
                    <th className="py-2.5 px-3 text-left font-semibold">เวลา</th>
                    <th className="py-2.5 px-3 text-left font-semibold">รายการสินค้า</th>
                    <th className="py-2.5 px-3 text-left font-semibold">ช่องทาง</th>
                    <th className="py-2.5 px-3 text-right font-semibold">ส่วนลด</th>
                    <th className="py-2.5 px-3 text-right font-semibold">ยอดสุทธิ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {filteredBills.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 px-3 font-mono-num font-medium text-[#2C1E16] whitespace-nowrap">
                        {s.receiptNo}
                      </td>
                      <td className="py-2 px-3 text-xs text-[#6E5849] whitespace-nowrap tabular-nums">
                        {formatThaiDateTime(s.createdAt)}
                      </td>
                      <td className="py-2 px-3 text-[#2C1E16]">
                        {s.items.map((i) => `${i.name} ×${i.quantity}`).join(', ')}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap font-medium text-[#2C1E16]">
                        {s.paymentChannel}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num text-[#B91C1C]">
                        {s.discount > 0 ? `-${formatExactTHB(s.discount)}` : '-'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold text-[#2C1E16]">
                        {formatExactTHB(s.netTotal)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Historical Daily Closings */}
      {data.dailyClosings.length > 0 && (
        <div className="bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden no-print">
          <div className="p-4 border-b border-[#EFE8DC]">
            <h2 className="text-base font-bold text-[#2C1E16]">
              ประวัติการปิดยอดประจำวัน ({data.dailyClosings.length} วัน)
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">วันที่</th>
                  <th className="py-3 px-4 text-right font-semibold">ผลิต</th>
                  <th className="py-3 px-4 text-right font-semibold">ขาย (ชิ้น)</th>
                  <th className="py-3 px-4 text-right font-semibold">ของเสีย</th>
                  <th className="py-3 px-4 text-right font-semibold">เงินสด</th>
                  <th className="py-3 px-4 text-right font-semibold">เงินโอน</th>
                  <th className="py-3 px-4 text-right font-semibold">ยอดสุทธิ</th>
                  <th className="py-3 px-4 text-right font-semibold">กำไรสุทธิ</th>
                  <th className="py-3 px-4 text-left font-semibold">ผู้ปิดยอด</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DC]">
                {data.dailyClosings.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedDate(c.date)}
                    className="hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-mono-num font-semibold text-[#EA580C]">
                      {c.date}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatNumber(c.producedUnits)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatNumber(c.soldUnits)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-[#B91C1C]">
                      {formatNumber(c.spoiledUnits)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatTHB(c.expectedCashSales)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num">
                      {formatTHB(c.expectedTransferSales)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num font-semibold">
                      {formatTHB(c.netSales)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono-num font-semibold ${
                        c.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {formatTHB(c.netProfit)}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#6E5849]">
                      {c.closedBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
