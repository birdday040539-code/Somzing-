import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  History,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  BakeryData,
  Product,
  ProductCategory,
} from '../types/bakery.ts';
import {PRODUCT_CATEGORIES} from '../types/bakery.ts';
import {calculateProductProfit, round2} from '../utils/accounting.ts';
import {api} from '../utils/api.ts';
import {
  formatExactTHB,
  formatNumber,
  formatTHB,
  formatThaiDateTime,
  makeClientRequestId,
} from '../utils/format.ts';
import {ProductThumbnail} from './ProductThumbnail.tsx';

interface ProductsViewProps {
  data: BakeryData;
  onDataChange: (next: BakeryData) => void;
}

const PRESET_IMAGES = [
  {label: 'เค้กส้มซิ่ง', url: '/src/assets/images/product_orange_cake_1798371775281.jpg'},
  {label: 'ครัวซองต์', url: '/src/assets/images/product_butter_croissant_1798371776606.jpg'},
  {label: 'โชกุปัง/ขนมปัง', url: '/src/assets/images/product_milk_bread_1798371775932.jpg'},
  {label: 'บราวนี่', url: '/src/assets/images/product_fudge_brownie_1798371777140.jpg'},
  {label: 'ชีสเค้ก', url: '/src/assets/images/product_basque_cheesecake_1798371778610.jpg'},
];

function resolveCategory(p: Product): ProductCategory {
  if (p.category && PRODUCT_CATEGORIES.includes(p.category)) return p.category;
  const n = p.name.toLowerCase();
  if (n.includes('วาฟเฟิล') || n.includes('waffle')) return 'วาฟเฟิล';
  if (n.includes('บราวนี่') || n.includes('brownie')) return 'บราวนี่';
  return 'เค้ก';
}

