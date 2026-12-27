import React, {useEffect, useMemo, useState} from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  Banknote,
  Check,
  CheckCircle2,
  CreditCard,
  Edit3,
  History,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  ShoppingBag,
  ShoppingCart,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BakeryData,
  PaymentChannel,
  Product,
  ProductCategory,
  SaleRecord,
} from '../types/bakery.ts';
import {
  DEFAULT_STORE_LOGO,
  PAYMENT_CHANNELS,
  PRODUCT_CATEGORIES,
} from '../types/bakery.ts';
import {round2} from '../utils/accounting.ts';
import {api} from '../utils/api.ts';
import {
  formatExactTHB,
  formatNumber,
  formatTHB,
  formatThaiDateTime,
  getTodayISO,
  makeClientRequestId,
} from '../utils/format.ts';
import {
  formatPromptPayDisplay,
  generatePromptPayPayload,
  getPromptPayTargetTag,
  isValidPromptPayId,
  sanitizePromptPayId,
} from '../utils/promptpay.ts';
import {ProductThumbnail} from './ProductThumbnail.tsx';

interface PosViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

interface CartLine {
  product: Product;
  quantity: number;
  itemDiscount: number;
  isClearance: boolean;
}

interface EditItemDraft {
  productId: string;
  name: string;
  sku: string;
  unit: string;
  unitPrice: number;
  maxStock: number;
  quantity: number;
  itemDiscount: number;
  isClearance: boolean;
}

function resolveCategory(p: Product): ProductCategory {
  if (p.category && PRODUCT_CATEGORIES.includes(p.category)) return p.category;
  const n = p.name.toLowerCase();
  if (n.includes('วาฟเฟิล') || n.includes('waffle')) return 'วาฟเฟิล';
  if (n.includes('บราวนี่') || n.includes('brownie')) return 'บราวนี่';
  return 'เค้ก';
}

const CHANNEL_OPTIONS: Array<{
  id: PaymentChannel;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'เงินสด', label: 'เงินสด', icon: Banknote},
  {id: 'โอน', label: 'สแกนพร้อมเพย์ / โอน', icon: QrCode},
  {id: 'อื่น ๆ', label: 'อื่น ๆ', icon: CreditCard},
];

