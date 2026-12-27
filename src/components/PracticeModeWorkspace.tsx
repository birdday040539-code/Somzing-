import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BookOpen,
  CheckCircle2,
  FlaskConical,
  Minus,
  PackagePlus,
  Plus,
  QrCode,
  Receipt,
  RotateCcw,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import type {
  BakeryData,
  ExpenseCategory,
  IncomeCategory,
  PaymentChannel,
  PracticeMissionsState,
  Product,
  SaleRecord,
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
import {formatNumber, formatTHB, getTodayISO} from '../utils/format.ts';
import {ProductThumbnail} from './ProductThumbnail.tsx';

interface PracticeModeWorkspaceProps {
  missions: PracticeMissionsState;
  onMissionComplete: (key: keyof PracticeMissionsState) => void;
  onExitPractice?: () => void;
}

function createInitialPracticeData(): BakeryData {
  const now = new Date().toISOString();
  const today = getTodayISO();
  return {
    settings: {
      storeName: 'ส้มซิ่ง เบเกอรี่ (โหมดทดลอง)',
      phone: '080-000-0000',
      address: 'ข้อมูลจำลองสำหรับฝึกหัดใช้งาน',
      openingCashBalance: 2000,
    },
    ingredients: [],
    recipes: [],
    products: [
      {
        id: 'prac_prd_1',
        sku: 'DEMO-01',
        name: 'เค้กส้มซิ่งหน้านิ่ม (ตัวอย่าง)',
        imageUrl: '/src/assets/images/product_orange_cake_1798371775281.jpg',
        sellingPrice: 65,
        materialCostPerUnit: 16,
        packagingCostPerUnit: 5,
        overheadCostPerUnit: 5,
        totalCostPerUnit: 26,
        stockQty: 20,
        minStockQty: 5,
        active: true,
        updatedAt: now,
      },
      {
        id: 'prac_prd_2',
        sku: 'DEMO-02',
        name: 'ครัวซองต์เนยสด (ตัวอย่าง)',
        imageUrl: '/src/assets/images/product_butter_croissant_1798371776606.jpg',
        sellingPrice: 75,
        materialCostPerUnit: 20,
        packagingCostPerUnit: 4,
        overheadCostPerUnit: 6,
        totalCostPerUnit: 30,
        stockQty: 15,
        minStockQty: 5,
        active: true,
        updatedAt: now,
      },
      {
        id: 'prac_prd_3',
        sku: 'DEMO-03',
        name: 'บราวนี่ดาร์กช็อก (ตัวอย่าง)',
        imageUrl: '/src/assets/images/product_fudge_brownie_1798371777140.jpg',
        sellingPrice: 45,
        materialCostPerUnit: 12,
        packagingCostPerUnit: 3,
        overheadCostPerUnit: 3,
        totalCostPerUnit: 18,
        stockQty: 25,
        minStockQty: 5,
        active: true,
        updatedAt: now,
      },
    ],
    productions: [],
    sales: [],
    transactions: [],
    stockMovements: [
      {
        id: 'prac_mov_1',
        targetType: 'product',
        targetId: 'prac_prd_1',
        targetName: 'เค้กส้มซิ่งหน้านิ่ม (ตัวอย่าง)',
        unit: 'ชิ้น',
        movementType: 'รับเข้า',
        quantityDelta: 20,
        balanceAfter: 20,
        note: 'สต็อกเริ่มต้นในโหมดทดลอง',
        date: today,
        createdBy: 'โหมดทดลอง',
        createdAt: now,
      },
    ],
    costHistory: [],
    dailyClosings: [],
  };
}

export const PracticeModeWorkspace: React.FC<PracticeModeWorkspaceProps> = ({
  missions,
  onMissionComplete,
  onExitPractice,
}) => {
  const today = getTodayISO();
  const [practiceData, setPracticeData] = useState<BakeryData>(() =>
    createInitialPracticeData()
  );
  const [subTab, setSubTab] = useState<'product' | 'pos' | 'ledger'>('product');
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Add Product practice state
  const [pName, setPName] = useState('');
  const [pSku, setPSku] = useState('DEMO-04');
  const [pPrice, setPPrice] = useState('55');
  const [pMatCost, setPMatCost] = useState('15');
  const [pPackCost, setPPackCost] = useState('4');
  const [pOverCost, setPOverCost] = useState('4');
  const [pStock, setPStock] = useState('18');

  // POS practice state
  const [cart, setCart] = useState<Array<{product: Product; qty: number}>>([]);
  const [discountStr, setDiscountStr] = useState('0');
  const [payChannel, setPayChannel] = useState<PaymentChannel>('เงินสด');
  const [cashRecStr, setCashRecStr] = useState('');
  const [lastReceipt, setLastReceipt] = useState<SaleRecord | null>(null);

  // Ledger practice state
  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [txCat, setTxCat] = useState<IncomeCategory | ExpenseCategory>('ค่าแก๊ส');
  const [txAmount, setTxAmount] = useState('420');
  const [txDesc, setTxDesc] = useState('ฝึกทดลอง: เติมแก๊สอบขนม');
  const [txChannel, setTxChannel] = useState<PaymentChannel>('เงินสด');

  const summary = useMemo(
    () => computeAccountingSummary(practiceData, today, today),
    [practiceData, today]
  );

  const handleReset = () => {
    setPracticeData(createInitialPracticeData());
    setCart([]);
    setLastReceipt(null);
    setBannerMsg('รีเซ็ตข้อมูลจำลองกลับเป็นค่าเริ่มต้นเรียบร้อยแล้ว');
  };

  // 1) Practice Add Product (Pure In-Memory)
  const previewCost =
    (Number(pMatCost) || 0) + (Number(pPackCost) || 0) + (Number(pOverCost) || 0);
  const previewProfit = (Number(pPrice) || 0) - previewCost;

  const handlePracticeAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim()) return;
    const now = new Date().toISOString();
    const newProduct: Product = {
      id: `prac_prd_${Date.now()}`,
      sku: pSku.trim() || `DEMO-${practiceData.products.length + 1}`,
      name: pName.trim(),
      imageUrl: '/src/assets/images/product_basque_cheesecake_1798371778610.jpg',
      sellingPrice: Math.max(0, Number(pPrice) || 0),
      materialCostPerUnit: Math.max(0, Number(pMatCost) || 0),
      packagingCostPerUnit: Math.max(0, Number(pPackCost) || 0),
      overheadCostPerUnit: Math.max(0, Number(pOverCost) || 0),
      totalCostPerUnit: round2(previewCost),
      stockQty: Math.max(0, Math.round(Number(pStock) || 0)),
      minStockQty: 5,
      active: true,
      updatedAt: now,
    };

    setPracticeData((prev) => ({
      ...prev,
      products: [newProduct, ...prev.products],
    }));
    setPName('');
    setPSku(`DEMO-0${practiceData.products.length + 2}`);
    onMissionComplete('addedProduct');
    setBannerMsg(
      `ทดลองเพิ่มสินค้า "${newProduct.name}" สำเร็จ! ลองสลับไปแท็บ "2. ทดลองบันทึกยอดขาย (POS)" เพื่อลองขายเมนูนี้ดูได้ครับ`
    );
  };

  // 2) Practice POS Sale (Pure In-Memory)
  const cartGross = round2(
    cart.reduce((s, l) => s + l.qty * l.product.sellingPrice, 0)
  );
  const discount = Math.max(0, Number(discountStr) || 0);
  const cartNet = Math.max(0, round2(cartGross - discount));
  const cashRec =
    payChannel === 'เงินสด'
      ? cashRecStr === ''
        ? cartNet
        : Number(cashRecStr) || 0
      : cartNet;
  const changeAmt = payChannel === 'เงินสด' ? round2(cashRec - cartNet) : 0;

  const addPracticeCart = (product: Product) => {
    if (product.stockQty <= 0) return;
    setCart((prev) => {
      const ex = prev.find((i) => i.product.id === product.id);
      if (ex) {
        if (ex.qty + 1 > product.stockQty) return prev;
        return prev.map((i) =>
          i.product.id === product.id ? {...i, qty: i.qty + 1} : i
        );
      }
      return [...prev, {product, qty: 1}];
    });
  };

  const handlePracticeCheckout = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    if (payChannel === 'เงินสด' && cashRec < cartNet) {
      setBannerMsg('ยอดรับเงินสดต้องไม่น้อยกว่ายอดสุทธิที่ต้องชำระ');
      return;
    }

    const now = new Date().toISOString();
    const saleItems = cart.map((l) => ({
      productId: l.product.id,
      sku: l.product.sku,
      name: l.product.name,
      quantity: l.qty,
      unitPrice: l.product.sellingPrice,
      unitCost: l.product.totalCostPerUnit,
      lineTotal: round2(l.qty * l.product.sellingPrice),
      lineCost: round2(l.qty * l.product.totalCostPerUnit),
    }));

    const saleRecord: SaleRecord = {
      id: `prac_sale_${Date.now()}`,
      receiptNo: `DEMO-POS-${String(practiceData.sales.length + 1).padStart(3, '0')}`,
      date: today,
      createdAt: now,
      items: saleItems,
      grossTotal: cartGross,
      discount,
      netTotal: cartNet,
      totalCost: round2(saleItems.reduce((s, i) => s + i.lineCost, 0)),
      paymentChannel: payChannel,
      cashReceived: payChannel === 'เงินสด' ? cashRec : cartNet,
      changeAmount: Math.max(0, changeAmt),
      cashierName: 'ผู้ฝึกทดลองใช้งาน',
      status: 'completed',
      auditLogs: [{action: 'ออกใบเสร็จจำลอง', by: 'โหมดทดลอง', at: now}],
    };

    setPracticeData((prev) => ({
      ...prev,
      products: prev.products.map((p) => {
        const sold = cart.find((c) => c.product.id === p.id);
        return sold ? {...p, stockQty: Math.max(0, p.stockQty - sold.qty)} : p;
      }),
      sales: [saleRecord, ...prev.sales],
      transactions: [
        {
          id: `prac_tx_${Date.now()}`,
          type: 'income',
          date: today,
          category: 'รายได้จากการขายขนม',
          description: `ทดลองขาย ${saleRecord.receiptNo}`,
          amount: cartNet,
          paymentChannel: payChannel,
          linkedSaleId: saleRecord.id,
          createdBy: 'โหมดทดลอง',
          createdAt: now,
        },
        ...prev.transactions,
      ],
    }));

    setLastReceipt(saleRecord);
    setCart([]);
    setDiscountStr('0');
    setCashRecStr('');
    onMissionComplete('recordedSale');
    setBannerMsg(
      `ออกใบเสร็จจำลอง ${saleRecord.receiptNo} ยอด ${formatTHB(cartNet)} สำเร็จ! สังเกตว่าสต็อกและยอดขายทดลองด้านบนอัปเดตทันที`
    );
  };

  // 3) Practice Ledger Entry (Pure In-Memory)
  const handlePracticeTx = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(txAmount) || 0);
    if (amt <= 0) return;

    const now = new Date().toISOString();
    const isInv =
      txType === 'expense' && isInventoryPurchaseCategory(txCat as ExpenseCategory);

    setPracticeData((prev) => ({
      ...prev,
      transactions: [
        {
          id: `prac_tx_${Date.now()}`,
          type: txType,
          date: today,
          category: txCat,
          description: txDesc.trim() || String(txCat),
          amount: amt,
          paymentChannel: txChannel,
          isInventoryPurchase: isInv,
          createdBy: 'โหมดทดลอง',
          createdAt: now,
        },
        ...prev.transactions,
      ],
    }));

    if (txType === 'expense') {
      onMissionComplete('recordedExpense');
    }
    setBannerMsg(
      `บันทึก${txType === 'expense' ? 'รายจ่าย' : 'รายรับ'}ทดลอง "${txCat}" ${formatTHB(amt)} เรียบร้อยแล้ว`
    );
  };

  return (
    <div className="space-y-5">
      {/* Unmissable Practice Mode Banner */}
      <div className="bg-[#2C1E16] text-white border-2 border-[#EA580C] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EA580C] text-white flex items-center justify-center shrink-0">
            <FlaskConical className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-md bg-[#EA580C] text-white text-xs font-extrabold">
                โหมดทดลองใช้งาน (Practice Mode)
              </span>
              <span className="text-xs text-[#FDBA74] font-semibold">
                ปลอดภัย 100% — ไม่ปะปนกับบัญชีจริง
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#EFE8DC] mt-1.5">
              ลองกดเพิ่มสินค้า ขายหน้าร้าน และบันทึกรายจ่ายด้วยข้อมูลจำลองได้เต็มที่ ข้อมูลจริงของร้านจะไม่ถูกแก้ไขเลย
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleReset}
            className="px-3.5 py-2 bg-[#4A3528] hover:bg-[#5E4535] text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>รีเซ็ตข้อมูลทดลอง</span>
          </button>
          {onExitPractice && (
            <button
              type="button"
              onClick={onExitPractice}
              className="px-3.5 py-2 bg-white text-[#2C1E16] hover:bg-[#FAF7F2] text-xs font-bold rounded-xl cursor-pointer"
            >
              กลับไปหน้าคู่มือ
            </button>
          )}
        </div>
      </div>

      {/* Mission Tracker + Live Simulated Numbers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-[#E7DFD3] rounded-2xl p-4 space-y-2.5">
          <p className="text-xs font-bold text-[#2C1E16]">ภารกิจฝึกหัดใช้งาน (ลองทำให้ครบ 3 ข้อ)</p>
          <div className="space-y-1.5 text-xs">
            {[
              {
                done: missions.addedProduct,
                label: '1. ทดลองเพิ่มสินค้าเมนูใหม่ 1 รายการ',
                tab: 'product' as const,
              },
              {
                done: missions.recordedSale,
                label: '2. ทดลองขายขนมหน้า POS และออกใบเสร็จ 1 บิล',
                tab: 'pos' as const,
              },
              {
                done: missions.recordedExpense,
                label: '3. ทดลองบันทึกรายจ่ายจำลอง 1 รายการ',
                tab: 'ledger' as const,
              },
            ].map((m) => (
              <button
                key={m.tab}
                type="button"
                onClick={() => setSubTab(m.tab)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left cursor-pointer ${
                  m.done
                    ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D]'
                    : 'bg-[#FAF7F2] border-[#E0D5C5] text-[#2C1E16] hover:border-[#EA580C]'
                }`}
              >
                <span className="font-medium">{m.label}</span>
                {m.done ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" />
                ) : (
                  <span className="text-[11px] font-semibold text-[#EA580C]">ไปทำ</span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white border border-[#E7DFD3] rounded-2xl p-3.5">
            <p className="text-[11px] text-[#6E5849]">ยอดขายจำลอง</p>
            <p className="text-xl font-extrabold font-mono-num text-[#EA580C] mt-1">
              {formatTHB(summary.netSales)}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-0.5 font-mono-num">
              {formatNumber(summary.salesCount)} บิล
            </p>
          </div>
          <div className="bg-white border border-[#E7DFD3] rounded-2xl p-3.5">
            <p className="text-[11px] text-[#6E5849]">รายจ่ายดำเนินงาน</p>
            <p className="text-xl font-extrabold font-mono-num text-[#B91C1C] mt-1">
              {formatTHB(summary.operatingExpenses)}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-0.5">จำลองวันนี้</p>
          </div>
          <div className="bg-white border border-[#E7DFD3] rounded-2xl p-3.5">
            <p className="text-[11px] text-[#6E5849]">กำไรสุทธิจำลอง</p>
            <p
              className={`text-xl font-extrabold font-mono-num mt-1 ${
                summary.netProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
              }`}
            >
              {formatTHB(summary.netProfit)}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-0.5">
              ขั้นต้น {formatTHB(summary.grossProfit)}
            </p>
          </div>
          <div className="bg-white border border-[#E7DFD3] rounded-2xl p-3.5">
            <p className="text-[11px] text-[#6E5849]">เงินสดจำลอง</p>
            <p className="text-xl font-extrabold font-mono-num text-[#2C1E16] mt-1">
              {formatTHB(summary.cashBalance)}
            </p>
            <p className="text-[11px] text-[#6E5849] mt-0.5">ตั้งต้น ฿2,000</p>
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div className="p-3.5 rounded-xl bg-[#FFF7ED] border border-[#FED7AA] text-[#9A3412] text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[#EA580C]" />
          <span>{bannerMsg}</span>
        </div>
      )}

      {/* Practice Module Switcher */}
      <div className="flex flex-wrap gap-2 bg-white border border-[#E7DFD3] p-1.5 rounded-2xl">
        {(
          [
            {id: 'product', label: '1. ทดลองเพิ่มสินค้า', icon: PackagePlus},
            {id: 'pos', label: '2. ทดลองบันทึกยอดขาย (POS)', icon: ShoppingCart},
            {id: 'ledger', label: '3. ทดลองบันทึกรายจ่าย/รายรับ', icon: BookOpen},
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`flex-1 min-w-[180px] py-2.5 px-4 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                active
                  ? 'bg-[#EA580C] text-white'
                  : 'text-[#6E5849] hover:bg-[#FAF7F2] hover:text-[#2C1E16]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Practice Tab 1: Add Product */}
      {subTab === 'product' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handlePracticeAddProduct}
            className="lg:col-span-5 bg-white border border-[#E7DFD3] rounded-2xl p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-[#2C1E16]">
              ฝึกเพิ่มเมนูขนมใหม่ (จำลอง)
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ชื่อขนม *
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="เช่น ทาร์ตไข่ส้มซิ่ง"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  รหัส (SKU)
                </label>
                <input
                  type="text"
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-[11px] font-medium text-[#6E5849] mb-1">
                  ราคาขาย
                </label>
                <input
                  type="number"
                  min={0}
                  value={pPrice}
                  onChange={(e) => setPPrice(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6E5849] mb-1">
                  ทุนวัตถุดิบ
                </label>
                <input
                  type="number"
                  min={0}
                  value={pMatCost}
                  onChange={(e) => setPMatCost(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6E5849] mb-1">
                  บรรจุภัณฑ์
                </label>
                <input
                  type="number"
                  min={0}
                  value={pPackCost}
                  onChange={(e) => setPPackCost(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[#6E5849] mb-1">
                  ค่าแรง/ผลิต
                </label>
                <input
                  type="number"
                  min={0}
                  value={pOverCost}
                  onChange={(e) => setPOverCost(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                สต็อกพร้อมขายเริ่มต้น (ชิ้น)
              </label>
              <input
                type="number"
                min={0}
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
              />
            </div>

            <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3 grid grid-cols-2 gap-3 text-center">
              <div>
                <p className="text-[11px] text-[#6E5849]">ต้นทุนรวม/ชิ้น</p>
                <p className="text-base font-bold font-mono-num">{formatTHB(previewCost)}</p>
              </div>
              <div>
                <p className="text-[11px] text-[#6E5849]">กำไรต่อชิ้น</p>
                <p
                  className={`text-base font-bold font-mono-num ${
                    previewProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {formatTHB(previewProfit)}
                </p>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white font-bold text-sm rounded-xl cursor-pointer"
            >
              ทดลองบันทึกสินค้าใหม่
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-[#EFE8DC] font-bold text-sm text-[#2C1E16]">
              รายการสินค้าในโหมดทดลอง ({practiceData.products.length} เมนู)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-2.5 px-4 text-left">ชื่อขนม</th>
                    <th className="py-2.5 px-4 text-right">ราคาขาย</th>
                    <th className="py-2.5 px-4 text-right">ต้นทุนรวม</th>
                    <th className="py-2.5 px-4 text-right">กำไร/ชิ้น</th>
                    <th className="py-2.5 px-4 text-right">สต็อก</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {practiceData.products.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 px-4 font-semibold text-[#2C1E16]">
                        {p.name}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatTHB(p.sellingPrice)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num text-[#6E5849]">
                        {formatTHB(p.totalCostPerUnit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num font-bold text-[#15803D]">
                        {formatTHB(p.sellingPrice - p.totalCostPerUnit)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono-num">
                        {formatNumber(p.stockQty)} ชิ้น
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Practice Tab 2: POS Sale */}
      {subTab === 'pos' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-3">
            {practiceData.products.map((p) => {
              const inCart = cart.find((c) => c.product.id === p.id)?.qty ?? 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addPracticeCart(p)}
                  disabled={p.stockQty <= 0}
                  className={`text-left bg-white border rounded-2xl overflow-hidden cursor-pointer ${
                    inCart > 0
                      ? 'border-[#EA580C] ring-2 ring-[#EA580C]/20'
                      : 'border-[#E7DFD3] hover:border-[#EA580C]'
                  }`}
                >
                  <div className="relative aspect-[4/3] bg-[#FAF7F2]">
                    <ProductThumbnail
                      src={p.imageUrl}
                      alt={p.name}
                      className="w-full h-full rounded-none border-0"
                    />
                    <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/65 to-transparent" />
                    <div className="absolute bottom-2 left-2.5 right-2.5 flex items-end justify-between text-white">
                      <span className="text-base font-extrabold font-mono-num">
                        {formatTHB(p.sellingPrice)}
                      </span>
                      {inCart > 0 && (
                        <span className="px-2 py-0.5 bg-[#EA580C] rounded text-xs font-bold font-mono-num">
                          ×{inCart}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-3">
                    <p className="text-xs font-bold text-[#2C1E16] line-clamp-1">{p.name}</p>
                    <p className="text-[11px] text-[#15803D] font-mono-num font-semibold mt-0.5">
                      คงเหลือ {formatNumber(p.stockQty)} ชิ้น
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <form
              onSubmit={handlePracticeCheckout}
              className="bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden"
            >
              <div className="bg-[#2C1E16] text-white px-4 py-3 font-bold text-sm flex items-center justify-between">
                <span>ตะกร้าฝึกขายหน้าร้าน (จำลอง)</span>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs text-[#FCA5A5] cursor-pointer"
                  >
                    ล้างตะกร้า
                  </button>
                )}
              </div>
              <div className="p-4 space-y-3">
                {cart.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
                    แตะเลือกขนมทางซ้ายเพื่อเริ่มทดลองคิดเงิน
                  </p>
                ) : (
                  <div className="divide-y divide-[#EFE8DC] max-h-48 overflow-y-auto">
                    {cart.map((l) => (
                      <div
                        key={l.product.id}
                        className="py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{l.product.name}</p>
                          <p className="text-[#6E5849] font-mono-num">
                            {formatTHB(l.product.sellingPrice)} × {l.qty} ={' '}
                            {formatTHB(l.product.sellingPrice * l.qty)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev
                                  .map((it) =>
                                    it.product.id === l.product.id
                                      ? {...it, qty: it.qty - 1}
                                      : it
                                  )
                                  .filter((it) => it.qty > 0)
                              )
                            }
                            className="w-7 h-7 rounded border border-[#E0D5C5] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => addPracticeCart(l.product)}
                            className="w-7 h-7 rounded border border-[#E0D5C5] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCart((prev) =>
                                prev.filter((it) => it.product.id !== l.product.id)
                              )
                            }
                            className="w-7 h-7 text-[#9A8473] hover:text-[#B91C1C] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between text-xs pt-2 border-t border-[#EFE8DC]">
                  <span className="text-[#6E5849]">ส่วนลด (บาท)</span>
                  <input
                    type="number"
                    min={0}
                    value={discountStr}
                    onChange={(e) => setDiscountStr(e.target.value)}
                    className="w-24 px-2.5 py-1 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-right font-mono-num font-bold"
                  />
                </div>

                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3 flex items-center justify-between">
                  <span className="text-sm font-bold text-[#9A3412]">ยอดสุทธิ</span>
                  <span className="text-2xl font-extrabold font-mono-num text-[#EA580C]">
                    {formatTHB(cartNet)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-xs">
                  {PAYMENT_CHANNELS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setPayChannel(ch)}
                      className={`py-2 rounded-lg border font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                        payChannel === ch
                          ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                          : 'bg-[#FAF7F2] text-[#6E5849] border-[#E0D5C5]'
                      }`}
                    >
                      {ch === 'เงินสด' && <Banknote className="w-3.5 h-3.5" />}
                      {ch === 'โอน' && <QrCode className="w-3.5 h-3.5" />}
                      <span>{ch}</span>
                    </button>
                  ))}
                </div>

                {payChannel === 'เงินสด' && (
                  <div className="bg-[#FAF7F2] rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold">รับเงินสดมา</span>
                      <input
                        type="number"
                        min={0}
                        placeholder={String(Math.round(cartNet))}
                        value={cashRecStr}
                        onChange={(e) => setCashRecStr(e.target.value)}
                        className="w-28 px-2.5 py-1 bg-white border border-[#E0D5C5] rounded-lg text-right font-mono-num font-bold"
                      />
                    </div>
                    <div className="flex items-center justify-between">
                      <span>เงินทอน</span>
                      <span className="font-mono-num font-bold text-base text-[#15803D]">
                        {formatTHB(changeAmt)}
                      </span>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={cart.length === 0}
                  className="w-full py-3 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-sm rounded-xl cursor-pointer"
                >
                  ทดลองรับชำระเงิน {formatTHB(cartNet)}
                </button>
              </div>
            </form>

            {lastReceipt && (
              <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl p-4 text-xs space-y-1.5">
                <p className="font-bold text-[#15803D] flex items-center gap-1.5">
                  <Receipt className="w-4 h-4" />
                  <span>ใบเสร็จจำลองล่าสุด: {lastReceipt.receiptNo}</span>
                </p>
                <p className="text-[#2C1E16]">
                  ยอดสุทธิ{' '}
                  <strong className="font-mono-num">{formatTHB(lastReceipt.netTotal)}</strong> (
                  {lastReceipt.paymentChannel}) · เงินทอน{' '}
                  <strong className="font-mono-num">{formatTHB(lastReceipt.changeAmount)}</strong>
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Practice Tab 3: Ledger */}
      {subTab === 'ledger' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handlePracticeTx}
            className="lg:col-span-5 bg-white border border-[#E7DFD3] rounded-2xl p-5 space-y-4"
          >
            <h3 className="text-base font-bold text-[#2C1E16]">
              ฝึกบันทึกรายจ่าย / รายรับ (จำลอง)
            </h3>

            <div className="grid grid-cols-2 gap-2 p-1 bg-[#F4EFE6] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setTxType('expense');
                  setTxCat('ค่าแก๊ส');
                }}
                className={`py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                  txType === 'expense' ? 'bg-[#EA580C] text-white' : 'text-[#6E5849]'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" /> รายจ่าย
              </button>
              <button
                type="button"
                onClick={() => {
                  setTxType('income');
                  setTxCat('รายได้จากออเดอร์พิเศษ');
                }}
                className={`py-2 rounded-lg text-sm font-semibold flex items-center justify-center gap-1 cursor-pointer ${
                  txType === 'income' ? 'bg-[#15803D] text-white' : 'text-[#6E5849]'
                }`}
              >
                <ArrowDownLeft className="w-4 h-4" /> รายรับ
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(txType === 'expense' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setTxCat(cat)}
                  className={`px-2.5 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                    txCat === cat
                      ? 'bg-[#FFF7ED] border-[#EA580C] text-[#9A3412] font-bold'
                      : 'bg-[#FAF7F2] border-[#E0D5C5]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                จำนวนเงิน (บาท)
              </label>
              <input
                type="number"
                required
                min={1}
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl text-xl font-bold font-mono-num"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  รายละเอียด
                </label>
                <input
                  type="text"
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ช่องทาง
                </label>
                <select
                  value={txChannel}
                  onChange={(e) => setTxChannel(e.target.value as PaymentChannel)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs"
                >
                  {PAYMENT_CHANNELS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <button
              type="submit"
              className={`w-full py-3 rounded-xl text-white font-bold text-sm cursor-pointer ${
                txType === 'expense'
                  ? 'bg-[#EA580C] hover:bg-[#C2410C]'
                  : 'bg-[#15803D] hover:bg-[#166534]'
              }`}
            >
              ทดลองบันทึก{txType === 'expense' ? 'รายจ่าย' : 'รายรับ'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-[#EFE8DC] font-bold text-sm text-[#2C1E16]">
              รายการสมุดบัญชีจำลอง ({practiceData.transactions.length} รายการ)
            </div>
            {practiceData.transactions.length === 0 ? (
              <div className="p-10 text-center text-xs text-[#6E5849]">
                ยังไม่มีรายการในโหมดทดลอง ลองกรอกฝั่งซ้ายแล้วกดบันทึกดูครับ
              </div>
            ) : (
              <div className="divide-y divide-[#EFE8DC]">
                {practiceData.transactions.map((tx) => (
                  <div
                    key={tx.id}
                    className="p-3.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-[#2C1E16]">
                        {tx.category} ·{' '}
                        <span className="font-normal text-[#6E5849]">{tx.description}</span>
                      </p>
                      <p className="text-[11px] text-[#9A8473]">
                        {tx.date} · {tx.paymentChannel}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-extrabold font-mono-num ${
                        tx.type === 'income' ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {tx.type === 'income' ? '+' : '-'}
                      {formatTHB(tx.amount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