async function resizeImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 480;
        let w = img.width;
        let h = img.height;
        if (w > h && w > maxSide) {
          h = Math.round((h * maxSide) / w);
          w = maxSide;
        } else if (h >= w && h > maxSide) {
          w = Math.round((w * maxSide) / h);
          h = maxSide;
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('ไม่สามารถประมวลผลรูปภาพได้'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => reject(new Error('ไฟล์รูปภาพไม่ถูกต้อง'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

export const ProductsView: React.FC<ProductsViewProps> = ({data, onDataChange}) => {
  const [categoryTab, setCategoryTab] = useState<'all' | ProductCategory>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Waffle Shared Selling Price Bar
  const [wafflePriceInput, setWafflePriceInput] = useState(
    String(data.settings.waffleSharedPrice ?? 0)
  );
  const [savingWafflePrice, setSavingWafflePrice] = useState(false);

  // Cost History Modal
  const [historyFilterProduct, setHistoryFilterProduct] = useState<Product | 'all' | null>(
    null
  );

  useEffect(() => {
    setWafflePriceInput(String(data.settings.waffleSharedPrice ?? 0));
  }, [data.settings.waffleSharedPrice]);

  // Form fields
  const [category, setCategory] = useState<ProductCategory>('วาฟเฟิล');
  const [name, setName] = useState('');
  const [flavorOrVariant, setFlavorOrVariant] = useState('');
  const [unit, setUnit] = useState('ชิ้น');
  const [sku, setSku] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [useSharedCategoryPrice, setUseSharedCategoryPrice] = useState(true);
  const [materialCost, setMaterialCost] = useState('0');
  const [packagingCost, setPackagingCost] = useState('0');
  const [overheadCost, setOverheadCost] = useState('0');
  const [stockQty, setStockQty] = useState('0');
  const [minStockQty, setMinStockQty] = useState('5');
  const [recipeId, setRecipeId] = useState('');
  const [active, setActive] = useState(true);
  const [costChangeReason, setCostChangeReason] = useState('');

  const categoryCounts = useMemo(() => {
    const counts: Record<'all' | ProductCategory, number> = {
      all: data.products.length,
      วาฟเฟิล: 0,
      เค้ก: 0,
      บราวนี่: 0,
    };
    for (const p of data.products) {
      counts[resolveCategory(p)] += 1;
    }
    return counts;
  }, [data.products]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products
      .filter((p) => (categoryTab === 'all' ? true : resolveCategory(p) === categoryTab))
      .filter(
        (p) =>
          !q ||
          p.name.toLowerCase().includes(q) ||
          (p.flavorOrVariant || '').toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q)
      );
  }, [data.products, categoryTab, search]);

  const selectedRecipeCost = useMemo(() => {
    if (!recipeId) return null;
    const recipe = data.recipes.find((r) => r.id === recipeId);
    if (!recipe) return null;
    const ingMap = new Map(data.ingredients.map((i) => [i.id, i]));
    const matBatch = recipe.items.reduce((sum, item) => {
      const ing = ingMap.get(item.ingredientId);
      return sum + (ing ? ing.unitCost * item.quantity : 0);
    }, 0);
    const y = Math.max(1, recipe.yieldQty || 1);
    return {
      material: round2(matBatch / y),
      packaging: round2(recipe.packagingCostPerUnit || 0),
      overhead: round2(((recipe.laborCost || 0) + (recipe.overheadCost || 0)) / y),
    };
  }, [recipeId, data.recipes, data.ingredients]);

  const previewMaterialCost = selectedRecipeCost
    ? selectedRecipeCost.material
    : Number(materialCost) || 0;
  const previewPackagingCost = selectedRecipeCost
    ? selectedRecipeCost.packaging
    : Number(packagingCost) || 0;
  const previewOverheadCost = selectedRecipeCost
    ? selectedRecipeCost.overhead
    : Number(overheadCost) || 0;

  const previewTotalCost = round2(
    previewMaterialCost + previewPackagingCost + previewOverheadCost
  );
  const sharedWaffleVal = Number(data.settings.waffleSharedPrice) || 0;
  const effectivePriceInput =
    category === 'วาฟเฟิล' && useSharedCategoryPrice && sharedWaffleVal > 0
      ? sharedWaffleVal
      : Number(sellingPrice) || 0;
  const previewProfit = round2(effectivePriceInput - previewTotalCost);
  const previewMargin =
    effectivePriceInput > 0 ? round2((previewProfit / effectivePriceInput) * 100) : 0;

  const openCreate = useCallback(
    (presetCategory?: ProductCategory) => {
      const defaultCat: ProductCategory =
        presetCategory || (categoryTab !== 'all' ? categoryTab : 'วาฟเฟิล');
      setEditing(null);
      setCategory(defaultCat);
      setName('');
      setFlavorOrVariant('');
      setUnit('ชิ้น');
      setSku(`SX-${String(data.products.length + 1).padStart(3, '0')}`);
      setImageUrl('');
      const sharedPrice = Number(data.settings.waffleSharedPrice) || 0;
      const shouldShare = defaultCat === 'วาฟเฟิล';
      setUseSharedCategoryPrice(shouldShare);
      setSellingPrice(shouldShare && sharedPrice > 0 ? String(sharedPrice) : '');
      setMaterialCost('0');
      setPackagingCost('0');
      setOverheadCost('0');
      setStockQty('0');
      setMinStockQty('5');
      setRecipeId('');
      setActive(true);
      setCostChangeReason('');
      setError(null);
      setModalOpen(true);
    },
    [data.products.length, data.settings.waffleSharedPrice, categoryTab]
  );

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail === 'open-product-modal') {
        setModalOpen((prev) => {
          if (!prev) openCreate();
          return true;
        });
      } else if (detail === 'close-product-modal') {
        setModalOpen(false);
      }
    };
    window.addEventListener('somxing:tour-action', handler);
    return () => window.removeEventListener('somxing:tour-action', handler);
  }, [openCreate]);

  const openEdit = (p: Product) => {
    const cat = resolveCategory(p);
    setEditing(p);
    setCategory(cat);
    setName(p.name);
    setFlavorOrVariant(p.flavorOrVariant || '');
    setUnit(p.unit || 'ชิ้น');
    setSku(p.sku);
    setImageUrl(p.imageUrl || '');
    setUseSharedCategoryPrice(cat === 'วาฟเฟิล' ? p.useSharedCategoryPrice !== false : false);
    setSellingPrice(String(p.sellingPrice));
    setMaterialCost(String(p.materialCostPerUnit));
    setPackagingCost(String(p.packagingCostPerUnit));
    setOverheadCost(String(p.overheadCostPerUnit));
    setStockQty(String(p.stockQty));
    setMinStockQty(String(p.minStockQty));
    setRecipeId(p.recipeId || '');
    setActive(p.active);
    setCostChangeReason('');
    setError(null);
    setModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      setImageUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ');
    }
  };

  const handleSaveWaffleSharedPrice = async () => {
    const val = Number(wafflePriceInput);
    if (!Number.isFinite(val) || val < 0) {
      setError('กรุณากรอกราคาขายกลางวาฟเฟิลเป็นตัวเลขที่ถูกต้อง');
      return;
    }
    setSavingWafflePrice(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.updateWaffleSharedPrice(val);
      onDataChange(updated);
      setSuccess(
        `อัปเดตราคาขายกลางวาฟเฟิลทุกรสเป็น ${formatExactTHB(val)} แล้ว (ต้นทุนต่อชิ้นของแต่ละไส้ยังคงแยกอิสระ)`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถตั้งราคาขายกลางวาฟเฟิลได้');
    } finally {
      setSavingWafflePrice(false);
    }
  };

  const handleToggleActive = async (p: Product) => {
    setTogglingId(p.id);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.updateProduct(p.id, {active: !p.active});
      onDataChange(updated);
      setSuccess(
        !p.active
          ? `เปิดขาย "${p.name}" ในหน้า POS แล้ว`
          : `ปิดขาย "${p.name}" ชั่วคราวแล้ว`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะสินค้าได้');
    } finally {
      setTogglingId(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        name,
        category,
        flavorOrVariant: flavorOrVariant.trim(),
        unit: unit.trim() || 'ชิ้น',
        sku,
        imageUrl,
        sellingPrice: effectivePriceInput,
        useSharedCategoryPrice: category === 'วาฟเฟิล' ? useSharedCategoryPrice : false,
        materialCostPerUnit: previewMaterialCost,
        packagingCostPerUnit: previewPackagingCost,
        overheadCostPerUnit: previewOverheadCost,
        stockQty: Number(stockQty) || 0,
        minStockQty: Number(minStockQty) || 0,
        recipeId: recipeId || undefined,
        active,
        costChangeReason: costChangeReason.trim() || undefined,
        clientRequestId: makeClientRequestId(),
      };
      const updated = editing
        ? await api.updateProduct(editing.id, payload)
        : await api.createProduct(payload);
      onDataChange(updated);
      setModalOpen(false);
      setSuccess(
        editing
          ? `แก้ไขสินค้า "${name}" เรียบร้อยแล้ว`
          : `เพิ่มสินค้า "${name}" เรียบร้อยแล้ว`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกสินค้าได้');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: Product) => {
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.deleteProduct(p.id);
      onDataChange(updated);
      setSuccess(`ลบสินค้า "${p.name}" เรียบร้อยแล้ว`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบสินค้าได้');
    }
  };

  const historyRows = useMemo(() => {
    if (!historyFilterProduct) return [];
    if (historyFilterProduct === 'all') return data.costHistory;
    return data.costHistory.filter((h) => h.productId === historyFilterProduct.id);
  }, [historyFilterProduct, data.costHistory]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#2C1E16]">
            จัดการสินค้า 3 หมวดและกำไรต่อชิ้น
          </h1>
          <p className="text-sm text-[#6E5849]">
            แบ่งหมวด วาฟเฟิล · เค้ก · บราวนี่ แยกต้นทุนแต่ละไส้/รสชาติ ตั้งราคาขายกลางวาฟเฟิล และดูประวัติเปลี่ยนต้นทุน
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={() => setHistoryFilterProduct('all')}
            className="px-3.5 py-2.5 bg-white border border-[#E0D5C5] hover:bg-[#FAF7F2] text-[#2C1E16] text-sm font-medium rounded-lg transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <History className="w-4 h-4 text-[#6E5849]" />
            <span>ประวัติต้นทุน ({data.costHistory.length})</span>
          </button>
          <button
            type="button"
            data-tour="btn-add-product"
            onClick={() => openCreate()}
            className="px-4 py-2.5 bg-[#EA580C] hover:bg-[#C2410C] text-white text-sm font-medium rounded-lg transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มสินค้าใหม่</span>
          </button>
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            {id: 'all', label: 'ทั้งหมด'},
            {id: 'วาฟเฟิล', label: 'วาฟเฟิล'},
            {id: 'เค้ก', label: 'เค้ก'},
            {id: 'บราวนี่', label: 'บราวนี่'},
          ] as const
        ).map((tab) => {
          const isActive = categoryTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'bg-[#2C1E16] text-white border-[#2C1E16]'
                  : 'bg-white text-[#6E5849] border-[#E7DFD3] hover:text-[#2C1E16] hover:bg-[#FAF7F2]'
              }`}
            >
              {tab.label}{' '}
              <span
                className={`font-mono-num text-xs ml-1 ${
                  isActive ? 'text-[#FDBA74]' : 'text-[#9A8473]'
                }`}
              >
                ({categoryCounts[tab.id]})
              </span>
            </button>
          );
        })}
      </div>

      {/* Waffle Unified Shared Price Control Bar */}
      {(categoryTab === 'all' || categoryTab === 'วาฟเฟิล') && (
        <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-white border border-[#FED7AA] flex items-center justify-center text-[#EA580C] shrink-0 mt-0.5">
              <Tag className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-[#9A3412]">
                ราคาขายกลางหมวดวาฟเฟิล (ทุกรสชาติ / ทุกหน้า)
              </p>
              <p className="text-xs text-[#6E5849] mt-0.5">
                ตั้งราคาขายเดียวสำหรับวาฟเฟิลที่เปิดใช้ราคาขายกลาง โดยระบบยังคงแยกต้นทุนต่อชิ้นของแต่ละไส้อิสระจากกัน
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-white border border-[#E0D5C5] rounded-lg px-3 py-1.5">
              <span className="text-xs text-[#6E5849]">ราคาขายกลาง</span>
              <input
                type="number"
                min={0}
                step="0.5"
                value={wafflePriceInput}
                onChange={(e) => setWafflePriceInput(e.target.value)}
                className="w-20 text-right font-mono-num font-bold text-sm text-[#2C1E16] focus:outline-none"
              />
              <span className="text-xs text-[#6E5849]">บาท</span>
            </div>
            <button
              type="button"
              disabled={savingWafflePrice}
              onClick={handleSaveWaffleSharedPrice}
              className="px-4 py-2 bg-[#EA580C] hover:bg-[#C2410C] disabled:opacity-50 text-white text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {savingWafflePrice ? 'กำลังอัปเดต...' : 'ตั้งราคาขายกลางวาฟเฟิลทุกรส'}
            </button>
          </div>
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

      <div className="bg-white border border-[#E7DFD3] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#EFE8DC] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <p className="text-sm font-medium text-[#2C1E16]">
            รายการสินค้า ({filtered.length} รายการ)
          </p>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#9A8473] absolute left-3 top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อขนม รสชาติ ไส้ หรือ SKU..."
              className="w-full pl-9 pr-3 py-1.5 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#6E5849]">
            ยังไม่มีสินค้าในหมวดนี้ กด &ldquo;เพิ่มสินค้าใหม่&rdquo; เพื่อเริ่มต้น
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849]">
                <tr>
                  <th className="py-3 px-4 text-left font-semibold">สินค้า / หมวด / ไส้-รสชาติ</th>
                  <th className="py-3 px-4 text-right font-semibold">ราคาขาย</th>
                  <th className="py-3 px-4 text-right font-semibold">วัตถุดิบ</th>
                  <th className="py-3 px-4 text-right font-semibold">บรรจุภัณฑ์</th>
                  <th className="py-3 px-4 text-right font-semibold">ค่าแรง/ผลิต</th>
                  <th className="py-3 px-4 text-right font-semibold">ต้นทุนรวม/ชิ้น</th>
                  <th className="py-3 px-4 text-right font-semibold">กำไร/ชิ้น</th>
                  <th className="py-3 px-4 text-right font-semibold">พร้อมขาย</th>
                  <th className="py-3 px-4 text-center font-semibold">สถานะขาย</th>
                  <th className="py-3 px-4 text-right font-semibold">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8DC]">
                {filtered.map((p) => {
                  const cat = resolveCategory(p);
                  const {profitPerUnit, profitMarginPct} = calculateProductProfit(p);
                  const unitLabel = p.unit || 'ชิ้น';
                  return (
                    <tr key={p.id} className="hover:bg-[#FAF7F2]/60">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <ProductThumbnail
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-11 h-11 rounded-lg"
                          />
                          <div>
                            <p className="font-semibold text-[#2C1E16]">
                              {p.name}
                              {p.flavorOrVariant && (
                                <span className="ml-1.5 text-xs font-medium text-[#EA580C]">
                                  · {p.flavorOrVariant}
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[#6E5849] tabular-nums">
                              {p.sku} · หมวด{cat}
                              {cat === 'วาฟเฟิล' && p.useSharedCategoryPrice !== false
                                ? ' (ราคากลาง)'
                                : ''}
                              {p.recipeId ? ' · เชื่อมสูตร' : ''}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-semibold text-[#2C1E16] whitespace-nowrap">
                        {formatTHB(p.sellingPrice)}
                        <span className="text-[11px] font-normal text-[#9A8473]">
                          /{unitLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                        {formatTHB(p.materialCostPerUnit)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                        {formatTHB(p.packagingCostPerUnit)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num text-[#6E5849]">
                        {formatTHB(p.overheadCostPerUnit)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num font-medium text-[#2C1E16]">
                        {formatTHB(p.totalCostPerUnit)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono-num font-semibold whitespace-nowrap ${
                          profitPerUnit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                        }`}
                      >
                        {formatTHB(profitPerUnit)}{' '}
                        <span className="text-[11px] font-normal">
                          ({formatNumber(profitMarginPct)}%)
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-num whitespace-nowrap">
                        <span
                          className={
                            p.stockQty <= p.minStockQty
                              ? 'text-[#B45309] font-semibold'
                              : 'text-[#2C1E16]'
                          }
                        >
                          {formatNumber(p.stockQty)} {unitLabel}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <button
                          type="button"
                          disabled={togglingId === p.id}
                          onClick={() => handleToggleActive(p)}
                          className={`px-2.5 py-1 text-xs font-semibold rounded-md border transition-colors cursor-pointer ${
                            p.active
                              ? 'bg-[#F0FDF4] border-[#BBF7D0] text-[#15803D] hover:bg-[#DCFCE7]'
                              : 'bg-[#FEF2F2] border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]'
                          }`}
                          title="กดเพื่อสลับเปิด/ปิดขายในหน้า POS"
                        >
                          {p.active ? 'เปิดขาย' : 'ปิดขาย'}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setHistoryFilterProduct(p)}
                            className="p-1.5 text-[#6E5849] hover:text-[#2C1E16] rounded-md hover:bg-[#FAF7F2] cursor-pointer"
                            title="ดูประวัติเปลี่ยนต้นทุน"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="p-1.5 text-[#6E5849] hover:text-[#EA580C] rounded-md hover:bg-[#FAF7F2] cursor-pointer"
                            title="แก้ไขสินค้า"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-1.5 text-[#6E5849] hover:text-[#B91C1C] rounded-md hover:bg-[#FEF2F2] cursor-pointer"
                            title="ลบสินค้า"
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

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="bg-white border border-[#E7DFD3] rounded-2xl max-w-2xl w-full p-6 space-y-5 my-8"
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#EFE8DC]">
              <h3 className="text-lg font-bold text-[#2C1E16]">
                {editing ? `แก้ไขสินค้า: ${editing.name}` : 'เพิ่มสินค้าใหม่'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Category + Name + Flavor + SKU + Unit */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  หมวดหมู่สินค้า *
                </label>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value as ProductCategory;
                    setCategory(nextCat);
                    if (nextCat === 'วาฟเฟิล') {
                      setUseSharedCategoryPrice(true);
                      if (sharedWaffleVal > 0) {
                        setSellingPrice(String(sharedWaffleVal));
                      }
                    } else {
                      setUseSharedCategoryPrice(false);
                    }
                  }}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-medium"
                >
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div data-tour="input-product-name" className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ชื่อขนม *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    category === 'วาฟเฟิล'
                      ? 'เช่น วาฟเฟิลเบลเยียมไส้ช็อกโกแลต'
                      : category === 'บราวนี่'
                        ? 'เช่น บราวนี่ดาร์กช็อกโกแลตหน้าฟิล์ม'
                        : 'เช่น เค้กส้มซิ่งหน้านิ่ม'
                  }
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ตัวเลือก / ไส้ / หน้า / รสชาติ
                </label>
                <input
                  type="text"
                  value={flavorOrVariant}
                  onChange={(e) => setFlavorOrVariant(e.target.value)}
                  placeholder={
                    category === 'วาฟเฟิล'
                      ? 'เช่น ไส้ฝอยทอง / หน้าช็อกโกแลต'
                      : 'เช่น รสส้มซิ่ง / อัลมอนด์'
                  }
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  รหัสสินค้า (SKU) *
                </label>
                <input
                  type="text"
                  required
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  หน่วยขาย *
                </label>
                <input
                  type="text"
                  required
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="ชิ้น / กล่อง / ปอนด์"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            </div>

            {/* Image Picker + Upload */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-[#2C1E16]">รูปภาพสินค้า</label>
              <div className="flex flex-wrap items-center gap-3">
                <ProductThumbnail
                  src={imageUrl}
                  alt={name || 'ตัวอย่างรูป'}
                  className="w-16 h-16 rounded-xl"
                />
                <label className="px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] hover:bg-[#F4EFE6] rounded-lg text-xs font-medium text-[#2C1E16] cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" />
                  <span>อัปโหลดรูปจากเครื่อง</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {PRESET_IMAGES.map((img) => (
                    <button
                      key={img.url}
                      type="button"
                      onClick={() => setImageUrl(img.url)}
                      className={`px-2.5 py-1 text-xs rounded-md border cursor-pointer ${
                        imageUrl === img.url
                          ? 'border-[#EA580C] bg-[#FFF7ED] text-[#9A3412]'
                          : 'border-[#E0D5C5] text-[#6E5849] hover:bg-[#FAF7F2]'
                      }`}
                    >
                      {img.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Waffle Shared Price Checkbox */}
            {category === 'วาฟเฟิล' && (
              <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-medium text-[#9A3412] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={useSharedCategoryPrice}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setUseSharedCategoryPrice(checked);
                      if (checked && sharedWaffleVal > 0) {
                        setSellingPrice(String(sharedWaffleVal));
                      }
                    }}
                    className="rounded border-[#E0D5C5] text-[#EA580C]"
                  />
                  <span>
                    ใช้ราคาขายกลางหมวดวาฟเฟิล
                    {sharedWaffleVal > 0
                      ? ` (${formatExactTHB(sharedWaffleVal)})`
                      : ' (ยังไม่ได้กำหนดราคากลางด้านบน)'}
                  </span>
                </label>
                <span className="text-[11px] text-[#6E5849]">
                  ต้นทุนต่อไส้กรอกแยกได้ตามจริง
                </span>
              </div>
            )}

            {/* Pricing & Costing */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div data-tour="input-product-price">
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  ราคาขาย/{unit || 'ชิ้น'} *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  disabled={
                    category === 'วาฟเฟิล' &&
                    useSharedCategoryPrice &&
                    sharedWaffleVal > 0
                  }
                  value={
                    category === 'วาฟเฟิล' &&
                    useSharedCategoryPrice &&
                    sharedWaffleVal > 0
                      ? String(sharedWaffleVal)
                      : sellingPrice
                  }
                  onChange={(e) => setSellingPrice(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num disabled:opacity-70"
                />
              </div>
              <div
                data-tour="input-product-costs"
                className="col-span-1 sm:col-span-3 grid grid-cols-1 sm:grid-cols-3 gap-3"
              >
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    ต้นทุนวัตถุดิบ/{unit || 'ชิ้น'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={Boolean(recipeId)}
                    value={
                      selectedRecipeCost ? String(selectedRecipeCost.material) : materialCost
                    }
                    onChange={(e) => setMaterialCost(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num disabled:opacity-70"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    ค่าบรรจุภัณฑ์/{unit || 'ชิ้น'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={Boolean(recipeId)}
                    value={
                      selectedRecipeCost
                        ? String(selectedRecipeCost.packaging)
                        : packagingCost
                    }
                    onChange={(e) => setPackagingCost(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num disabled:opacity-70"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    ค่าแรงและผลิต/{unit || 'ชิ้น'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={Boolean(recipeId)}
                    value={
                      selectedRecipeCost ? String(selectedRecipeCost.overhead) : overheadCost
                    }
                    onChange={(e) => setOverheadCost(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num disabled:opacity-70"
                  />
                </div>
              </div>
            </div>

            {/* Live Cost & Margin Preview */}
            <div className="bg-[#FAF7F2] border border-[#EFE8DC] rounded-xl p-4 grid grid-cols-3 gap-4 text-center">
              <div>
                <p className="text-xs text-[#6E5849]">ต้นทุนรวมต่อ{unit || 'ชิ้น'}</p>
                <p className="text-base font-bold text-[#2C1E16] font-mono-num">
                  {formatTHB(previewTotalCost)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5849]">กำไรต่อ{unit || 'ชิ้น'}</p>
                <p
                  className={`text-base font-bold font-mono-num ${
                    previewProfit >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {formatTHB(previewProfit)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6E5849]">อัตรากำไร (%)</p>
                <p
                  className={`text-base font-bold font-mono-num ${
                    previewMargin >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                  }`}
                >
                  {formatNumber(previewMargin)}%
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {!editing && (
                <div>
                  <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                    สต็อกพร้อมขายเริ่มต้น
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  จุดแจ้งเตือนสต็อกต่ำ ({unit || 'ชิ้น'})
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={minStockQty}
                  onChange={(e) => setMinStockQty(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm font-mono-num"
                />
              </div>
              <div className={editing ? 'sm:col-span-2' : ''}>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  เชื่อมสูตรคำนวณต้นทุน
                </label>
                <select
                  value={recipeId}
                  onChange={(e) => setRecipeId(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                >
                  <option value="">-- ไม่เชื่อมสูตร (กรอกต้นทุนเอง) --</option>
                  {data.recipes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {editing && (
              <div>
                <label className="block text-xs font-medium text-[#2C1E16] mb-1">
                  หมายเหตุการปรับต้นทุน / ราคา (จะถูกบันทึกในประวัติต้นทุน)
                </label>
                <input
                  type="text"
                  value={costChangeReason}
                  onChange={(e) => setCostChangeReason(e.target.value)}
                  placeholder="เช่น ราคาวัตถุดิบไส้ช็อกโกแลตปรับขึ้น"
                  className="w-full px-3 py-2 bg-[#FAF7F2] border border-[#E0D5C5] rounded-lg text-sm"
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-sm text-[#2C1E16] cursor-pointer">
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
                className="rounded border-[#E0D5C5] text-[#EA580C]"
              />
              <span>เปิดขายสินค้านี้ในหน้า POS</span>
            </label>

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
                data-tour="btn-save-product"
                disabled={saving}
                className="px-5 py-2 text-sm bg-[#EA580C] hover:bg-[#C2410C] text-white font-medium rounded-lg cursor-pointer"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึกสินค้า'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cost History Modal */}
      {historyFilterProduct && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-[#E7DFD3] rounded-2xl max-w-3xl w-full p-6 space-y-4 my-8">
            <div className="flex items-center justify-between pb-3 border-b border-[#EFE8DC]">
              <div>
                <h3 className="text-lg font-bold text-[#2C1E16]">
                  {historyFilterProduct === 'all'
                    ? 'ประวัติการเปลี่ยนแปลงต้นทุนสินค้าทั้งหมด'
                    : `ประวัติต้นทุน: ${historyFilterProduct.name}`}
                </h3>
                <p className="text-xs text-[#6E5849]">
                  การเปลี่ยนต้นทุนจะมีผลเฉพาะรายการขายใหม่ — รายการขายในอดีตคงราคาขายและต้นทุน ณ เวลาที่ขายไว้เสมอ
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryFilterProduct(null)}
                className="p-1 text-[#6E5849] hover:text-[#2C1E16] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {historyRows.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#6E5849] bg-[#FAF7F2] rounded-xl border border-dashed border-[#E0D5C5]">
                ยังไม่มีประวัติการเปลี่ยนแปลงต้นทุนสำหรับรายการนี้
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[60vh]">
                <table className="w-full text-xs sm:text-sm">
                  <thead className="bg-[#FAF7F2] border-b border-[#EFE8DC] text-xs text-[#6E5849] sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3 text-left font-semibold">วันเวลา</th>
                      <th className="py-2.5 px-3 text-left font-semibold">สินค้า</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ต้นทุนเดิม</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ต้นทุนใหม่</th>
                      <th className="py-2.5 px-3 text-right font-semibold">ราคาขาย</th>
                      <th className="py-2.5 px-3 text-left font-semibold">สาเหตุ / ผู้บันทึก</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFE8DC]">
                    {historyRows.map((h) => {
                      const diff = round2(h.newCost - h.previousCost);
                      return (
                        <tr key={h.id} className="hover:bg-[#FAF7F2]/60">
                          <td className="py-2.5 px-3 whitespace-nowrap text-xs text-[#6E5849] tabular-nums">
                            {formatThaiDateTime(h.changedAt)}
                          </td>
                          <td className="py-2.5 px-3 font-medium text-[#2C1E16]">
                            {h.productName}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[#6E5849]">
                            {formatExactTHB(h.previousCost)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num font-semibold text-[#2C1E16] whitespace-nowrap">
                            {formatExactTHB(h.newCost)}{' '}
                            <span
                              className={`text-[11px] ${
                                diff > 0
                                  ? 'text-[#B91C1C]'
                                  : diff < 0
                                    ? 'text-[#15803D]'
                                    : 'text-[#6E5849]'
                              }`}
                            >
                              ({diff > 0 ? `+${formatExactTHB(diff)}` : formatExactTHB(diff)})
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-num text-[#2C1E16]">
                            {formatExactTHB(h.sellingPrice)}
                          </td>
                          <td className="py-2.5 px-3 text-xs text-[#6E5849]">
                            {h.reason} · โดย {h.changedBy}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-[#EFE8DC]">
              <button
                type="button"
                onClick={() => setHistoryFilterProduct(null)}
                className="px-4 py-2 text-sm border border-[#E0D5C5] rounded-lg text-[#2C1E16] cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
