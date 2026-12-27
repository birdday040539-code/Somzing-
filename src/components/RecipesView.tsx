import React, {useMemo, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChefHat,
  Edit3,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import type {BakeryData, Ingredient, Recipe, RecipeItem} from '../types/bakery.ts';
import {calculateRecipeCost} from '../utils/accounting.ts';
import {api} from '../utils/api.ts';
import {formatNumber, formatTHB, makeClientRequestId} from '../utils/format.ts';

interface RecipesViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

export const RecipesView: React.FC<RecipesViewProps> = ({data, onDataChange}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Recipe | null>(null);
  const [priceModalIng, setPriceModalIng] = useState<Ingredient | null>(null);
  const [newIngCost, setNewIngCost] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Recipe form state
  const [name, setName] = useState('');
  const [productId, setProductId] = useState('');
  const [yieldQty, setYieldQty] = useState('10');
  const [laborCost, setLaborCost] = useState('0');
  const [overheadCost, setOverheadCost] = useState('0');
  const [packagingCostPerUnit, setPackagingCostPerUnit] = useState('0');
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<RecipeItem[]>([]);

  const ingMap = useMemo(
    () => new Map(data.ingredients.map((i) => [i.id, i])),
    [data.ingredients]
  );

  const previewCosts = useMemo(
    () =>
      calculateRecipeCost(
        {
          items,
          yieldQty: Number(yieldQty) || 1,
          laborCost: Number(laborCost) || 0,
          overheadCost: Number(overheadCost) || 0,
          packagingCostPerUnit: Number(packagingCostPerUnit) || 0,
        },
        data.ingredients
      ),
    [items, yieldQty, laborCost, overheadCost, packagingCostPerUnit, data.ingredients]
  );

  const openCreate = () => {
    setEditing(null);
    setName('');
    setProductId('');
    setYieldQty('10');
    setLaborCost('0');
    setOverheadCost('0');
    setPackagingCostPerUnit('0');
    setNotes('');
    setItems(
      data.ingredients[0]
        ? [{ingredientId: data.ingredients[0].id, quantity: 100}]
        : []
    );
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (r: Recipe) => {
    setEditing(r);
    setName(r.name);
    setProductId(r.productId || '');
    setYieldQty(String(r.yieldQty));
    setLaborCost(String(r.laborCost));
    setOverheadCost(String(r.overheadCost));
    setPackagingCostPerUnit(String(r.packagingCostPerUnit));
    setNotes(r.notes || '');
    setItems(r.items.map((i) => ({...i})));
    setError(null);
    setModalOpen(true);
  };

  const addItemRow = () => {
    if (data.ingredients.length === 0) return;
    setItems((prev) => [
      ...prev,
      {ingredientId: data.ingredients[0].id, quantity: 10},
    ]);
  };

  const updateItemRow = (idx: number, patch: Partial<RecipeItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? {...it, ...patch} : it)));
  };

  const removeItemRow = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        name,
        productId: productId || undefined,
        yieldQty: Number(yieldQty) || 1,
        laborCost: Number(laborCost) || 0,
        overheadCost: Number(overheadCost) || 0,
        packagingCostPerUnit: Number(packagingCostPerUnit) || 0,
        items,
        notes,
        clientRequestId: makeClientRequestId(),
      };
      const updated = editing
        ? await api.updateRecipe(editing.id, payload)
        : await api.createRecipe(payload);
      onDataChange(updated);
      setModalOpen(false);
      setSuccess(
        editing
          ? `บันทึกการแก้ไขสูตร "${name}" และอัปเดตต้นทุนสินค้าที่เชื่อมโยงแล้ว`
          : `เพิ่มสูตร "${name}" เรียบร้อยแล้ว`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกสูตรได้');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (r: Recipe) => {
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.deleteRecipe(r.id);
      onDataChange(updated);
      setSuccess(`ลบสูตร "${r.name}" เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบสูตรได้');
    }
  };

  const handleUpdateIngredientPrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!priceModalIng) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateIngredient(priceModalIng.id, {
        unitCost: Number(newIngCost) || 0,
      });
      onDataChange(updated);
      setSuccess(
        `ปรับราคาวัตถุดิบ "${priceModalIng.name}" และคำนวณต้นทุนทุกสูตร/สินค้าใหม่เรียบร้อยแล้ว`
      );
      setPriceModalIng(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถปรับราคาวัตถุดิบได้');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#2C1E16]">สูตรขนมและคำนวณต้นทุนการผลิต</h1>
          <p className="text-sm text-[#6E5849]">
            กำหนดสูตรวัตถุดิบ ค่าแรง ค่าใช้จ่ายผลิต และปรับราคาวัตถุดิบเพื่อคำนวณต้นทุนต่อชิ้นอัตโนมัติ
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          disabled={data.ingredients.length === 0}
          className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer self-start whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>สร้างสูตรขนมใหม่</span>
        </button>
      </div>

      {data.ingredients.length === 0 && (
        <div className="p-4 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-sm">
          กรุณาเพิ่มรายการวัตถุดิบในเมนู &ldquo;คลังวัตถุดิบและสินค้า&rdquo; ก่อนสร้างสูตรขนม
        </div>
      )}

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

      {/* Quick Ingredient Price Adjuster Bar */}
      {data.ingredients.length > 0 && (
        <div className="bg-white border border-[#E7DFD3] rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-[#2C1E16] flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-[#EA580C]" />
              <span>ปรับราคาวัตถุดิบต่อหน่วย (อัปเดตต้นทุนทุกสูตรอัตโนมัติ)</span>
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {data.ingredients.map((ing) => (
              <button
                key={ing.id}
                type="button"
                onClick={() => {
                  setPriceModalIng(ing);
                  setNewIngCost(String(ing.unitCost));
                }}
                className="px-3 py-1.5 bg-[#FAF7F2] hover:bg-[#FFF7ED] border border-[#E0D5C5] hover:border-[#EA580C] rounded-lg text-xs text-[#2C1E16] transition-colors cursor-pointer"
              >
                {ing.name}:{' '}
                <span className="font-mono-num font-semibold text-[#EA580C]">
                  {formatTHB(ing.unitCost)}/{ing.unit}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Recipe Cards */}
      {data.recipes.length === 0 ? (
        <div className="bg-white border border-[#E7DFD3] rounded-xl p-10 text-center text-sm text-[#6E5849]">
          ยังไม่มีสูตรขนมในระบบ
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {data.recipes.map((r) => {
            const cost = calculateRecipeCost(r, data.ingredients);
            const linkedProduct = data.products.find((p) => p.id === r.productId);
            return (
              <div
                key={r.id}
                className="bg-white border border-[#E7DFD3] rounded-xl p-6 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EFE8DC]">
                    <div>
                      <div className="flex items-center gap-2">
                        <ChefHat className="w-4 h-4 text-[#EA580C]" />
                        <h3 className="text-base font-bold text-[#2C1E16]">{r.name}</h3>
                      </div>
                      <p className="text-xs text-[#6E5849] mt-1">
                        ผลผลิตต่อรอบ: {formatNumber(r.yieldQty)} ชิ้น
                        {linkedProduct ? ` · สินค้า: ${linkedProduct.name}` : ' · ยังไม่เชื่อมสินค้า'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="p-1.5 text-[#6E5849] hover:text-[#EA580C] rounded-md hover:bg-[#FAF7F2] cursor-pointer"
                        title="แก้ไขสูตร"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(r)}
                        className="p-1.5 text-[#6E5849] hover:text-[#B91C1C] rounded-md hover:bg-[#FEF2F2] cursor-pointer"
                        title="ลบสูตร"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Ingredients table inside recipe */}
                  <div className="mt-3 space-y-1.5">
                    {r.items.map((it, idx) => {
                      const ing = ingMap.get(it.ingredientId);
                      const lineCost = ing ? it.quantity * ing.unitCost : 0;
                      return (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-xs py-1 border-b border-[#FAF7F2]"
                        >
                          <span className="text-[#2C1E16]">
                            {ing ? ing.name : 'ไม่พบวัตถุดิบ'} ({formatNumber(it.quantity)}{' '}
                            {ing?.unit || ''})
                          </span>
                          <span className="font-mono-num text-[#6E5849]">
                            {formatTHB(lineCost)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Cost Breakdown Footer */}
                <div className="bg-[#FAF7F2] rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[#6E5849]">วัตถุดิบ/รอบ</p>
                    <p className="font-mono-num font-semibold text-[#2C1E16] mt-0.5">
                      {formatTHB(cost.materialBatchCost)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6E5849]">ค่าแรง+ผลิต/รอบ</p>
                    <p className="font-mono-num font-semibold text-[#2C1E16] mt-0.5">
                      {formatTHB(r.laborCost + r.overheadCost)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6E5849]">ต้นทุนรวม/รอบ</p>
                    <p className="font-mono-num font-semibold text-[#2C1E16] mt-0.5">
                      {formatTHB(cost.totalBatchCost)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6E5849]">ต้นทุนรวม/ชิ้น</p>
                    <p className="font-mono-num font-bold text-[#EA580C] text-sm mt-0.5">
                      {formatTHB(cost.totalCostPerUnit)}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Recipe Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveRecipe}
            className="bg-white border border-[#E7DFD3] rounded-2xl max-w-2xl w-full p-6 space-y-5 my-8"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EFE8DC]">
              <h3 className="text-lg font-bold text-[#2C1E16]">
                {editing ? `แก้ไขสูตร: ${editing.name}` : 'สร้างสูตรขนมใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ชื่อสูตรขนม *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="เช่น สูตรเค้กส้มซิ่ง (10 ชิ้น)"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  เชื่อมกับสินค้า (อัปเดตต้นทุนสินค้าอัตโนมัติ)
                </label>
                <select
                  value={productId}
                  onChange={(e) => setProductId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                >
                  <option value="">-- ยังไม่เชื่อมสินค้า --</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Ingredient Rows */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[#2C1E16]">
                  รายการวัตถุดิบและปริมาณที่ใช้ต่อรอบการผลิต *
                </label>
                <button
                  type="button"
                  onClick={addItemRow}
                  className="text-xs font-medium text-[#EA580C] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>เพิ่มวัตถุดิบ</span>
                </button>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {items.map((item, idx) => {
                  const ing = ingMap.get(item.ingredientId);
                  const lineCost = ing ? item.quantity * ing.unitCost : 0;
                  return (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={item.ingredientId}
                        onChange={(e) =>
                          updateItemRow(idx, {ingredientId: e.target.value})
                        }
                        className="col-span-6 px-2.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs"
                      >
                        {data.ingredients.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name} ({formatTHB(i.unitCost)}/{i.unit})
                          </option>
                        ))}
                      </select>
                      <div className="col-span-3 relative">
                        <input
                          type="number"
                          min={0.01}
                          step="0.01"
                          required
                          value={item.quantity}
                          onChange={(e) =>
                            updateItemRow(idx, {quantity: Number(e.target.value) || 0})
                          }
                          className="w-full px-2.5 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-xs font-mono-num"
                        />
                        <span className="text-[10px] text-[#6E5849] absolute right-2 top-2.5">
                          {ing?.unit || ''}
                        </span>
                      </div>
                      <span className="col-span-2 text-right text-xs font-mono-num text-[#2C1E16]">
                        {formatTHB(lineCost)}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItemRow(idx)}
                        className="col-span-1 p-1.5 text-[#9A8473] hover:text-[#B91C1C] flex justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Labor, Overhead, Yield */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ได้จำนวน (ชิ้น/รอบ) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  step="1"
                  value={yieldQty}
                  onChange={(e) => setYieldQty(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ค่าแรง/รอบ (บาท)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={laborCost}
                  onChange={(e) => setLaborCost(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ค่าใช้จ่ายผลิต/รอบ
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={overheadCost}
                  onChange={(e) => setOverheadCost(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  บรรจุภัณฑ์/ชิ้น (บาท)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={packagingCostPerUnit}
                  onChange={(e) => setPackagingCostPerUnit(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
            </div>

            {/* Live Cost Calculation Box */}
            <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4 grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xs text-[#6E5849]">ต้นทุนวัตถุดิบรวม</p>
                <p className="text-base font-bold text-[#2C1E16] font-mono-num">
                  {formatTHB(previewCosts.materialBatchCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5849]">ต้นทุนต่อรอบการผลิต</p>
                <p className="text-base font-bold text-[#2C1E16] font-mono-num">
                  {formatTHB(previewCosts.totalBatchCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5849]">ต้นทุนสุทธิต่อชิ้น</p>
                <p className="text-base font-bold text-[#EA580C] font-mono-num">
                  {formatTHB(previewCosts.totalCostPerUnit)}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                วิธีทำ / หมายเหตุสูตร
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="เช่น อุณหภูมิเตาอบ เวลาอบ หรือข้อควรระวัง"
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE8DC]">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-sm bg-[#EA580C] hover:bg-[#C2410C] text-white font-medium rounded-lg cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกสูตร'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Ingredient Price Update Modal */}
      {priceModalIng && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleUpdateIngredientPrice}
            className="bg-white border border-[#E7DFD3] rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-[#2C1E16]">
              ปรับราคาวัตถุดิบ: {priceModalIng.name}
            </h3>
            <p className="text-xs text-[#6E5849]">
              เมื่อปรับราคาต่อหน่วย ระบบจะคำนวณต้นทุนทุกสูตรและสินค้าที่ใช้วัตถุดิบนี้ให้ใหม่อัตโนมัติ
            </p>
            <div>
              <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                ราคาต่อ {priceModalIng.unit} (บาท)
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.001"
                value={newIngCost}
                onChange={(e) => setNewIngCost(e.target.value)}
                className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPriceModalIng(null)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-sm bg-[#EA580C] hover:bg-[#C2410C] text-white font-medium rounded-lg cursor-pointer"
              >
                {saving ? 'กำลังอัปเดต...' : 'อัปเดตราคาและคำนวณใหม่'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