export const PosView: React.FC<PosViewProps> = ({data, onDataChange}) => {
  const today = getTodayISO();
  const [activeTab, setActiveTab] = useState<'pos' | 'history'>('pos');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ProductCategory>('all');
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'ready' | 'low'>('all');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [billDiscountStr, setBillDiscountStr] = useState('0');
  const [paymentChannel, setPaymentChannel] = useState<PaymentChannel>('เงินสด');
  const [cashReceivedStr, setCashReceivedStr] = useState('');
  const [saleDate, setSaleDate] = useState(today);
  const [note, setNote] = useState('');
  const [showExtraFields, setShowExtraFields] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Receipt modal, edit modal & void modal
  const [receiptSale, setReceiptSale] = useState<SaleRecord | null>(null);
  const [voidTarget, setVoidTarget] = useState<SaleRecord | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('');

  const [editTarget, setEditTarget] = useState<SaleRecord | null>(null);
  const [editItems, setEditItems] = useState<EditItemDraft[]>([]);
  const [editBillDiscountStr, setEditBillDiscountStr] = useState('0');
  const [editChannel, setEditChannel] = useState<PaymentChannel>('เงินสด');
  const [editCashReceivedStr, setEditCashReceivedStr] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // PromptPay QR state
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [editingPromptPay, setEditingPromptPay] = useState(false);
  const [ppIdInput, setPpIdInput] = useState(data.settings.promptPayId || '');
  const [ppNameInput, setPpNameInput] = useState(data.settings.promptPayName || '');
  const [savingPromptPay, setSavingPromptPay] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);

  useEffect(() => {
    setPpIdInput(data.settings.promptPayId || '');
    setPpNameInput(data.settings.promptPayName || '');
  }, [data.settings.promptPayId, data.settings.promptPayName]);

  // Identify products that have older carryover batches (FIFO)
  const carryoverBatchByProduct = useMemo(() => {
    const map = new Map<string, {qty: number; oldestDate: string}>();
    for (const b of data.productions) {
      const rem = b.remainingQty ?? b.goodQty;
      if (rem > 0 && b.date < today) {
        const cur = map.get(b.productId);
        if (!cur) {
          map.set(b.productId, {qty: rem, oldestDate: b.date});
        } else {
          cur.qty += rem;
          if (b.date < cur.oldestDate) cur.oldestDate = b.date;
        }
      }
    }
    return map;
  }, [data.productions, today]);

  // Today's quick counter stats
  const todayStats = useMemo(() => {
    const todayCompleted = data.sales.filter(
      (s) => s.status === 'completed' && s.date === today
    );
    const netTotal = round2(todayCompleted.reduce((s, r) => s + r.netTotal, 0));
    const units = todayCompleted.reduce(
      (s, r) => s + r.items.reduce((isum, it) => isum + it.quantity, 0),
      0
    );
    return {
      orders: todayCompleted.length,
      netTotal,
      units,
    };
  }, [data.sales, today]);

  const activeCategoryCounts = useMemo(() => {
    const counts: Record<'all' | ProductCategory, number> = {
      all: 0,
      วาฟเฟิล: 0,
      เค้ก: 0,
      บราวนี่: 0,
    };
    for (const p of data.products) {
      if (!p.active) continue;
      counts.all += 1;
      counts[resolveCategory(p)] += 1;
    }
    return counts;
  }, [data.products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products
      .filter((p) => p.active)
      .filter((p) =>
        categoryFilter === 'all' ? true : resolveCategory(p) === categoryFilter
      )
      .filter((p) => {
        if (stockFilter === 'ready') return p.stockQty > 0;
        if (stockFilter === 'low') return p.stockQty > 0 && p.stockQty <= p.minStockQty;
        return true;
      })
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.flavorOrVariant || '').toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
  }, [data.products, categoryFilter, search, stockFilter]);

  const totalCartUnits = useMemo(
    () => cart.reduce((s, line) => s + line.quantity, 0),
    [cart]
  );

  const grossTotal = useMemo(
    () =>
      round2(
        cart.reduce(
          (s, line) => s + round2(line.quantity * line.product.sellingPrice),
          0
        )
      ),
    [cart]
  );

  const totalItemDiscounts = useMemo(
    () =>
      round2(
        cart.reduce((s, line) => {
          const lineGross = round2(line.quantity * line.product.sellingPrice);
          return s + Math.min(lineGross, Math.max(0, round2(line.itemDiscount)));
        }, 0)
      ),
    [cart]
  );

  const afterItemDiscount = round2(grossTotal - totalItemDiscounts);
  const billDiscount = Math.max(0, round2(Number(billDiscountStr) || 0));
  const totalDiscount = round2(totalItemDiscounts + billDiscount);
  const netTotal = Math.max(0, round2(grossTotal - totalDiscount));
  const cashReceived =
    paymentChannel === 'เงินสด'
      ? cashReceivedStr === ''
        ? netTotal
        : Number(cashReceivedStr) || 0
      : netTotal;
  const changeAmount =
    paymentChannel === 'เงินสด' ? round2(cashReceived - netTotal) : 0;

  const activePromptPayId = sanitizePromptPayId(data.settings.promptPayId || '');
  const hasValidPromptPay =
    activePromptPayId.length > 0 && isValidPromptPayId(activePromptPayId);
  const promptPayTargetMeta = useMemo(() => {
    if (!hasValidPromptPay) return null;
    try {
      return getPromptPayTargetTag(activePromptPayId);
    } catch {
      return null;
    }
  }, [hasValidPromptPay, activePromptPayId]);

  useEffect(() => {
    let cancelled = false;
    if ((paymentChannel !== 'โอน' && !showQrModal) || !hasValidPromptPay) {
      setQrDataUrl(null);
      setQrError(null);
      return;
    }
    try {
      const payload = generatePromptPayPayload(activePromptPayId, netTotal);
      QRCode.toDataURL(payload, {
        width: 300,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: {
          dark: '#2C1E16',
          light: '#FFFFFF',
        },
      })
        .then((url) => {
          if (!cancelled) {
            setQrDataUrl(url);
            setQrError(null);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setQrDataUrl(null);
            setQrError('ไม่สามารถสร้างภาพ QR Code ได้');
          }
        });
    } catch (err) {
      setQrDataUrl(null);
      setQrError(err instanceof Error ? err.message : 'หมายเลขพร้อมเพย์ไม่ถูกต้อง');
    }
    return () => {
      cancelled = true;
    };
  }, [paymentChannel, showQrModal, hasValidPromptPay, activePromptPayId, netTotal]);

  const addToCart = (product: Product) => {
    setError(null);
    setSuccessMsg(null);
    if (product.stockQty <= 0) {
      setError(`"${product.name}" สินค้าหมดสต็อก กรุณาบันทึกการผลิตเพิ่มก่อนขาย`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        if (existing.quantity + 1 > product.stockQty) {
          setError(`"${product.name}" คงเหลือพร้อมขายเพียง ${product.stockQty} ${product.unit || 'ชิ้น'}`);
          return prev;
        }
        return prev.map((l) =>
          l.product.id === product.id ? {...l, quantity: l.quantity + 1} : l
        );
      }
      return [...prev, {product, quantity: 1, itemDiscount: 0, isClearance: false}];
    });
  };

  const updateCartQty = (productId: string, nextQty: number) => {
    setError(null);
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((l) => l.product.id !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((l) => {
        if (l.product.id !== productId) return l;
        if (nextQty > l.product.stockQty) {
          setError(`"${l.product.name}" มีสต็อกพร้อมขายเพียง ${l.product.stockQty} ${l.product.unit || 'ชิ้น'}`);
          return l;
        }
        const maxDisc = round2(nextQty * l.product.sellingPrice);
        return {
          ...l,
          quantity: nextQty,
          itemDiscount: Math.min(l.itemDiscount, maxDisc),
        };
      })
    );
  };

  const updateCartLineDiscount = (
    productId: string,
    nextDiscount: number,
    isClearance?: boolean
  ) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.product.id !== productId) return l;
        const maxDisc = round2(l.quantity * l.product.sellingPrice);
        const clamped = Math.min(maxDisc, Math.max(0, round2(nextDiscount)));
        return {
          ...l,
          itemDiscount: clamped,
          isClearance:
            isClearance !== undefined ? isClearance : clamped > 0 || l.isClearance,
        };
      })
    );
  };

  const handleSavePromptPay = async () => {
    setError(null);
    setSuccessMsg(null);
    const cleaned = sanitizePromptPayId(ppIdInput);
    if (!cleaned) {
      setError('กรุณากรอกหมายเลขพร้อมเพย์ (เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน 13 หลัก)');
      return;
    }
    if (!isValidPromptPayId(cleaned)) {
      setError(
        'หมายเลขพร้อมเพย์ไม่ถูกต้อง (รองรับเบอร์มือถือ 10 หลักขึ้นต้น 0, เลขบัตร 13 หลัก หรือ e-Wallet 15 หลัก)'
      );
      return;
    }
    setSavingPromptPay(true);
    try {
      const updated = await api.updateSettings({
        ...data.settings,
        promptPayId: cleaned,
        promptPayName: ppNameInput.trim(),
      });
      onDataChange(updated);
      setEditingPromptPay(false);
      setSuccessMsg(`บันทึกหมายเลขพร้อมเพย์ ${formatPromptPayDisplay(cleaned)} เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกหมายเลขพร้อมเพย์ได้');
    } finally {
      setSavingPromptPay(false);
    }
  };

  const executeCheckout = async () => {
    if (submitting) return;
    setError(null);
    setSuccessMsg(null);
    if (cart.length === 0) {
      setError('กรุณาเลือกสินค้าลงตะกร้าก่อนชำระเงิน');
      return;
    }
    if (billDiscount > afterItemDiscount) {
      setError('ส่วนลดท้ายบิลต้องไม่เกินยอดหลังหักส่วนลดรายชิ้น');
      return;
    }
    if (paymentChannel === 'เงินสด' && cashReceived < netTotal) {
      setError('ยอดรับเงินสดน้อยกว่ายอดสุทธิที่ต้องชำระ');
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.createSale({
        items: cart.map((c) => ({
          productId: c.product.id,
          quantity: c.quantity,
          itemDiscount: c.itemDiscount,
          isClearance: c.isClearance || c.itemDiscount > 0,
        })),
        billDiscount,
        discount: totalDiscount,
        paymentChannel,
        cashReceived: paymentChannel === 'เงินสด' ? cashReceived : netTotal,
        date: saleDate,
        note,
        clientRequestId: makeClientRequestId(),
      });
      onDataChange(res.data);
      setCart([]);
      setBillDiscountStr('0');
      setCashReceivedStr('');
      setNote('');
      setShowQrModal(false);
      setReceiptSale(res.sale);
      setSuccessMsg(`บันทึกการขายสำเร็จ เลขที่ใบเสร็จ ${res.sale.receiptNo}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการขายได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeCheckout();
  };

  const handleConfirmVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voidTarget) return;
    setVoiding(true);
    setError(null);
    try {
      const updated = await api.voidSale(voidTarget.id, voidReason);
      onDataChange(updated);
      setVoidTarget(null);
      setVoidReason('');
      setSuccessMsg(`ยกเลิกรายการขาย ${voidTarget.receiptNo} และคืนสต็อกเรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถยกเลิกรายการขายได้');
    } finally {
      setVoiding(false);
    }
  };

  const openEditModal = (sale: SaleRecord) => {
    const prodMap = new Map(data.products.map((p) => [p.id, p]));
    setEditTarget(sale);
    setEditItems(
      sale.items.map((it) => {
        const prod = prodMap.get(it.productId);
        return {
          productId: it.productId,
          name: it.name,
          sku: it.sku,
          unit: it.unit || prod?.unit || 'ชิ้น',
          unitPrice: it.unitPrice,
          maxStock: (prod?.stockQty ?? 0) + it.quantity,
          quantity: it.quantity,
          itemDiscount: it.itemDiscount || 0,
          isClearance: Boolean(it.isClearance),
        };
      })
    );
    setEditBillDiscountStr(String(sale.billDiscount ?? Math.max(0, sale.discount - sale.items.reduce((s, i) => s + (i.itemDiscount || 0), 0))));
    setEditChannel(sale.paymentChannel);
    setEditCashReceivedStr(String(sale.cashReceived));
    setEditNote(sale.note || '');
    setEditReason('');
    setError(null);
  };

  const editPreview = useMemo(() => {
    const activeLines = editItems.filter((it) => it.quantity > 0);
    const gross = round2(
      activeLines.reduce((s, it) => s + round2(it.unitPrice * it.quantity), 0)
    );
    const itemDisc = round2(
      activeLines.reduce(
        (s, it) =>
          s + Math.min(round2(it.unitPrice * it.quantity), Math.max(0, it.itemDiscount)),
        0
      )
    );
    const bDisc = Math.max(0, round2(Number(editBillDiscountStr) || 0));
    const net = Math.max(0, round2(gross - itemDisc - bDisc));
    return {gross, itemDisc, bDisc, net};
  }, [editItems, editBillDiscountStr]);

  const handleSaveEditSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    const validItems = editItems.filter((it) => it.quantity > 0);
    if (validItems.length === 0) {
      setError('บิลขายต้องมีสินค้าอย่างน้อย 1 รายการ (หากต้องการยกเลิกทั้งบิลให้ใช้ปุ่ม "ยกเลิกบิล")');
      return;
    }
    setSavingEdit(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await api.editSale(editTarget.id, {
        items: validItems.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          itemDiscount: it.itemDiscount,
          isClearance: it.isClearance,
        })),
        billDiscount: editPreview.bDisc,
        paymentChannel: editChannel,
        cashReceived:
          editChannel === 'เงินสด'
            ? Math.max(editPreview.net, Number(editCashReceivedStr) || editPreview.net)
            : editPreview.net,
        note: editNote,
        reason: editReason,
        clientRequestId: makeClientRequestId(),
      });
      onDataChange(updated);
      const nextReceipt = updated.sales.find((s) => s.id === editTarget.id) || null;
      setEditTarget(null);
      setReceiptSale(nextReceipt);
      setSuccessMsg(`แก้ไขใบเสร็จ ${editTarget.receiptNo} และปรับปรุงสต็อก/บัญชีเรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถแก้ไขใบเสร็จได้');
    } finally {
      setSavingEdit(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    return data.sales.filter(
      (s) =>
        !q ||
        s.receiptNo.toLowerCase().includes(q) ||
        s.cashierName.toLowerCase().includes(q) ||
        s.items.some((i) => i.name.toLowerCase().includes(q))
    );
  }, [data.sales, historyFilter]);

  return (
    <div className="space-y-5">
      {/* Premium Top POS Bar */}
      <div className="bg-white border border-[#E7DFD3] rounded-2xl p-4 sm:px-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 no-print">
        <div className="flex flex-wrap items-center gap-4 sm:gap-6">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#2C1E16]">
              จุดขายหน้าร้านรายชิ้น (POS)
            </h1>
            <p className="text-sm text-[#6E5849] mt-1 flex flex-wrap items-center gap-x-2">
              <span>ยอดขายวันนี้</span>
              <span className="font-mono-num font-extrabold text-base text-[#EA580C]">
                {formatTHB(todayStats.netTotal)}
              </span>
              <span className="text-[#C4B2A0]">·</span>
              <span className="font-mono-num font-bold text-[#2C1E16]">
                {formatNumber(todayStats.orders)} บิล
              </span>
              <span className="text-[#C4B2A0]">·</span>
              <span className="font-mono-num font-bold text-[#2C1E16]">
                {formatNumber(todayStats.units)} ชิ้น
              </span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#F4EFE6] rounded-xl self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('pos')}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'pos'
                ? 'bg-white text-[#2C1E16] shadow-sm'
                : 'text-[#6E5849] hover:text-[#2C1E16]'
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            <span>ขายหน้าร้าน</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-white text-[#2C1E16] shadow-sm'
                : 'text-[#6E5849] hover:text-[#2C1E16]'
            }`}
          >
            <History className="w-4 h-4" />
            <span>ประวัติใบเสร็จ ({data.sales.length})</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm flex items-center gap-2 no-print">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="p-3.5 rounded-xl bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-sm flex items-center gap-2 no-print">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {activeTab === 'pos' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start no-print">
          {/* LEFT: Product Menu Showcase */}
          <div data-tour="pos-product-grid" className="lg:col-span-7 xl:col-span-8 space-y-4">
            {/* 3-Category Filter Strip (Mobile-Friendly Large Tap Buttons) */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  {id: 'all', label: 'ทั้งหมด'},
                  {id: 'วาฟเฟิล', label: 'วาฟเฟิล'},
                  {id: 'เค้ก', label: 'เค้ก'},
                  {id: 'บราวนี่', label: 'บราวนี่'},
                ] as const
              ).map((cat) => {
                const isActive = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#EA580C] text-white border-[#EA580C]'
                        : 'bg-white text-[#2C1E16] border-[#E7DFD3] hover:bg-[#FAF7F2]'
                    }`}
                  >
                    {cat.label}{' '}
                    <span
                      className={`font-mono-num text-xs ${
                        isActive ? 'text-white/90' : 'text-[#9A8473]'
                      }`}
                    >
                      ({activeCategoryCounts[cat.id]})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Search & Quick Stock Filter */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#9A8473] absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ค้นหาชื่อขนม รสชาติ ไส้ หรือ SKU..."
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#E0D5C5] rounded-xl text-sm focus:outline-none focus:border-[#EA580C]"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-white border border-[#E0D5C5] rounded-xl self-start">
                {(
                  [
                    {id: 'all', label: 'ทุกสถานะ'},
                    {id: 'ready', label: 'พร้อมขาย'},
                    {id: 'low', label: 'ใกล้หมด'},
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStockFilter(f.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                      stockFilter === f.id
                        ? 'bg-[#2C1E16] text-white'
                        : 'text-[#6E5849] hover:text-[#2C1E16]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredProducts.length === 0 ? (
              <div className="bg-white border border-[#E7DFD3] rounded-2xl p-12 text-center text-sm text-[#6E5849]">
                ไม่พบสินค้าพร้อมขายตามหมวดหรือตัวกรองที่เลือก
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5 sm:gap-4">
                {filteredProducts.map((product) => {
                  const inCart = cart.find((c) => c.product.id === product.id)?.quantity ?? 0;
                  const outOfStock = product.stockQty <= 0;
                  const isLow = product.stockQty > 0 && product.stockQty <= product.minStockQty;
                  const carryover = carryoverBatchByProduct.get(product.id);
                  const cat = resolveCategory(product);
                  const unitLabel = product.unit || 'ชิ้น';

                  return (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={outOfStock}
                      className={`group text-left bg-white border rounded-2xl overflow-hidden transition-all flex flex-col cursor-pointer active:scale-[0.98] ${
                        outOfStock
                          ? 'border-[#EFE8DC] opacity-55 cursor-not-allowed'
                          : inCart > 0
                            ? 'border-[#EA580C] ring-2 ring-[#EA580C]/20'
                            : 'border-[#E7DFD3] hover:border-[#EA580C]/60 hover:shadow-sm'
                      }`}
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#FAF7F2]">
                        <ProductThumbnail
                          src={product.imageUrl}
                          alt={product.name}
                          className="w-full h-full rounded-none border-0 transition-transform duration-300 group-hover:scale-105"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 via-black/20 to-transparent pointer-events-none" />
                        <div className="absolute top-2 left-2">
                          <span className="px-2 py-0.5 bg-white/90 text-[#2C1E16] text-[10px] font-bold rounded-md">
                            {cat}
                          </span>
                        </div>
                        <div className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between text-white">
                          <span className="text-lg sm:text-xl font-extrabold font-mono-num tracking-tight drop-shadow-sm">
                            {formatExactTHB(product.sellingPrice)}
                          </span>
                          {inCart > 0 && (
                            <span className="px-2.5 py-0.5 bg-[#EA580C] text-white text-xs font-extrabold rounded-md font-mono-num">
                              ×{inCart}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-3.5 flex-1 flex flex-col justify-between gap-1.5 w-full">
                        <div>
                          <h3 className="text-sm font-bold text-[#2C1E16] line-clamp-1">
                            {product.name}
                          </h3>
                          {product.flavorOrVariant && (
                            <p className="text-xs font-medium text-[#EA580C] line-clamp-1">
                              {product.flavorOrVariant}
                            </p>
                          )}
                        </div>

                        {carryover && !outOfStock && (
                          <p className="text-[11px] font-semibold text-[#B45309] bg-[#FFFBEB] border border-[#FDE68A] rounded px-1.5 py-0.5">
                            มีของค้างวันก่อน {formatNumber(carryover.qty)} {unitLabel} (ขายก่อน)
                          </p>
                        )}

                        <div className="flex items-center justify-between text-xs pt-0.5">
                          <span className="text-[#9A8473] font-mono-num">{product.sku}</span>
                          <span
                            className={`font-semibold font-mono-num ${
                              outOfStock
                                ? 'text-[#B91C1C]'
                                : isLow
                                  ? 'text-[#B45309]'
                                  : 'text-[#15803D]'
                            }`}
                          >
                            {outOfStock
                              ? 'หมดสต็อก'
                              : `เหลือ ${formatNumber(product.stockQty)} ${unitLabel}`}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT: Premium Cashier Checkout Panel */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-5 xl:col-span-4 bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden sticky top-4"
          >
            {/* Dark Espresso Order Header */}
            <div className="bg-[#2C1E16] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShoppingBag className="w-4 h-4 text-[#FDBA74]" />
                <span className="font-bold text-sm">รายการสั่งซื้อปัจจุบัน</span>
                {totalCartUnits > 0 && (
                  <span className="text-xs text-[#FDBA74] font-mono-num">
                    ({totalCartUnits} ชิ้น)
                  </span>
                )}
              </div>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCart([])}
                  className="text-xs text-[#FCA5A5] hover:text-white cursor-pointer"
                >
                  ล้างตะกร้า
                </button>
              )}
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Cart Items */}
              {cart.length === 0 ? (
                <div className="py-12 text-center space-y-1.5 bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
                  <ShoppingCart className="w-7 h-7 text-[#C4B2A0] mx-auto" />
                  <p className="text-sm font-medium text-[#6E5849]">
                    ยังไม่มีสินค้าในรายการ
                  </p>
                  <p className="text-xs text-[#9A8473]">
                    แตะที่การ์ดขนมด้านซ้ายเพื่อเพิ่มลงตะกร้า
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFE8DC] max-h-80 overflow-y-auto pr-1">
                  {cart.map((line) => {
                    const lineGross = round2(line.product.sellingPrice * line.quantity);
                    const lineNet = Math.max(0, round2(lineGross - line.itemDiscount));
                    return (
                      <div key={line.product.id} className="py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2.5">
                          <ProductThumbnail
                            src={line.product.imageUrl}
                            alt={line.product.name}
                            className="w-10 h-10 rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[#2C1E16] truncate">
                              {line.product.name}
                            </p>
                            <p className="text-xs text-[#6E5849] font-mono-num">
                              {formatExactTHB(line.product.sellingPrice)} × {line.quantity} ={' '}
                              <span className="font-semibold text-[#2C1E16]">
                                {formatExactTHB(lineNet)}
                              </span>
                              {line.itemDiscount > 0 && (
                                <span className="ml-1 text-[#B91C1C]">
                                  (ลด {formatExactTHB(line.itemDiscount)})
                                </span>
                              )}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.product.id, line.quantity - 1)}
                              className="w-10 h-10 rounded-lg border border-[#E0D5C5] bg-[#FAF7F2] flex items-center justify-center hover:bg-[#EFE8DC] cursor-pointer"
                              aria-label="ลดจำนวน"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={line.product.stockQty}
                              value={line.quantity}
                              onChange={(e) =>
                                updateCartQty(line.product.id, Math.max(0, Number(e.target.value)))
                              }
                              className="w-11 h-10 text-center text-sm font-bold font-mono-num border border-[#E0D5C5] rounded-lg"
                            />
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.product.id, line.quantity + 1)}
                              className="w-10 h-10 rounded-lg border border-[#E0D5C5] bg-[#FAF7F2] flex items-center justify-center hover:bg-[#EFE8DC] cursor-pointer"
                              aria-label="เพิ่มจำนวน"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCartQty(line.product.id, 0)}
                              className="w-8 h-10 rounded-lg text-[#9A8473] hover:text-[#B91C1C] flex items-center justify-center cursor-pointer"
                              aria-label="ลบรายการ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Per-item discount & clearance tag */}
                        <div className="flex items-center justify-between gap-2 pl-12 text-xs">
                          <label className="inline-flex items-center gap-1.5 text-[#6E5849] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={line.isClearance}
                              onChange={(e) =>
                                updateCartLineDiscount(
                                  line.product.id,
                                  line.itemDiscount,
                                  e.target.checked
                                )
                              }
                              className="rounded border-[#E0D5C5] text-[#EA580C]"
                            />
                            <Tag className="w-3 h-3 text-[#EA580C]" />
                            <span>ลดระบาย/เคลียร์</span>
                          </label>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[11px] text-[#6E5849]">ลดรายการนี้</span>
                            <input
                              type="number"
                              min={0}
                              max={lineGross}
                              step="1"
                              value={line.itemDiscount === 0 ? '' : line.itemDiscount}
                              placeholder="0"
                              onChange={(e) =>
                                updateCartLineDiscount(
                                  line.product.id,
                                  Number(e.target.value) || 0
                                )
                              }
                              className="w-16 px-2 py-1 bg-[#FAF7F2] border border-[#E0D5C5] rounded text-right font-mono-num text-xs"
                            />
                            <span className="text-[11px] text-[#6E5849]">฿</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Billing Summary */}
              <div className="space-y-3 pt-3 border-t border-[#EFE8DC] text-sm">
                <div className="flex justify-between items-baseline text-[#6E5849]">
                  <span>
                    ยอดรวมราคาเต็ม{' '}
                    {cart.length > 0 && (
                      <span className="text-xs text-[#9A8473] font-mono-num">
                        ({formatNumber(cart.length)} รายการ · {formatNumber(totalCartUnits)} ชิ้น)
                      </span>
                    )}
                  </span>
                  <span className="font-mono-num font-semibold text-[#2C1E16]">
                    {formatExactTHB(grossTotal)}
                  </span>
                </div>

                {totalItemDiscounts > 0 && (
                  <div className="flex justify-between items-baseline text-[#B91C1C] text-xs">
                    <span>ส่วนลดรายชิ้นรวม</span>
                    <span className="font-mono-num font-semibold">
                      -{formatExactTHB(totalItemDiscounts)}
                    </span>
                  </div>
                )}

                {/* Bill Discount + Quick Buttons */}
                <div data-tour="pos-discount" className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[#6E5849] whitespace-nowrap">
                      ส่วนลดท้ายบิล (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="1"
                      value={billDiscountStr}
                      onChange={(e) => setBillDiscountStr(e.target.value)}
                      className="w-28 px-3 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-right font-mono-num font-bold text-sm"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    {[0, 10, 20, 50].map((dVal) => (
                      <button
                        key={dVal}
                        type="button"
                        onClick={() => setBillDiscountStr(String(dVal))}
                        className={`px-2.5 py-1 text-[11px] rounded border cursor-pointer font-mono-num font-semibold ${
                          Number(billDiscountStr) === dVal
                            ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                            : 'bg-[#FAF7F2] text-[#6E5849] border-[#E0D5C5] hover:bg-[#EFE8DC]'
                        }`}
                      >
                        {dVal === 0 ? 'ไม่ลด' : `-${dVal}฿`}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Grand Net Total Highlight */}
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-base text-[#9A3412]">ยอดสุทธิที่ต้องชำระ</span>
                    <span className="text-3xl font-extrabold text-[#EA580C] font-mono-num tracking-tight">
                      {formatExactTHB(netTotal)}
                    </span>
                  </div>
                  {cart.length > 0 && totalDiscount > 0 && (
                    <p className="text-[11px] text-[#9A3412]/80 text-right font-mono-num">
                      ยอดเต็ม {formatExactTHB(grossTotal)} − ส่วนลดรวม{' '}
                      {formatExactTHB(totalDiscount)}
                    </p>
                  )}
                </div>

                {/* Payment Channel Selector */}
                <div data-tour="pos-payment-channel">
                  <label className="block text-xs font-semibold text-[#6E5849] mb-1.5">
                    ช่องทางรับชำระเงิน
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CHANNEL_OPTIONS.map((ch) => {
                      const Icon = ch.icon;
                      const active = paymentChannel === ch.id;
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setPaymentChannel(ch.id)}
                          className={`min-h-[54px] py-2.5 px-2 rounded-xl border text-xs font-semibold flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                              : 'bg-[#FAF7F2] text-[#6E5849] border-[#E0D5C5] hover:text-[#2C1E16]'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span>{ch.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cash Tender & Quick Denominations */}
                {paymentChannel === 'เงินสด' && (
                  <div className="bg-[#FAF7F2] p-3.5 rounded-xl border border-[#EFE8DC] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#2C1E16]">
                        รับเงินสดมา (บาท)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        placeholder={String(Math.round(netTotal))}
                        value={cashReceivedStr}
                        onChange={(e) => setCashReceivedStr(e.target.value)}
                        className="w-32 px-3 py-1.5 bg-white border border-[#E0D5C5] rounded-lg text-right font-mono-num font-bold text-lg"
                      />
                    </div>

                    <div className="grid grid-cols-4 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setCashReceivedStr('')}
                        className="py-2 text-xs font-medium bg-white border border-[#E0D5C5] hover:bg-[#EFE8DC] rounded-lg text-[#2C1E16] cursor-pointer"
                      >
                        รับพอดี
                      </button>
                      {[100, 500, 1000].map((bill) => (
                        <button
                          key={bill}
                          type="button"
                          onClick={() => setCashReceivedStr(String(bill))}
                          className="py-2 text-xs font-mono-num font-bold bg-white border border-[#E0D5C5] hover:bg-[#EFE8DC] rounded-lg text-[#2C1E16] cursor-pointer"
                        >
                          {bill}฿
                        </button>
                      ))}
                    </div>

                    <div className="flex items-baseline justify-between pt-2 border-t border-[#E7DFD3]">
                      <span className="text-xs font-semibold text-[#6E5849]">เงินทอนลูกค้า</span>
                      <span
                        className={`text-2xl font-extrabold font-mono-num tracking-tight ${
                          changeAmount < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {formatTHB(changeAmount)}
                      </span>
                    </div>
                  </div>
                )}

                {/* PromptPay QR Scan Panel */}
                {paymentChannel === 'โอน' && (
                  <div className="bg-[#FAF7F2] rounded-xl border border-[#E0D5C5] overflow-hidden">
                    {!hasValidPromptPay || editingPromptPay ? (
                      <div className="p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[#2C1E16]">
                            <QrCode className="w-4 h-4 text-[#003D6B]" />
                            <span>
                              {hasValidPromptPay
                                ? 'แก้ไขหมายเลขพร้อมเพย์ร้าน'
                                : 'ตั้งค่าหมายเลขพร้อมเพย์เพื่อสร้าง QR สแกนรับเงิน'}
                            </span>
                          </div>
                          {hasValidPromptPay && (
                            <button
                              type="button"
                              onClick={() => {
                                setPpIdInput(data.settings.promptPayId || '');
                                setPpNameInput(data.settings.promptPayName || '');
                                setEditingPromptPay(false);
                              }}
                              className="text-[11px] text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
                            >
                              ยกเลิก
                            </button>
                          )}
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#6E5849] mb-1">
                            เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={ppIdInput}
                            onChange={(e) => setPpIdInput(e.target.value)}
                            placeholder="เช่น 0812345678"
                            className="w-full px-3 py-2 bg-white border border-[#E0D5C5] rounded-lg text-sm font-mono-num focus:outline-none focus:border-[#003D6B]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium text-[#6E5849] mb-1">
                            ชื่อบัญชีพร้อมเพย์ (ไม่บังคับ)
                          </label>
                          <input
                            type="text"
                            value={ppNameInput}
                            onChange={(e) => setPpNameInput(e.target.value)}
                            placeholder={data.settings.storeName}
                            className="w-full px-3 py-2 bg-white border border-[#E0D5C5] rounded-lg text-sm focus:outline-none focus:border-[#003D6B]"
                          />
                        </div>

                        <button
                          type="button"
                          onClick={handleSavePromptPay}
                          disabled={savingPromptPay}
                          className="w-full py-2 px-3 bg-[#003D6B] hover:bg-[#002B4D] disabled:opacity-50 text-white text-xs font-bold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>
                            {savingPromptPay ? 'กำลังบันทึก...' : 'บันทึกหมายเลขพร้อมเพย์'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <div>
                        <div className="bg-[#003D6B] text-white px-3.5 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <QrCode className="w-4 h-4 text-[#7DD3FC]" />
                            <span className="text-xs font-bold tracking-wide">
                              THAI QR · พร้อมเพย์
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingPromptPay(true)}
                              className="px-2 py-1 text-[11px] bg-white/15 hover:bg-white/25 rounded text-white inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>แก้ไขเลข</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowQrModal(true)}
                              className="px-2 py-1 text-[11px] bg-[#EA580C] hover:bg-[#C2410C] rounded text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Maximize2 className="w-3 h-3" />
                              <span>ขยายจอ</span>
                            </button>
                          </div>
                        </div>

                        <div className="p-3.5 flex flex-col items-center text-center space-y-2">
                          {qrError ? (
                            <p className="text-xs text-[#B91C1C] py-6">{qrError}</p>
                          ) : qrDataUrl ? (
                            <button
                              type="button"
                              onClick={() => setShowQrModal(true)}
                              className="bg-white p-2.5 rounded-xl border border-[#E7DFD3] shadow-xs hover:border-[#003D6B] transition-colors cursor-pointer"
                            >
                              <img
                                src={qrDataUrl}
                                alt="QR Code พร้อมเพย์"
                                className="w-44 h-44 object-contain"
                              />
                            </button>
                          ) : (
                            <div className="w-44 h-44 flex items-center justify-center bg-white rounded-xl border border-[#E7DFD3] text-xs text-[#6E5849]">
                              กำลังสร้าง QR Code...
                            </div>
                          )}

                          <div className="space-y-1 w-full">
                            <p className="text-base font-extrabold font-mono-num text-[#003D6B]">
                              {netTotal > 0
                                ? `ยอดสแกนจริง ${formatExactTHB(netTotal)}`
                                : 'QR พร้อมเพย์ (เลือกสินค้าเพื่อระบุยอดอัตโนมัติ)'}
                            </p>
                            {cart.length > 0 && (
                              <div className="bg-white border border-[#EFE8DC] rounded-lg px-2.5 py-2 text-left text-[11px] space-y-1 my-1.5">
                                {cart.map((line) => {
                                  const lGross = round2(
                                    line.product.sellingPrice * line.quantity
                                  );
                                  const lNet = Math.max(0, round2(lGross - line.itemDiscount));
                                  return (
                                    <div
                                      key={line.product.id}
                                      className="flex justify-between gap-2 text-[#2C1E16]"
                                    >
                                      <span className="truncate">
                                        {line.product.name} ×{line.quantity}
                                        {line.itemDiscount > 0
                                          ? ` (ลด ${formatExactTHB(line.itemDiscount)})`
                                          : ''}
                                      </span>
                                      <span className="font-mono-num font-semibold shrink-0">
                                        {formatExactTHB(lNet)}
                                      </span>
                                    </div>
                                  );
                                })}
                                {billDiscount > 0 && (
                                  <div className="flex justify-between gap-2 text-[#B91C1C] border-t border-[#F4EFE6] pt-1">
                                    <span>ส่วนลดท้ายบิล</span>
                                    <span className="font-mono-num">
                                      -{formatExactTHB(billDiscount)}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}
                            <p className="text-xs font-semibold text-[#2C1E16]">
                              {data.settings.promptPayName || data.settings.storeName}
                            </p>
                            <p className="text-[11px] text-[#6E5849] font-mono-num">
                              {promptPayTargetMeta?.label}: {formatPromptPayDisplay(activePromptPayId)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Collapsible Date & Note */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowExtraFields((v) => !v)}
                    className="text-xs text-[#6E5849] hover:text-[#2C1E16] underline cursor-pointer"
                  >
                    {showExtraFields
                      ? 'ซ่อนวันที่ / หมายเหตุ'
                      : `กำหนดวันที่ขาย (${saleDate}) หรือเพิ่มหมายเหตุ`}
                  </button>
                  {showExtraFields && (
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      <div>
                        <label className="block text-[11px] text-[#6E5849] mb-1">
                          วันที่ขาย
                        </label>
                        <input
                          type="date"
                          value={saleDate}
                          onChange={(e) => setSaleDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-[#6E5849] mb-1">
                          หมายเหตุ
                        </label>
                        <input
                          type="text"
                          value={note}
                          onChange={(e) => setNote(e.target.value)}
                          placeholder="เช่น ลูกค้าประจำ"
                          className="w-full px-2.5 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentChannel('โอน');
                      setShowQrModal(true);
                    }}
                    className="sm:col-span-2 min-h-[48px] py-3.5 px-3 bg-[#003D6B] hover:bg-[#002B4D] text-white font-bold text-sm rounded-xl transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4 text-[#7DD3FC]" />
                    <span>แสดง QR รับเงิน</span>
                  </button>
                  <button
                    type="submit"
                    data-tour="pos-checkout-btn"
                    disabled={submitting || cart.length === 0}
                    className="sm:col-span-3 min-h-[48px] py-3.5 px-4 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white font-bold text-base rounded-xl transition-colors cursor-pointer"
                  >
                    {submitting
                      ? 'กำลังออกใบเสร็จ...'
                      : `รับชำระเงิน ${formatExactTHB(netTotal)}`}
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      ) : (
        /* Sales History Table */
        <div className="bg-white border border-[#E7DFD3] rounded-2xl overflow-hidden no-print">
          <div className="p-4 sm:p-5 border-b border-[#EFE8DC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-base font-bold text-[#2C1E16]">
              ประวัติการขาย ใบเสร็จ และการแก้ไข/ยกเลิกบิล
            </h2>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-[#9A8473] absolute left-3 top-2.5" />
              <input
                type="text"
                value={historyFilter}
                onChange={(e) => setHistoryFilter(e.target.value)}
                placeholder="ค้นหาเลขใบเสร็จ หรือชื่อขนม..."
                className="w-full pl-9 pr-3 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-xl text-sm"
              />
            </div>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-12 text-center text-sm text-[#6E5849]">
              ไม่พบประวัติการขาย
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">เลขที่ใบเสร็จ</th>
                    <th className="py-3 px-4 text-left font-semibold">วันที่ / เวลา</th>
                    <th className="py-3 px-4 text-left font-semibold">รายการสินค้า</th>
                    <th className="py-3 px-4 text-left font-semibold">ช่องทาง</th>
                    <th className="py-3 px-4 text-right font-semibold">ยอดสุทธิ</th>
                    <th className="py-3 px-4 text-left font-semibold">สถานะ</th>
                    <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {filteredHistory.map((sale) => (
                    <tr key={sale.id} className="hover:bg-[#FAF7F2]/60">
                      <td className="py-3 px-4 font-mono-num font-medium text-[#2C1E16] whitespace-nowrap">
                        {sale.receiptNo}
                      </td>
                      <td className="py-3 px-4 text-[#6E5849] whitespace-nowrap tabular-nums text-xs">
                        {formatThaiDateTime(sale.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-[#2C1E16]">
                        {sale.items
                          .map(
                            (i) =>
                              `${i.name}${i.flavorOrVariant ? ` (${i.flavorOrVariant})` : ''} ×${i.quantity}`
                          )
                          .join(', ')}
                        {sale.discount > 0 && (
                          <span className="ml-1.5 text-xs text-[#B91C1C] font-mono-num">
                            (ส่วนลด {formatExactTHB(sale.discount)})
                          </span>
                        )}
                        {sale.voidReason && (
                          <p className="text-xs text-[#B91C1C] mt-0.5">
                            เหตุผลยกเลิก: {sale.voidReason} (โดย {sale.voidedBy})
                          </p>
                        )}
                        {sale.auditLogs.length > 1 && (
                          <p className="text-[11px] text-[#6E5849] mt-0.5">
                            อัปเดตล่าสุด: {sale.auditLogs[sale.auditLogs.length - 1].action} —{' '}
                            {sale.auditLogs[sale.auditLogs.length - 1].note || ''}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 text-[#6E5849] whitespace-nowrap">
                        {sale.paymentChannel}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap">
                        {formatTHB(sale.netTotal)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`text-xs font-medium ${
                            sale.status === 'voided' ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {sale.status === 'voided' ? 'ยกเลิกแล้ว' : 'สำเร็จ'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setReceiptSale(sale)}
                            className="px-2.5 py-1 text-xs border border-[#E0D5C5] rounded-lg hover:bg-[#FAF7F2] text-[#2C1E16] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>ใบเสร็จ</span>
                          </button>
                          {sale.status === 'completed' && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(sale)}
                                className="px-2.5 py-1 text-xs border border-[#FED7AA] text-[#9A3412] bg-[#FFF7ED] rounded-lg hover:bg-[#FFEDD5] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>แก้ไขบิล</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setVoidTarget(sale);
                                  setVoidReason('');
                                }}
                                className="px-2.5 py-1 text-xs border border-[#FECACA] text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>ยกเลิกบิล</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Printable Receipt Modal */}
      {receiptSale && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#E7DFD3] overflow-hidden print-container my-6">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#EFE8DC] no-print">
              <h3 className="font-bold text-sm text-[#2C1E16]">ใบเสร็จรับเงินอย่างย่อ</h3>
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="p-1 text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-sm">
              <div className="text-center border-b border-dashed border-[#D6C7B8] pb-4">
                <img
                  src={data.settings.logoUrl?.trim() || DEFAULT_STORE_LOGO}
                  alt={data.settings.storeName || 'โลโก้ร้าน'}
                  className="w-16 h-16 mx-auto mb-2 object-contain rounded-xl"
                  referrerPolicy="no-referrer"
                />
                <h2 className="text-lg font-bold text-[#2C1E16]">
                  {data.settings.storeName}
                </h2>
                {data.settings.address && (
                  <p className="text-xs text-[#6E5849] mt-0.5">{data.settings.address}</p>
                )}
                {data.settings.phone && (
                  <p className="text-xs text-[#6E5849]">โทร. {data.settings.phone}</p>
                )}
                <p className="text-xs text-[#2C1E16] font-mono-num mt-2">
                  เลขที่: {receiptSale.receiptNo} · {formatThaiDateTime(receiptSale.createdAt)}
                </p>
                <p className="text-xs text-[#6E5849]">
                  พนักงานขาย: {receiptSale.cashierName}
                  {receiptSale.status === 'voided' ? ' (บิลถูกยกเลิก)' : ''}
                </p>
              </div>

              <div className="space-y-2 border-b border-dashed border-[#D6C7B8] pb-4">
                {receiptSale.items.map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <div>
                      <p className="text-[#2C1E16] font-medium">
                        {item.name}
                        {item.flavorOrVariant ? ` (${item.flavorOrVariant})` : ''}
                        {item.isClearance ? ' [ลดราคา]' : ''}
                      </p>
                      <p className="text-xs text-[#6E5849] font-mono-num">
                        {item.quantity} {item.unit || 'ชิ้น'} × {formatExactTHB(item.unitPrice)}
                        {(item.itemDiscount || 0) > 0
                          ? ` · ลด ${formatExactTHB(item.itemDiscount || 0)}`
                          : ''}
                      </p>
                    </div>
                    <span className="font-mono-num font-medium text-[#2C1E16]">
                      {formatExactTHB(item.lineTotal)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-[#6E5849]">
                  <span>ยอดรวมราคาเต็ม</span>
                  <span className="font-mono-num">{formatExactTHB(receiptSale.grossTotal)}</span>
                </div>
                {receiptSale.discount > 0 && (
                  <div className="flex justify-between text-[#B91C1C]">
                    <span>ส่วนลดรวม</span>
                    <span className="font-mono-num">-{formatExactTHB(receiptSale.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base text-[#2C1E16] pt-1">
                  <span>ยอดสุทธิ</span>
                  <span className="font-mono-num">{formatExactTHB(receiptSale.netTotal)}</span>
                </div>
                <div className="flex justify-between text-xs text-[#6E5849] pt-1">
                  <span>ชำระโดย ({receiptSale.paymentChannel})</span>
                  <span className="font-mono-num">{formatExactTHB(receiptSale.cashReceived)}</span>
                </div>
                {receiptSale.paymentChannel === 'เงินสด' && (
                  <div className="flex justify-between text-xs text-[#6E5849]">
                    <span>เงินทอน</span>
                    <span className="font-mono-num">{formatExactTHB(receiptSale.changeAmount)}</span>
                  </div>
                )}
              </div>

              {receiptSale.auditLogs.length > 0 && (
                <div className="pt-3 border-t border-[#EFE8DC] text-xs text-[#6E5849] space-y-1 no-print">
                  <p className="font-semibold text-[#2C1E16]">ประวัติการดำเนินการ:</p>
                  {receiptSale.auditLogs.map((log, i) => (
                    <p key={i}>
                      {formatThaiDateTime(log.at)} — {log.action} โดย {log.by}
                      {log.note ? ` (${log.note})` : ''}
                    </p>
                  ))}
                </div>
              )}

              <p className="text-center text-xs text-[#6E5849] pt-2">
                ขอบคุณที่อุดหนุน {data.settings.storeName}
              </p>
            </div>

            <div className="px-5 py-3.5 bg-[#FAF7F2] border-t border-[#EFE8DC] flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setReceiptSale(null)}
                className="px-4 py-2 text-xs font-medium border border-[#E0D5C5] rounded-lg bg-white text-[#2C1E16] cursor-pointer"
              >
                ปิด
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 text-xs font-medium bg-[#EA580C] hover:bg-[#C2410C] text-white rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>พิมพ์ใบเสร็จ / PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Customer Full-Screen PromptPay QR Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4 overflow-y-auto no-print">
          <div className="bg-white rounded-2xl max-w-md w-full border border-[#E7DFD3] overflow-hidden shadow-2xl my-4">
            <div className="bg-[#003D6B] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#7DD3FC]" />
                <div>
                  <p className="text-sm font-bold leading-tight">แสดง QR รับเงินพร้อมเพย์</p>
                  <p className="text-[11px] text-[#BAE6FD]">THAI QR PAYMENT</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10 cursor-pointer"
                aria-label="ปิดหน้าต่าง QR"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!hasValidPromptPay ? (
              <div className="p-5 space-y-3 bg-[#FAF7F2]">
                <p className="text-sm font-bold text-[#2C1E16]">
                  กรุณากรอกหมายเลขพร้อมเพย์ของร้านเพื่อสร้าง QR รับเงิน
                </p>
                <div>
                  <label className="block text-xs font-medium text-[#6E5849] mb-1">
                    เบอร์มือถือ 10 หลัก หรือเลขบัตรประชาชน/ผู้เสียภาษี 13 หลัก
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={ppIdInput}
                    onChange={(e) => setPpIdInput(e.target.value)}
                    placeholder="เช่น 0812345678"
                    className="w-full px-3 py-2 bg-white border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#6E5849] mb-1">
                    ชื่อบัญชีรับเงิน (ไม่บังคับ)
                  </label>
                  <input
                    type="text"
                    value={ppNameInput}
                    onChange={(e) => setPpNameInput(e.target.value)}
                    placeholder={data.settings.storeName}
                    className="w-full px-3 py-2 bg-white border border-[#E0D5C5] rounded-lg text-sm"
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(false)}
                    className="flex-1 py-2.5 px-4 border border-[#E0D5C5] bg-white rounded-xl text-sm font-medium text-[#2C1E16] cursor-pointer"
                  >
                    ปิด
                  </button>
                  <button
                    type="button"
                    onClick={handleSavePromptPay}
                    disabled={savingPromptPay}
                    className="flex-1 py-2.5 px-4 bg-[#003D6B] hover:bg-[#002B4D] text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>{savingPromptPay ? 'กำลังบันทึก...' : 'บันทึกและแสดง QR'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="p-5 flex flex-col items-center text-center space-y-3 bg-[#FAF7F2]">
                  <div className="flex items-center gap-2.5">
                    <img
                      src={data.settings.logoUrl?.trim() || DEFAULT_STORE_LOGO}
                      alt={data.settings.storeName || 'โลโก้ร้าน'}
                      className="w-10 h-10 object-contain rounded-lg border border-[#E7DFD3] bg-white"
                      referrerPolicy="no-referrer"
                    />
                    <div className="text-left">
                      <p className="text-sm font-bold text-[#2C1E16]">
                        {data.settings.promptPayName || data.settings.storeName}
                      </p>
                      <p className="text-xs text-[#6E5849] font-mono-num">
                        พร้อมเพย์: {formatPromptPayDisplay(activePromptPayId)}
                      </p>
                    </div>
                  </div>

                  {qrDataUrl ? (
                    <div className="bg-white p-3 rounded-2xl border-2 border-[#003D6B]/20 shadow-sm">
                      <img
                        src={qrDataUrl}
                        alt="QR Code พร้อมเพย์สำหรับลูกค้า"
                        className="w-56 h-56 object-contain"
                      />
                    </div>
                  ) : (
                    <div className="w-56 h-56 flex items-center justify-center bg-white rounded-2xl border border-[#E7DFD3] text-xs text-[#6E5849]">
                      กำลังสร้าง QR Code...
                    </div>
                  )}

                  {cart.length > 0 && (
                    <div className="w-full bg-white border border-[#E7DFD3] rounded-xl p-3 text-left space-y-1.5">
                      <p className="text-[11px] font-bold text-[#6E5849]">
                        รายการสินค้า ({formatNumber(cart.length)} รายการ ·{' '}
                        {formatNumber(totalCartUnits)} ชิ้น)
                      </p>
                      <div className="max-h-28 overflow-y-auto space-y-1 text-xs divide-y divide-[#F4EFE6]">
                        {cart.map((line) => {
                          const lGross = round2(line.product.sellingPrice * line.quantity);
                          const lNet = Math.max(0, round2(lGross - line.itemDiscount));
                          return (
                            <div
                              key={line.product.id}
                              className="pt-1 first:pt-0 flex justify-between gap-2 text-[#2C1E16]"
                            >
                              <span className="truncate">
                                {line.product.name} ({formatExactTHB(line.product.sellingPrice)} ×{' '}
                                {line.quantity}
                                {line.itemDiscount > 0
                                  ? ` · ลด ${formatExactTHB(line.itemDiscount)}`
                                  : ''}
                                )
                              </span>
                              <span className="font-mono-num font-semibold shrink-0">
                                {formatExactTHB(lNet)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="border-t border-[#EFE8DC] pt-1.5 space-y-0.5 text-xs">
                        <div className="flex justify-between text-[#6E5849]">
                          <span>ยอดรวมสินค้าจริง</span>
                          <span className="font-mono-num font-semibold text-[#2C1E16]">
                            {formatExactTHB(grossTotal)}
                          </span>
                        </div>
                        {totalDiscount > 0 && (
                          <div className="flex justify-between text-[#B91C1C]">
                            <span>ส่วนลดรวม</span>
                            <span className="font-mono-num">
                              -{formatExactTHB(totalDiscount)}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="w-full bg-white border border-[#FED7AA] rounded-xl py-2.5 px-4">
                    <p className="text-xs text-[#9A3412]">ยอดชำระสุทธิ (ตรงตาม QR)</p>
                    <p className="text-3xl font-extrabold font-mono-num text-[#EA580C] mt-0.5">
                      {netTotal > 0 ? formatExactTHB(netTotal) : 'ระบุยอดเองในแอปธนาคาร'}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 bg-white border-t border-[#EFE8DC] flex flex-col sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => setShowQrModal(false)}
                    className="flex-1 py-2.5 px-4 border border-[#E0D5C5] rounded-xl text-sm font-medium text-[#2C1E16] hover:bg-[#FAF7F2] cursor-pointer"
                  >
                    ปิดหน้าต่าง
                  </button>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void executeCheckout()}
                      className="flex-1 py-2.5 px-4 bg-[#15803D] hover:bg-[#166534] disabled:opacity-50 text-white rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>{submitting ? 'กำลังบันทึก...' : 'รับโอนแล้ว · ออกใบเสร็จ'}</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Edit Sale Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto no-print">
          <form
            onSubmit={handleSaveEditSale}
            className="bg-white rounded-2xl max-w-xl w-full border border-[#E7DFD3] p-6 space-y-4 my-6"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EFE8DC]">
              <div>
                <h3 className="text-lg font-bold text-[#2C1E16]">
                  แก้ไขรายการขาย {editTarget.receiptNo}
                </h3>
                <p className="text-xs text-[#6E5849]">
                  ระบบจะปรับปรุงสต็อก ล็อต FIFO และยอดบัญชีรายรับอัตโนมัติพร้อมบันทึกประวัติ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 text-[#6E5849] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {editItems.map((it, idx) => (
                <div
                  key={it.productId}
                  className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#2C1E16] truncate">{it.name}</p>
                      <p className="text-xs text-[#6E5849] font-mono-num">
                        ราคา ณ เวลาขาย {formatExactTHB(it.unitPrice)}/{it.unit} · คงเหลือสูงสุด{' '}
                        {it.maxStock}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setEditItems((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? {...row, quantity: Math.max(0, row.quantity - 1)}
                                : row
                            )
                          )
                        }
                        className="w-9 h-9 rounded-lg border border-[#E0D5C5] bg-white flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={it.maxStock}
                        value={it.quantity}
                        onChange={(e) => {
                          const v = Math.min(
                            it.maxStock,
                            Math.max(0, Math.round(Number(e.target.value) || 0))
                          );
                          setEditItems((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx ? {...row, quantity: v} : row
                            )
                          );
                        }}
                        className="w-12 h-9 text-center font-mono-num font-bold text-sm border border-[#E0D5C5] bg-white rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditItems((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? {
                                    ...row,
                                    quantity: Math.min(it.maxStock, row.quantity + 1),
                                  }
                                : row
                            )
                          )
                        }
                        className="w-9 h-9 rounded-lg border border-[#E0D5C5] bg-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <label className="inline-flex items-center gap-1.5 text-[#6E5849] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={it.isClearance}
                        onChange={(e) =>
                          setEditItems((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? {...row, isClearance: e.target.checked}
                                : row
                            )
                          )
                        }
                      />
                      <span>ลดราคา/เคลียร์</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#6E5849]">ลดรายการนี้</span>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        value={it.itemDiscount}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setEditItems((prev) =>
                            prev.map((row, rIdx) =>
                              rIdx === idx
                                ? {
                                    ...row,
                                    itemDiscount: val,
                                    isClearance: val > 0 ? true : row.isClearance,
                                  }
                                : row
                            )
                          );
                        }}
                        className="w-20 px-2 py-1 bg-white border border-[#E0D5C5] rounded text-right font-mono-num"
                      />
                      <span className="text-[#6E5849]">฿</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ส่วนลดท้ายบิล (บาท)
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={editBillDiscountStr}
                  onChange={(e) => setEditBillDiscountStr(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ช่องทางชำระเงิน
                </label>
                <select
                  value={editChannel}
                  onChange={(e) => setEditChannel(e.target.value as PaymentChannel)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                >
                  {PAYMENT_CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              {editChannel === 'เงินสด' && (
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    รับเงินสด (บาท)
                  </label>
                  <input
                    type="number"
                    min={editPreview.net}
                    step="1"
                    value={editCashReceivedStr}
                    onChange={(e) => setEditCashReceivedStr(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
              )}
            </div>

            <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3 flex items-center justify-between text-sm">
              <span className="font-semibold text-[#9A3412]">ยอดสุทธิใหม่หลังแก้ไข</span>
              <span className="text-xl font-extrabold font-mono-num text-[#EA580C]">
                {formatExactTHB(editPreview.net)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  เหตุผลการแก้ไขบิล (จำเป็น) *
                </label>
                <input
                  type="text"
                  required
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="เช่น ลูกค้าเพิ่มจำนวน / แก้ส่วนลด"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  หมายเหตุใบเสร็จ
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EFE8DC]">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-5 py-2 text-sm bg-[#EA580C] hover:bg-[#C2410C] text-white font-medium rounded-lg cursor-pointer"
              >
                {savingEdit ? 'กำลังบันทึก...' : 'บันทึกการแก้ไขบิล'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Void Sale Confirmation Modal */}
      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <form
            onSubmit={handleConfirmVoid}
            className="bg-white rounded-2xl max-w-md w-full border border-[#E7DFD3] p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-[#2C1E16]">
              ยืนยันการยกเลิกใบเสร็จ {voidTarget.receiptNo}
            </h3>
            <p className="text-sm text-[#6E5849]">
              ระบบจะคืนจำนวนสินค้าเข้าคลังพร้อมขาย ปรับลดยอดรายรับ และเก็บประวัติการยกเลิกไว้ในระบบตรวจสอบ
            </p>
            <div>
              <label className="block text-sm font-medium text-[#2C1E16] mb-1.5">
                ระบุเหตุผลการยกเลิก (จำเป็น)
              </label>
              <input
                type="text"
                required
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                placeholder="เช่น คีย์รายการผิด / ลูกค้าเปลี่ยนใจ"
                className="w-full px-3.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={voiding}
                className="px-4 py-2 text-sm bg-[#B91C1C] hover:bg-[#991B1B] text-white font-medium rounded-lg cursor-pointer"
              >
                {voiding ? 'กำลังยกเลิก...' : 'ยืนยันยกเลิกบิล'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
