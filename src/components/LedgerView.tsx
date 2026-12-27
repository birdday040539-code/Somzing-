import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  RotateCcw,
  Search,
  Wallet,
} from 'lucide-react';
import type {
  BakeryData,
  PaymentChannel,
} from '../types/bakery.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_CHANNELS,
} from '../types/bakery.ts';
import {
  computeAccountingSummary,
  isInventoryPurchaseCategory,
  round2,
} from '../utils/accounting.ts';
import {api} from '../utils/api.ts';
import {
  formatTHB,
  getMonthStartISO,
  getTodayISO,
  getYesterdayISO,
  makeClientRequestId,
} from '../utils/format.ts';

interface LedgerViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

const EXPENSE_HINT_MAP: Record<string, string> = {
  'ซื้อวัตถุดิบ': 'เช่น ซื้อแป้ง เนย นม น้ำตาล',
  'ค่าบรรจุภัณฑ์': 'เช่น กล่องเค้ก ถุงขนม สติกเกอร์',
  'ค่าแก๊ส': 'เช่น เปลี่ยนถังแก๊สอบขนม',
  'ค่าน้ำและค่าไฟ': 'เช่น ค่าไฟฟ้า / ค่าน้ำประจำเดือน',
  'ค่าเดินทาง': 'เช่น ค่าน้ำมัน / ค่าส่งของ',
  'ค่าแรง': 'เช่น ค่าแรงพนักงาน / ค่าจ้างทำขนม',
  'ค่าเช่า': 'เช่น ค่าเช่าร้าน / ค่าเช่าที่ขายของ',
  'ค่าอุปกรณ์': 'เช่น ถาดอบ พิมพ์เค้ก เครื่องตี',
  'ค่าใช้จ่ายอื่น ๆ': 'ระบุรายละเอียดค่าใช้จ่าย',
};

const INCOME_HINT_MAP: Record<string, string> = {
  'รายได้จากการขายขนม': 'เช่น ยอดขายหน้าร้านเพิ่มเติม',
  'รายได้จากออเดอร์พิเศษ': 'เช่น ออเดอร์เค้กวันเกิด / ชุดเบรก',
  'รายได้อื่น ๆ': 'ระบุรายละเอียดรายรับ',
};

