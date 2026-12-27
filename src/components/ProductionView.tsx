import React, {useMemo, useState} from 'react';
import {AlertCircle, CheckCircle2, Factory} from 'lucide-react';
import type {BakeryData} from '../types/bakery.ts';
import {round2} from '../utils/accounting.ts';
import {api} from '../utils/api.ts';
import {
  formatNumber,
  formatTHB,
  getTodayISO,
  makeClientRequestId,
} from '../utils/format.ts';

interface ProductionViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

export const ProductionView: React.FC<ProductionViewProps> = ({
  data,
  onDataChange,
}) => {
  const [date, setDate] = useState(getTodayISO());
  const [productId, setProductId] = useState(data.products[0]?.id || '');
  const [producedQty, setProducedQty] = useState('10');
  const [damagedQty, setDamagedQty] = useState('0');
  const [lotNumber, setLotNumber] = useState('');
  const [note, setNote] = useState('');
  const [allowNegativeIngredients, setAllowNegativeIngredients] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const selectedProduct = useMemo(
    () => data.products.find((p) => p.id === productId) || data.products[0],
    [data.products, productId]
  );

  const linkedRecipe = useMemo(() => {
    if (!selectedProduct) return undefined;
    return (
      data.recipes.find((r) => r.id === selectedProduct.recipeId) ??
      data.recipes.find((r) => r.productId === selectedProduct.id)
    );
  }, [data.recipes, selectedProduct]);

  const produced = Math.max(0, Number(producedQty) || 0);
  const damaged = Math.max(0, Number(damagedQty) || 0);
  const goodQty = Math.max(0, round2(produced - damaged));

  const requiredIngredients = useMemo(() => {
    if (!linkedRecipe || produced <= 0) return [];
    const factor = produced / Math.max(1, linkedRecipe.yieldQty);
    return linkedRecipe.items.map((it) => {
      const ing = data.ingredients.find((i) => i.id === it.ingredientId);
      const needQty = round2(it.quantity * factor);
      return {
        id: it.ingredientId,
        name: ing?.name || 'วัตถุดิบ',
        unit: ing?.unit || '',
        needQty,
        stockQty: ing?.stockQty ?? 0,
        sufficient: (ing?.stockQty ?? 0) >= needQty,
      };
    });
  }, [linkedRecipe, produced, data.ingredients]);

  const suggestedLot = `LOT-${date.replace(/-/g, '')}-${String(
    data.productions.length + 1
  ).padStart(3, '0')}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct) {
      setError('กรุณาเลือกสินค้าที่ผลิต');
      return;
    }
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const updated = await api.createProduction({
        date,
        productId: selectedProduct.id,
        recipeId: linkedRecipe?.id,
        producedQty: produced,
        damagedQty: damaged,
        lotNumber: lotNumber.trim() || suggestedLot,
        note,
        allowNegativeIngredients,
        clientRequestId: makeClientRequestId(),
      });
      onDataChange(updated);
      setLotNumber('');
      setNote('');
      setDamagedQty('0');
      setSuccess(
        `บันทึกการผลิต "${selectedProduct.name}" ล็อต ${lotNumber.trim() || suggestedLot} สำเร็จ (พร้อมขาย +${goodQty} ชิ้น)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการผลิตได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#2C1E16]">บันทึกการผลิตและล็อตสินค้า</h1>
        <p className="text-sm text-[#6E5849]">
          บันทึกจำนวนผลิต ของเสีย ตัดสต็อกวัตถุดิบตามสูตรอัตโนมัติ และเพิ่มสต็อกสินค้าพร้อมขาย
        </p>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-[#E7DFD3] rounded-xl p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-[#2C1E16] flex items-center gap-2 pb-3 border-b border-[#EFE8DC]">
            <Factory className="w-4 h-4 text-[#EA580C]" />
            <span>บันทึกรอบการผลิตใหม่</span>
          </h2>

          {data.products.length === 0 ? (
            <div className="p-4 rounded-lg bg-[#FAF7F2] text-sm text-[#6E5849]">
              กรุณาเพิ่มสินค้าก่อนบันทึกการผลิต
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    วันที่ผลิต *
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    รหัสล็อตการผลิต
                  </label>
                  <input
                    type="text"
                    value={lotNumber}
                    onChange={(e) => setLotNumber(e.target.value)}
                    placeholder={suggestedLot}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  เลือกสินค้าที่ผลิต *
                </label>
                <select
                  value={selectedProduct?.id || ''}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                >
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.category || 'เบเกอรี่'}] {p.name}
                      {p.flavorOrVariant ? ` · ${p.flavorOrVariant}` : ''} ({p.sku}) — สต็อก {p.stockQty} {p.unit || 'ชิ้น'}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    จำนวนที่ผลิต *
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    step="1"
                    value={producedQty}
                    onChange={(e) => setProducedQty(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    เสีย / ชำรุด
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={damagedQty}
                    onChange={(e) => setDamagedQty(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    พร้อมขายสุทธิ
                  </label>
                  <div className="w-full px-3 py-2 bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg text-sm font-mono-num font-bold text-[#15803D]">
                    {formatNumber(goodQty)} ชิ้น
                  </div>
                </div>
              </div>

              {/* Recipe Ingredient Preview */}
              {linkedRecipe ? (
                <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-[#2C1E16]">
                    วัตถุดิบที่จะตัดอัตโนมัติตามสูตร ({linkedRecipe.name}):
                  </p>
                  <div className="space-y-1">
                    {requiredIngredients.map((reqIng) => (
                      <div
                        key={reqIng.id}
                        className="flex justify-between text-xs tabular-nums"
                      >
                        <span className="text-[#2C1E16]">{reqIng.name}</span>
                        <span
                          className={
                            reqIng.sufficient
                              ? 'text-[#15803D] font-mono-num'
                              : 'text-[#B91C1C] font-semibold font-mono-num'
                          }
                        >
                          ใช้ {formatNumber(reqIng.needQty)} / เหลือ{' '}
                          {formatNumber(reqIng.stockQty)} {reqIng.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#6E5849] pt-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowNegativeIngredients}
                      onChange={(e) => setAllowNegativeIngredients(e.target.checked)}
                      className="rounded border-[#E0D5C5]"
                    />
                    <span>อนุญาตให้บันทึกแม้สต็อกวัตถุดิบยังไม่พอ (ติดลบชั่วคราว)</span>
                  </label>
                </div>
              ) : (
                <p className="text-xs text-[#6E5849] bg-[#FAF7F2] p-3 rounded-lg">
                  สินค้านี้ยังไม่ได้เชื่อมสูตร ระบบจะเพิ่มสต็อกสินค้าพร้อมขายโดยไม่ตัดวัตถุดิบ
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  หมายเหตุการผลิต
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น รอบอบเช้า 07:00 น."
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
              >
                {submitting ? 'กำลังบันทึก...' : 'บันทึกการผลิตและตัดสต็อกวัตถุดิบ'}
              </button>
            </>
          )}
        </form>

        {/* Production History Table */}
        <div className="lg:col-span-7 bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
          <div className="p-4 border-b border-[#EFE8DC]">
            <h2 className="text-base font-bold text-[#2C1E16]">
              ประวัติล็อตการผลิต ({data.productions.length} ล็อต)
            </h2>
          </div>

          {data.productions.length === 0 ? (
            <div className="p-10 text-center text-sm text-[#6E5849]">
              ยังไม่มีประวัติการผลิตในระบบ
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                  <tr>
                    <th className="py-3 px-4 text-left font-semibold">ล็อต / วันที่</th>
                    <th className="py-3 px-4 text-left font-semibold">สินค้า</th>
                    <th className="py-3 px-4 text-right font-semibold">ผลิต</th>
                    <th className="py-3 px-4 text-right font-semibold">เสีย</th>
                    <th className="py-3 px-4 text-right font-semibold">พร้อมขาย</th>
                    <th className="py-3 px-4 text-right font-semibold">คงเหลือในล็อต</th>
                    <th className="py-3 px-4 text-right font-semibold">ต้นทุนรวม/รอบ</th>
                    <th className="py-3 px-4 text-right font-semibold">ต้นทุน/ชิ้น</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFE8DC]">
                  {data.productions.map((b) => (
                    <tr key={b.id} className="hover:bg-[#FAF7F2]/60">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-mono-num font-medium text-[#2C1E16]">{b.lotNumber}</p>
                        <p className="text-xs text-[#6E5849] tabular-nums">{b.date}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-[#2C1E16]">
                          {b.productName}
                          {b.flavorOrVariant ? (
                            <span className="ml-1.5 text-xs text-[#EA580C]">
                              · {b.flavorOrVariant}
                            </span>
                          ) : null}
                        </p>
                        {b.note && <p className="text-xs text-[#6E5849]">{b.note}</p>}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {formatNumber(b.producedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#B91C1C]">
                        {formatNumber(b.damagedQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#15803D]">
                        {formatNumber(b.goodQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#EA580C]">
                        {formatNumber(b.remainingQty ?? b.goodQty)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num">
                        {formatTHB(b.batchCost)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-medium text-[#2C1E16]">
                        {formatTHB(b.unitCost)}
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
  );
};
