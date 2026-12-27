import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  Edit3,
  PackageX,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {BakeryData, Ingredient, PaymentChannel, Product} from '../types/bakery.ts';
import {PAYMENT_CHANNELS} from '../types/bakery.ts';
import {api} from '../utils/api.ts';
import {
  formatNumber,
  formatTHB,
  getTodayISO,
  makeClientRequestId,
} from '../utils/format.ts';

interface InventoryViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  data,
  onDataChange,
}) => {
  const [tab, setTab] = useState<'ingredients' | 'products' | 'movements'>('ingredients');
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Add/Edit Ingredient Modal
  const [ingModalOpen, setIngModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [ingName, setIngName] = useState('');
  const [ingCode, setIngCode] = useState('');
  const [ingUnit, setIngUnit] = useState('กรัม');
  const [ingCategory, setIngCategory] = useState<'วัตถุดิบ' | 'บรรจุภัณฑ์'>('วัตถุดิบ');
  const [ingStock, setIngStock] = useState('0');
  const [ingMin, setIngMin] = useState('100');
  const [ingCost, setIngCost] = useState('0');

  // Stock In / Out Modal for Ingredient
  const [stockModal, setStockModal] = useState<{
    ing: Ingredient;
    action: 'in' | 'out';
  } | null>(null);
  const [movQty, setMovQty] = useState('');
  const [movUnitCost, setMovUnitCost] = useState('');
  const [movTotalAmount, setMovTotalAmount] = useState('');
  const [movDate, setMovDate] = useState(getTodayISO());
  const [movNote, setMovNote] = useState('');
  const [recordExpense, setRecordExpense] = useState(true);
  const [movChannel, setMovChannel] = useState<PaymentChannel>('เงินสด');

  // Finished Goods Spoilage Modal
  const [spoilTarget, setSpoilTarget] = useState<Product | null>(null);
  const [spoilBatchId, setSpoilBatchId] = useState<string>('');
  const [spoilQty, setSpoilQty] = useState('1');
  const [spoilDate, setSpoilDate] = useState(getTodayISO());
  const [spoilNote, setSpoilNote] = useState('');

  const today = getTodayISO();

  const activeProductBatches = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...data.productions]
      .filter((b) => (b.remainingQty ?? b.goodQty) > 0)
      .filter(
        (b) =>
          !q ||
          b.productName.toLowerCase().includes(q) ||
          b.lotNumber.toLowerCase().includes(q) ||
          (b.flavorOrVariant || '').toLowerCase().includes(q)
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  }, [data.productions, search]);

  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.ingredients.filter(
      (i) => !q || i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q)
    );
  }, [data.ingredients, search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter(
      (p) => !q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)
    );
  }, [data.products, search]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.stockMovements.filter(
      (m) =>
        !q ||
        m.targetName.toLowerCase().includes(q) ||
        m.movementType.toLowerCase().includes(q) ||
        m.note.toLowerCase().includes(q)
    );
  }, [data.stockMovements, search]);

  const openCreateIng = () => {
    setEditingIng(null);
    setIngName('');
    setIngCode(`ING-${String(data.ingredients.length + 1).padStart(3, '0')}`);
    setIngUnit('กรัม');
    setIngCategory('วัตถุดิบ');
    setIngStock('0');
    setIngMin('500');
    setIngCost('0');
    setError(null);
    setIngModalOpen(true);
  };

  const openEditIng = (ing: Ingredient) => {
    setEditingIng(ing);
    setIngName(ing.name);
    setIngCode(ing.code);
    setIngUnit(ing.unit);
    setIngCategory(ing.category);
    setIngStock(String(ing.stockQty));
    setIngMin(String(ing.minStockQty));
    setIngCost(String(ing.unitCost));
    setError(null);
    setIngModalOpen(true);
  };

  const handleSaveIng = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        name: ingName,
        code: ingCode,
        unit: ingUnit,
        category: ingCategory,
        stockQty: Number(ingStock) || 0,
        minStockQty: Number(ingMin) || 0,
        unitCost: Number(ingCost) || 0,
        clientRequestId: makeClientRequestId(),
      };
      const updated = editingIng
        ? await api.updateIngredient(editingIng.id, payload)
        : await api.createIngredient(payload);
      onDataChange(updated);
      setIngModalOpen(false);
      setSuccess(editingIng ? `แก้ไขวัตถุดิบ "${ingName}" แล้ว` : `เพิ่มวัตถุดิบ "${ingName}" แล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกวัตถุดิบได้');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteIng = async (ing: Ingredient) => {
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.deleteIngredient(ing.id);
      onDataChange(updated);
      setSuccess(`ลบวัตถุดิบ "${ing.name}" เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบวัตถุดิบได้');
    }
  };

  const openStockModal = (ing: Ingredient, action: 'in' | 'out') => {
    setStockModal({ing, action});
    setMovQty('');
    setMovUnitCost(String(ing.unitCost));
    setMovTotalAmount('');
    setMovDate(getTodayISO());
    setMovNote('');
    setRecordExpense(action === 'in');
    setMovChannel('เงินสด');
    setError(null);
  };

  const handleSaveStockMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockModal) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const qty = Number(movQty) || 0;
      const uCost = Number(movUnitCost);
      const tAmt = movTotalAmount ? Number(movTotalAmount) : qty * uCost;
      const updated = await api.adjustIngredientStock(stockModal.ing.id, {
        action: stockModal.action,
        quantity: qty,
        unitCost: stockModal.action === 'in' ? uCost : undefined,
        totalAmount: stockModal.action === 'in' ? tAmt : undefined,
        date: movDate,
        note: movNote,
        recordExpense: stockModal.action === 'in' && recordExpense,
        paymentChannel: movChannel,
        clientRequestId: makeClientRequestId(),
      });
      onDataChange(updated);
      setStockModal(null);
      setSuccess(
        stockModal.action === 'in'
          ? `รับเข้า "${stockModal.ing.name}" จำนวน ${qty} ${stockModal.ing.unit} แล้ว`
          : `เบิกออก "${stockModal.ing.name}" จำนวน ${qty} ${stockModal.ing.unit} แล้ว`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกรายการสต็อกได้');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordSpoilage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spoilTarget) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.recordProductSpoilage(spoilTarget.id, {
        quantity: Number(spoilQty) || 0,
        batchId: spoilBatchId || undefined,
        date: spoilDate,
        note: spoilNote || 'สินค้าหมดอายุ / เสียหาย',
        clientRequestId: makeClientRequestId(),
      });
      onDataChange(updated);
      setSpoilTarget(null);
      setSpoilBatchId('');
      setSpoilNote('');
      setSuccess(`บันทึกสินค้าหมดอายุ/เสีย "${spoilTarget.name}" เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกสินค้าเสียได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#2C1E16]">คลังวัตถุดิบและสินค้าคงเหลือ</h1>
          <p className="text-sm text-[#6E5849]">
            ตรวจสอบสต็อกวัตถุดิบ แจ้งเตือนใกล้หมด ตัดสต็อกสินค้าหมดอายุ และดูประวัติรับเข้า–เบิกออก
          </p>
        </div>
        {tab === 'ingredients' && (
          <button
            type="button"
            onClick={openCreateIng}
            className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer self-start whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มวัตถุดิบ / บรรจุภัณฑ์</span>
          </button>
        )}
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#EFE8DC] rounded-lg self-start overflow-x-auto max-w-full">
          {(
            [
              {id: 'ingredients', label: `คลังวัตถุดิบ (${data.ingredients.length})`},
              {id: 'products', label: `สินค้าพร้อมขาย (${data.products.length})`},
              {id: 'movements', label: `ประวัติรับเข้า–เบิกออก (${data.stockMovements.length})`},
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-white text-[#2C1E16] shadow-sm'
                  : 'text-[#6E5849] hover:text-[#2C1E16]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#9A8473] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหารายการ..."
            className="w-full pl-9 pr-3 py-1.5 bg-white border border-[#E0D5C5] rounded-lg text-sm"
          />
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

      {/* TAB 1: Ingredients */}
      {tab === 'ingredients' && (
        <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
          {filteredIngredients.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6E5849]">
              ยังไม่มีรายการวัตถุดิบในคลัง
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">รหัส</th>
                    <th className="py-3 px-4 text-left font-semibold">ชื่อวัตถุดิบ</th>
                    <th className="py-3 px-4 text-left font-semibold">ประเภท</th>
                    <th className="py-3 px-4 text-right font-semibold">คงเหลือ</th>
                    <th className="py-3 px-4 text-right font-semibold">จุดแจ้งเตือน</th>
                    <th className="py-3 px-4 text-right font-semibold">ต้นทุน/หน่วย</th>
                    <th className="py-3 px-4 text-left font-semibold">สถานะ</th>
                    <th className="py-3 px-4 text-right font-semibold">จัดการสต็อก</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {filteredIngredients.map((ing) => {
                    const isLow = ing.stockQty <= ing.minStockQty;
                    return (
                      <tr key={ing.id} className="hover:bg-[#FAF7F2]/60">
                        <td className="py-3 px-4 font-mono-num text-xs text-[#6E5849]">
                          {ing.code}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#2C1E16]">{ing.name}</td>
                        <td className="py-3 px-4 text-[#6E5849]">{ing.category}</td>
                        <td className="py-3 px-4 text-right font-mono-num font-semibold">
                          {formatNumber(ing.stockQty)} {ing.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                          {formatNumber(ing.minStockQty)} {ing.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono-num">
                          {formatTHB(ing.unitCost)}/{ing.unit}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {isLow ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
                              <AlertTriangle className="w-3.5 h-3.5" />
                              ใกล้หมด
                            </span>
                          ) : (
                            <span className="text-xs font-medium text-[#15803D]">ปกติ</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openStockModal(ing, 'in')}
                              className="px-2.5 py-1 text-xs bg-[#F0FDF4] text-[#15803D] border border-[#BBF7D0] rounded-md hover:bg-[#DCFCE7] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowDownCircle className="w-3.5 h-3.5" />
                              <span>รับเข้า</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openStockModal(ing, 'out')}
                              className="px-2.5 py-1 text-xs bg-[#FAF7F2] text-[#2C1E16] border border-[#E0D5C5] rounded-md hover:bg-[#EFE8DC] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <ArrowUpCircle className="w-3.5 h-3.5" />
                              <span>เบิกออก</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditIng(ing)}
                              className="p-1.5 text-[#6E5849] hover:text-[#EA580C] cursor-pointer"
                              title="แก้ไข"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteIng(ing)}
                              className="p-1.5 text-[#6E5849] hover:text-[#B91C1C] cursor-pointer"
                              title="ลบ"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Ready Products & FIFO Batches & Spoilage */}
      {tab === 'products' && (
        <div className="space-y-6">
          <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
            {filteredProducts.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#6E5849]">
                ยังไม่มีรายการสินค้าพร้อมขาย
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                    <tr>
                      <th className="py-3 px-4 text-left font-semibold">รหัสสินค้า</th>
                      <th className="py-3 px-4 text-left font-semibold">ชื่อขนม / หมวด / รสชาติ</th>
                      <th className="py-3 px-4 text-right font-semibold">คงเหลือพร้อมขาย</th>
                      <th className="py-3 px-4 text-right font-semibold">ต้นทุน/ชิ้น</th>
                      <th className="py-3 px-4 text-right font-semibold">มูลค่าสต็อกทุน</th>
                      <th className="py-3 px-4 text-left font-semibold">สถานะ</th>
                      <th className="py-3 px-4 text-right font-semibold">บันทึกของเสีย</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DC]">
                    {filteredProducts.map((p) => {
                      const isLow = p.stockQty <= p.minStockQty;
                      return (
                        <tr key={p.id} className="hover:bg-[#FAF7F2]/60">
                          <td className="py-3 px-4 font-mono-num text-xs text-[#6E5849]">
                            {p.sku}
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-semibold text-[#2C1E16]">{p.name}</p>
                            <p className="text-xs text-[#6E5849]">
                              {p.category || 'เบเกอรี่'}
                              {p.flavorOrVariant ? ` · ${p.flavorOrVariant}` : ''}
                            </p>
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-semibold">
                            {formatNumber(p.stockQty)} {p.unit || 'ชิ้น'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                            {formatTHB(p.totalCostPerUnit)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-medium">
                            {formatTHB(p.stockQty * p.totalCostPerUnit)}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {p.stockQty <= 0 ? (
                              <span className="text-xs font-medium text-[#B91C1C]">สินค้าหมด</span>
                            ) : isLow ? (
                              <span className="text-xs font-medium text-[#B45309]">สต็อกต่ำ</span>
                            ) : (
                              <span className="text-xs font-medium text-[#15803D]">พร้อมขาย</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              disabled={p.stockQty <= 0}
                              onClick={() => {
                                setSpoilTarget(p);
                                setSpoilBatchId('');
                                setSpoilQty('1');
                                setSpoilDate(getTodayISO());
                                setSpoilNote('');
                              }}
                              className="px-3 py-1 text-xs border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-40 rounded-md inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <PackageX className="w-3.5 h-3.5" />
                              <span>ตัดหมดอายุ/เสีย</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* FIFO Production Batches by Date */}
          <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
            <div className="p-4 border-b border-[#EFE8DC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[#2C1E16]">
                  สต็อกสินค้าแยกตามวันที่ผลิต / ล็อต (เรียงจากวันผลิตเก่า → ใหม่ FIFO)
                </h2>
                <p className="text-xs text-[#6E5849]">
                  เมื่อขายหน้าร้าน ระบบจะตัดสต็อกจากล็อตที่ผลิตเก่าที่สุดก่อนโดยอัตโนมัติ
                </p>
              </div>
              <span className="text-xs font-mono-num font-semibold text-[#6E5849]">
                ล็อตคงเหลือ {activeProductBatches.length} ล็อต
              </span>
            </div>

            {activeProductBatches.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#6E5849]">
                ยังไม่มีล็อตผลิตที่มียอดคงเหลือ (เมื่อบันทึกการผลิตใหม่ ล็อตและวันผลิตจะแสดงที่นี่)
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                    <tr>
                      <th className="py-3 px-4 text-left font-semibold">วันที่ผลิต / สถานะ</th>
                      <th className="py-3 px-4 text-left font-semibold">เลขล็อต</th>
                      <th className="py-3 px-4 text-left font-semibold">สินค้า</th>
                      <th className="py-3 px-4 text-right font-semibold">คงเหลือในล็อต</th>
                      <th className="py-3 px-4 text-right font-semibold">ผลิตดีทั้งหมด</th>
                      <th className="py-3 px-4 text-right font-semibold">ต้นทุน/ชิ้น</th>
                      <th className="py-3 px-4 text-right font-semibold">ตัดของเสียจากล็อต</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DC]">
                    {activeProductBatches.map((b) => {
                      const rem = b.remainingQty ?? b.goodQty;
                      const isCarryover = b.date < today;
                      const prod = data.products.find((p) => p.id === b.productId);
                      return (
                        <tr key={b.id} className="hover:bg-[#FAF7F2]/60">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-mono-num text-xs font-semibold text-[#2C1E16]">
                              {b.date}
                            </p>
                            {isCarryover ? (
                              <span className="text-[11px] font-semibold text-[#B45309]">
                                ค้างจากวันก่อน (ขายก่อน)
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-[#15803D]">
                                ผลิตวันนี้
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono-num text-xs text-[#6E5849]">
                            {b.lotNumber}
                          </td>
                          <td className="py-3 px-4 font-medium text-[#2C1E16]">
                            {b.productName}
                            {b.flavorOrVariant ? ` · ${b.flavorOrVariant}` : ''}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num font-bold text-[#EA580C]">
                            {formatNumber(rem)} {prod?.unit || 'ชิ้น'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                            {formatNumber(b.goodQty)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                            {formatTHB(b.unitCost)}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {prod && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSpoilTarget(prod);
                                  setSpoilBatchId(b.id);
                                  setSpoilQty(String(Math.min(1, rem)));
                                  setSpoilDate(getTodayISO());
                                  setSpoilNote(`ตัดล็อต ${b.lotNumber} (${b.date})`);
                                }}
                                className="px-2.5 py-1 text-xs border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEF2F2] rounded-md inline-flex items-center gap-1 cursor-pointer"
                              >
                                <PackageX className="w-3.5 h-3.5" />
                                <span>ตัดของเสีย</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Stock Movements History */}
      {tab === 'movements' && (
        <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
          {filteredMovements.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6E5849]">
              ยังไม่มีประวัติรับเข้าและเบิกออก
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">วันที่</th>
                    <th className="py-3 px-4 text-left font-semibold">หมวด</th>
                    <th className="py-3 px-4 text-left font-semibold">รายการ</th>
                    <th className="py-3 px-4 text-left font-semibold">ประเภทการเคลื่อนไหว</th>
                    <th className="py-3 px-4 text-right font-semibold">เปลี่ยนแปลง</th>
                    <th className="py-3 px-4 text-right font-semibold">คงเหลือหลังทำรายการ</th>
                    <th className="py-3 px-4 text-left font-semibold">หมายเหตุ / ผู้บันทึก</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {filteredMovements.slice(0, 150).map((m) => (
                    <tr key={m.id} className="hover:bg-[#FAF7F2]/60">
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-[#6E5849] tabular-nums">
                        {m.date}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-[#6E5849]">
                        {m.targetType === 'ingredient' ? 'วัตถุดิบ' : 'สินค้าพร้อมขาย'}
                      </td>
                      <td className="py-3 px-4 font-medium text-[#2C1E16]">{m.targetName}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs text-[#2C1E16]">
                        {m.movementType}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                          m.quantityDelta >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {m.quantityDelta >= 0 ? '+' : ''}
                        {formatNumber(m.quantityDelta)} {m.unit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                        {formatNumber(m.balanceAfter)} {m.unit}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#6E5849]">
                        {m.note} · โดย {m.createdBy}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Add/Edit Ingredient */}
      {ingModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveIng}
            className="bg-white border border-[#E7DFD3] rounded-2xl max-w-lg w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EFE8DC]">
              <h3 className="text-base font-bold text-[#2C1E16]">
                {editingIng ? `แก้ไขวัตถุดิบ: ${editingIng.name}` : 'เพิ่มวัตถุดิบ / บรรจุภัณฑ์'}
              </h3>
              <button
                type="button"
                onClick={() => setIngModalOpen(false)}
                className="p-1 text-[#6E5849] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ชื่อวัตถุดิบ *
                </label>
                <input
                  type="text"
                  required
                  value={ingName}
                  onChange={(e) => setIngName(e.target.value)}
                  placeholder="เช่น เนยสดแท้"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">รหัส</label>
                <input
                  type="text"
                  value={ingCode}
                  onChange={(e) => setIngCode(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">ประเภท</label>
                <select
                  value={ingCategory}
                  onChange={(e) =>
                    setIngCategory(e.target.value as 'วัตถุดิบ' | 'บรรจุภัณฑ์')
                  }
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                >
                  <option value="วัตถุดิบ">วัตถุดิบ</option>
                  <option value="บรรจุภัณฑ์">บรรจุภัณฑ์</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  หน่วยนับ (ที่ใช้ในสูตร) *
                </label>
                <input
                  type="text"
                  required
                  value={ingUnit}
                  onChange={(e) => setIngUnit(e.target.value)}
                  placeholder="เช่น กรัม, มล., ฟอง, ใบ"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              {!editingIng && (
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    คงเหลือเริ่มต้น
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={ingStock}
                    onChange={(e) => setIngStock(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  จุดแจ้งเตือนขั้นต่ำ
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={ingMin}
                  onChange={(e) => setIngMin(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ราคาต่อหน่วย (บาท)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.001"
                  value={ingCost}
                  onChange={(e) => setIngCost(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE8DC]">
              <button
                type="button"
                onClick={() => setIngModalOpen(false)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm bg-[#EA580C] hover:bg-[#C2410C] text-white font-medium rounded-lg cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึก'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Stock In / Out Ingredient */}
      {stockModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveStockMovement}
            className="bg-white border border-[#E7DFD3] rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#2C1E16]">
              {stockModal.action === 'in'
                ? `รับเข้าสต็อก: ${stockModal.ing.name}`
                : `เบิกออกสต็อก: ${stockModal.ing.name}`}
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  จำนวน ({stockModal.ing.unit}) *
                </label>
                <input
                  type="number"
                  required
                  min={0.01}
                  step="0.01"
                  value={movQty}
                  onChange={(e) => setMovQty(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">วันที่</label>
                <input
                  type="date"
                  value={movDate}
                  onChange={(e) => setMovDate(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            </div>

            {stockModal.action === 'in' && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                      ต้นทุนต่อ {stockModal.ing.unit}
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.001"
                      value={movUnitCost}
                      onChange={(e) => setMovUnitCost(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                      ยอดเงินที่จ่ายจริง (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder={String(
                        Math.round((Number(movQty) || 0) * (Number(movUnitCost) || 0) * 100) / 100
                      )}
                      value={movTotalAmount}
                      onChange={(e) => setMovTotalAmount(e.target.value)}
                      className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-[#2C1E16] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordExpense}
                    onChange={(e) => setRecordExpense(e.target.checked)}
                    className="rounded border-[#E0D5C5]"
                  />
                  <span>
                    บันทึกเป็นรายจ่ายซื้อสต็อก ({stockModal.ing.category === 'บรรจุภัณฑ์' ? 'ค่าบรรจุภัณฑ์' : 'ซื้อวัตถุดิบ'}) เพื่อตัดเงินสด/โอนอัตโนมัติ
                  </span>
                </label>

                {recordExpense && (
                  <div>
                    <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                      ช่องทางชำระเงิน
                    </label>
                    <select
                      value={movChannel}
                      onChange={(e) => setMovChannel(e.target.value as PaymentChannel)}
                      className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                    >
                      {PAYMENT_CHANNELS.map((ch) => (
                        <option key={ch} value={ch}>
                          {ch}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">หมายเหตุ</label>
              <input
                type="text"
                value={movNote}
                onChange={(e) => setMovNote(e.target.value)}
                placeholder="เช่น ซื้อจากแม็คโคร / เบิกทดสอบสูตร"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setStockModal(null)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm bg-[#EA580C] hover:bg-[#C2410C] text-white font-medium rounded-lg cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'ยืนยันรายการ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Record Product Spoilage */}
      {spoilTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleRecordSpoilage}
            className="bg-white border border-[#E7DFD3] rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#2C1E16]">
              บันทึกสินค้าหมดอายุ/เสีย: {spoilTarget.name}
            </h3>
            <p className="text-xs text-[#6E5849]">
              คงเหลือพร้อมขายปัจจุบัน {formatNumber(spoilTarget.stockQty)}{' '}
              {spoilTarget.unit || 'ชิ้น'}
            </p>
            {data.productions.some(
              (b) => b.productId === spoilTarget.id && (b.remainingQty ?? b.goodQty) > 0
            ) && (
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  เลือกล็อตผลิตที่หมดอายุ/เสีย
                </label>
                <select
                  value={spoilBatchId}
                  onChange={(e) => setSpoilBatchId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs"
                >
                  <option value="">ตัดตามลำดับผลิตเก่า→ใหม่ (FIFO อัตโนมัติ)</option>
                  {data.productions
                    .filter(
                      (b) =>
                        b.productId === spoilTarget.id &&
                        (b.remainingQty ?? b.goodQty) > 0
                    )
                    .sort((a, b) => a.date.localeCompare(b.date))
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.lotNumber} (ผลิต {b.date} · คงเหลือ {b.remainingQty ?? b.goodQty})
                      </option>
                    ))}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  จำนวนที่เสีย ({spoilTarget.unit || 'ชิ้น'}) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={spoilTarget.stockQty}
                  value={spoilQty}
                  onChange={(e) => setSpoilQty(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">วันที่</label>
                <input
                  type="date"
                  value={spoilDate}
                  onChange={(e) => setSpoilDate(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">สาเหตุ</label>
              <input
                type="text"
                value={spoilNote}
                onChange={(e) => setSpoilNote(e.target.value)}
                placeholder="เช่น หมดอายุประจำวัน / ตกหล่นเสียหาย"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSpoilTarget(null)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm bg-[#B91C1C] hover:bg-[#991B1B] text-white font-medium rounded-lg cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'ตัดสต็อกของเสีย'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