export const LedgerView: React.FC<LedgerViewProps> = ({data, onDataChange}) => {
  const today = getTodayISO();
  const yesterday = getYesterdayISO();
  const monthStart = getMonthStartISO();

  // Quick Entry Form State (inline, zero-modal friction)
  const [entryType, setEntryType] = useState<'expense' | 'income'>('expense');
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('เงินสด');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // List Filter State
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense'>('all');
  const [filterPeriod, setFilterPeriod] = useState<'today' | 'month' | 'all'>('month');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [search, setSearch] = useState('');

  const summaryAll = useMemo(() => computeAccountingSummary(data), [data]);
  const summaryToday = useMemo(
    () => computeAccountingSummary(data, today, today),
    [data, today]
  );

  const handleSwitchType = (nextType: 'expense' | 'income') => {
    setEntryType(nextType);
    setCategory(
      nextType === 'income' ? 'รายได้จากออเดอร์พิเศษ' : EXPENSE_CATEGORIES[0]
    );
    setError(null);
  };

  const handleQuickSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      setError('กรุณากรอกจำนวนเงินที่มากกว่า 0 บาท');
      return;
    }

    const finalDesc = description.trim() || category;

    setSaving(true);
    try {
      const updated = await api.createTransaction({
        type: entryType,
        date,
        category,
        description: finalDesc,
        amount: numAmount,
        paymentChannel,
        clientRequestId: makeClientRequestId(),
      });
      onDataChange(updated);
      setAmount('');
      setDescription('');
      setSuccess(
        `บันทึก${entryType === 'income' ? 'รายรับ' : 'รายจ่าย'} "${category}" จำนวน ${formatTHB(
          numAmount
        )} เรียบร้อยแล้ว`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกรายการได้');
    } finally {
      setSaving(false);
    }
  };

  const handleVoidTx = async (id: string) => {
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.voidTransaction(id);
      onDataChange(updated);
      setSuccess('ยกเลิกรายการบัญชีเรียบร้อยแล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถยกเลิกรายการได้');
    }
  };

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.transactions.filter((tx) => {
      if (filterType === 'income' && tx.type !== 'income') return false;
      if (filterType === 'expense' && tx.type !== 'expense') return false;
      if (filterPeriod === 'today' && tx.date !== today) return false;
      if (filterPeriod === 'month' && (tx.date < monthStart || tx.date > today))
        return false;
      if (filterCategory !== 'all' && tx.category !== filterCategory) return false;
      if (
        q &&
        !tx.description.toLowerCase().includes(q) &&
        !tx.category.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    data.transactions,
    filterType,
    filterPeriod,
    filterCategory,
    search,
    today,
    monthStart,
  ]);

  const filteredTotals = useMemo(() => {
    const active = filteredTransactions.filter((t) => !t.voided);
    const totalIn = round2(
      active.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
    );
    const totalOut = round2(
      active.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
    );
    return {totalIn, totalOut, count: active.length};
  }, [filteredTransactions]);

  const activeCategories =
    entryType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-[#2C1E16]">
          บัญชีรายรับ–รายจ่ายแยกประเภท
        </h1>
        <p className="text-sm text-[#6E5849]">
          จดบันทึกรายรับและรายจ่ายได้ทันทีในหน้าเดียว พร้อมแยกหมวดหมู่และยอดเงินสดคงเหลืออัตโนมัติ
        </p>
      </div>

      {/* Top 4 Simple Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#6E5849] mb-1">รายรับวันนี้</p>
          <p className="text-xl sm:text-2xl font-bold text-[#15803D] font-mono-num">
            +{formatTHB(summaryToday.netSales + summaryToday.otherIncome)}
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1 tabular-nums">
            สะสมทั้งหมด {formatTHB(summaryAll.netSales + summaryAll.otherIncome)}
          </p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#6E5849] mb-1">รายจ่ายวันนี้ (ทั้งหมด)</p>
          <p className="text-xl sm:text-2xl font-bold text-[#B91C1C] font-mono-num">
            -{formatTHB(summaryToday.totalCashOutflowExpenses)}
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1 tabular-nums">
            ดำเนินงาน {formatTHB(summaryToday.operatingExpenses)} · สต็อก{' '}
            {formatTHB(summaryToday.inventoryPurchases)}
          </p>
        </div>

        <div className="bg-white border border-[#E7DFD3] rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#6E5849] mb-1">ซื้อวัตถุดิบสะสม (ไม่หักซ้ำ COGS)</p>
          <p className="text-xl sm:text-2xl font-bold text-[#2C1E16] font-mono-num">
            {formatTHB(summaryAll.inventoryPurchases)}
          </p>
          <p className="text-[11px] text-[#6E5849] mt-1">
            รวมหมวดซื้อวัตถุดิบ &amp; บรรจุภัณฑ์
          </p>
        </div>

        <div className="bg-[#2C1E16] text-white rounded-2xl p-4 sm:p-5">
          <p className="text-xs text-[#FDBA74] mb-1 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5" />
            <span>เงินสดคงเหลือสุทธิ</span>
          </p>
          <p className="text-xl sm:text-2xl font-bold text-white font-mono-num">
            {formatTHB(summaryAll.cashBalance)}
          </p>
          <p className="text-[11px] text-[#C4B2A0] mt-1 tabular-nums">
            ต้นงวด {formatTHB(data.settings.openingCashBalance)}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Main Split Workspace: Left Quick Entry Form (5 cols) | Right Ledger List (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Super Easy Inline Quick Entry Form */}
        <form
          onSubmit={handleQuickSave}
          className="lg:col-span-5 bg-white border border-[#E7DFD3] rounded-2xl p-5 sm:p-6 space-y-5 lg:sticky lg:top-4"
        >
          <div>
            <h2 className="text-base font-bold text-[#2C1E16] mb-3">
              จดบันทึกรายการใหม่
            </h2>

            {/* Step 1: Big Income / Expense Switch */}
            <div data-tour="ledger-type-switch" className="grid grid-cols-2 gap-2 p-1 bg-[#F4EFE6] rounded-xl">
              <button
                type="button"
                onClick={() => handleSwitchType('expense')}
                className={`py-2.5 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  entryType === 'expense'
                    ? 'bg-[#EA580C] text-white shadow-sm'
                    : 'text-[#6E5849] hover:text-[#2C1E16]'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>รายจ่าย</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchType('income')}
                className={`py-2.5 px-3 rounded-lg text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  entryType === 'income'
                    ? 'bg-[#15803D] text-white shadow-sm'
                    : 'text-[#6E5849] hover:text-[#2C1E16]'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" />
                <span>รายรับ</span>
              </button>
            </div>
          </div>

          {/* Step 2: 1-Tap Category Grid */}
          <div data-tour="ledger-categories">
            <label className="block text-xs font-semibold text-[#6E5849] mb-2">
              1. เลือกหมวดหมู่{entryType === 'income' ? 'รายรับ' : 'รายจ่าย'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
              {activeCategories.map((cat) => {
                const selected = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-2 rounded-xl text-xs font-medium text-left border transition-colors cursor-pointer ${
                      selected
                        ? entryType === 'income'
                          ? 'bg-[#F0FDF4] border-[#15803D] text-[#15803D] font-semibold'
                          : 'bg-[#FFF7ED] border-[#EA580C] text-[#9A3412] font-semibold'
                        : 'bg-[#FAF7F2] border-[#E0D5C5] text-[#2C1E16] hover:bg-[#F4EFE6]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
            {entryType === 'expense' && isInventoryPurchaseCategory(category) && (
              <p className="text-[11px] text-[#B45309] mt-2">
                หมวดนี้จะตัดเงินสด/โอนตามจริง แต่ไม่หักซ้ำกับต้นทุนสินค้าที่ขาย (COGS)
              </p>
            )}
          </div>

          {/* Step 3: Amount (Big Clear Input) */}
          <div data-tour="ledger-amount">
            <label className="block text-xs font-semibold text-[#6E5849] mb-1.5">
              2. จำนวนเงิน (บาท) *
            </label>
            <input
              type="number"
              required
              min={0.01}
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="w-full px-4 py-3 bg-[#FAF7F2] border border-[#E0D5C5] focus:border-[#EA580C] focus:outline-none rounded-xl text-2xl font-bold font-mono-num text-[#2C1E16]"
            />
          </div>

          {/* Step 4: Description */}
          <div>
            <label className="block text-xs font-semibold text-[#6E5849] mb-1.5">
              3. รายละเอียด (ถ้าไม่กรอกจะใช้ชื่อหมวดหมู่)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                entryType === 'income'
                  ? INCOME_HINT_MAP[category] || 'ระบุรายละเอียดรายรับ'
                  : EXPENSE_HINT_MAP[category] || 'ระบุรายละเอียดรายจ่าย'
              }
              className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E0D5C5] focus:border-[#EA580C] focus:outline-none rounded-xl text-sm"
            />
          </div>

          {/* Step 5: Date & Payment Channel */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#6E5849]">4. วันที่</label>
                <div className="flex items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDate(today)}
                    className={`hover:underline cursor-pointer ${
                      date === today ? 'text-[#EA580C] font-semibold' : 'text-[#6E5849]'
                    }`}
                  >
                    วันนี้
                  </button>
                  <span className="text-[#D6C7B8]">·</span>
                  <button
                    type="button"
                    onClick={() => setDate(yesterday)}
                    className={`hover:underline cursor-pointer ${
                      date === yesterday ? 'text-[#EA580C] font-semibold' : 'text-[#6E5849]'
                    }`}
                  >
                    เมื่อวาน
                  </button>
                </div>
              </div>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6E5849] mb-1.5">
                5. ช่องทางชำระเงิน
              </label>
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#F4EFE6] rounded-xl">
                {PAYMENT_CHANNELS.map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setPaymentChannel(ch)}
                    className={`py-1.5 px-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      paymentChannel === ch
                        ? 'bg-white text-[#2C1E16] shadow-sm'
                        : 'text-[#6E5849] hover:text-[#2C1E16]'
                    }`}
                  >
                    {ch}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <button
            type="submit"
            data-tour="ledger-save-btn"
            disabled={saving}
            className={`w-full py-3 px-4 text-white text-sm font-semibold rounded-xl transition-colors cursor-pointer ${
              entryType === 'income'
                ? 'bg-[#15803D] hover:bg-[#166534]'
                : 'bg-[#EA580C] hover:bg-[#C2410C]'
            } disabled:opacity-50`}
          >
            {saving
              ? 'กำลังบันทึก...'
              : entryType === 'income'
                ? 'บันทึกรายรับลงบัญชี'
                : 'บันทึกรายจ่ายลงบัญชี'}
          </button>
        </form>

        {/* RIGHT: Filterable Transactions Ledger */}
        <div className="lg:col-span-7 bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-[#EFE8DC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#F4EFE6] rounded-xl">
                {(
                  [
                    {id: 'all', label: 'ทั้งหมด'},
                    {id: 'income', label: 'รายรับ'},
                    {id: 'expense', label: 'รายจ่าย'},
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setFilterType(f.id);
                      setFilterCategory('all');
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      filterType === f.id
                        ? 'bg-white text-[#2C1E16] shadow-sm'
                        : 'text-[#6E5849] hover:text-[#2C1E16]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 p-1 bg-[#F4EFE6] rounded-xl">
                {(
                  [
                    {id: 'today', label: 'วันนี้'},
                    {id: 'month', label: 'เดือนนี้'},
                    {id: 'all', label: 'ทุกช่วงเวลา'},
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setFilterPeriod(p.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                      filterPeriod === p.id
                        ? 'bg-white text-[#2C1E16] shadow-sm'
                        : 'text-[#6E5849] hover:text-[#2C1E16]'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-[#9A8473] absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหารายละเอียด..."
                  className="w-full pl-9 pr-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl text-xs"
                />
              </div>
              <select
                value={filterCategory}
                onChange={(e) => setFilterCategory(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl text-xs"
              >
                <option value="all">ทุกหมวดหมู่</option>
                {(filterType === 'income'
                  ? INCOME_CATEGORIES
                  : filterType === 'expense'
                    ? EXPENSE_CATEGORIES
                    : [...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES]
                ).map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Filtered Quick Totals */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F4EFE6] text-xs">
              <span className="text-[#6E5849] tabular-nums">
                แสดง {filteredTotals.count} รายการที่ใช้งาน
              </span>
              <div className="flex items-center gap-4 font-mono-num">
                <span className="text-[#15803D] font-semibold">
                  รับ +{formatTHB(filteredTotals.totalIn)}
                </span>
                <span className="text-[#B91C1C] font-semibold">
                  จ่าย -{formatTHB(filteredTotals.totalOut)}
                </span>
              </div>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#6E5849]">
              ยังไม่มีรายการรายรับ–รายจ่ายที่ตรงกับเงื่อนไข — ลองบันทึกรายการใหม่ทางซ้ายมือได้เลยครับ
            </div>
          ) : (
            <div className="divide-y divide-[#EFE8DC] max-h-[640px] overflow-y-auto">
              {filteredTransactions.map((tx) => {
                const isStockCost =
                  tx.type === 'expense' &&
                  (tx.isInventoryPurchase || isInventoryPurchaseCategory(tx.category));
                return (
                  <div
                    key={tx.id}
                    className={`p-4 flex items-center justify-between gap-3 ${
                      tx.voided ? 'opacity-50 bg-[#FAF7F2]' : 'hover:bg-[#FAF7F2]/60'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                          tx.type === 'income'
                            ? 'bg-[#F0FDF4] text-[#15803D]'
                            : 'bg-[#FFF7ED] text-[#EA580C]'
                        }`}
                      >
                        {tx.type === 'income' ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#2C1E16] truncate">
                          {tx.description}
                          {tx.voided && (
                            <span className="ml-2 text-xs text-[#B91C1C]">(ยกเลิกแล้ว)</span>
                          )}
                        </p>
                        <p className="text-xs text-[#6E5849] mt-0.5">
                          {tx.category} · {tx.date} · {tx.paymentChannel}
                          {isStockCost ? ' · ต้นทุนสต็อก' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span
                        className={`text-sm sm:text-base font-bold font-mono-num ${
                          tx.voided
                            ? 'line-through text-[#9A8473]'
                            : tx.type === 'income'
                              ? 'text-[#15803D]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : '-'}
                        {formatTHB(tx.amount)}
                      </span>
                      {!tx.voided && !tx.linkedSaleId && (
                        <button
                          type="button"
                          onClick={() => handleVoidTx(tx.id)}
                          className="p-1.5 text-[#9A8473] hover:text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] cursor-pointer"
                          title="ยกเลิกรายการ"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
