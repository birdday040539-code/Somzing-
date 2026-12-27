import type {
  AccountingSummary,
  BakeryData,
  ExpenseCategory,
  Ingredient,
  Product,
  Recipe,
} from '../types/bakery.ts';
import {INVENTORY_PURCHASE_CATEGORIES} from '../types/bakery.ts';

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function isInventoryPurchaseCategory(category: string): boolean {
  return INVENTORY_PURCHASE_CATEGORIES.includes(category as ExpenseCategory);
}

export function calculateRecipeCost(
  recipe: Pick<Recipe, 'items' | 'yieldQty' | 'laborCost' | 'overheadCost' | 'packagingCostPerUnit'>,
  ingredients: Ingredient[]
): {
  materialBatchCost: number;
  materialPerUnit: number;
  overheadPerUnit: number;
  packagingPerUnit: number;
  totalBatchCost: number;
  totalCostPerUnit: number;
} {
  const ingMap = new Map(ingredients.map((ing) => [ing.id, ing]));
  const materialBatchCost = round2(
    recipe.items.reduce((sum, item) => {
      const ing = ingMap.get(item.ingredientId);
      if (!ing) return sum;
      return sum + Number(item.quantity) * Number(ing.unitCost);
    }, 0)
  );

  const yieldQty = Math.max(1, Number(recipe.yieldQty) || 1);
  const laborAndOverhead = round2((Number(recipe.laborCost) || 0) + (Number(recipe.overheadCost) || 0));
  const packagingPerUnit = round2(Number(recipe.packagingCostPerUnit) || 0);
  const totalPackagingBatch = round2(packagingPerUnit * yieldQty);
  const totalBatchCost = round2(materialBatchCost + laborAndOverhead + totalPackagingBatch);

  const materialPerUnit = round2(materialBatchCost / yieldQty);
  const overheadPerUnit = round2(laborAndOverhead / yieldQty);
  const totalCostPerUnit = round2(materialPerUnit + overheadPerUnit + packagingPerUnit);

  return {
    materialBatchCost,
    materialPerUnit,
    overheadPerUnit,
    packagingPerUnit,
    totalBatchCost,
    totalCostPerUnit,
  };
}

export function calculateProductProfit(product: Pick<Product, 'sellingPrice' | 'totalCostPerUnit'>): {
  profitPerUnit: number;
  profitMarginPct: number;
} {
  const price = Number(product.sellingPrice) || 0;
  const cost = Number(product.totalCostPerUnit) || 0;
  const profitPerUnit = round2(price - cost);
  const profitMarginPct = price > 0 ? round2((profitPerUnit / price) * 100) : 0;
  return {profitPerUnit, profitMarginPct};
}

export function computeAccountingSummary(
  data: BakeryData,
  startDate?: string,
  endDate?: string
): AccountingSummary {
  const inRange = (dateStr: string) => {
    if (startDate && dateStr < startDate) return false;
    if (endDate && dateStr > endDate) return false;
    return true;
  };

  const activeSales = data.sales.filter((s) => s.status === 'completed' && inRange(s.date));
  const grossSales = round2(activeSales.reduce((sum, s) => sum + Number(s.grossTotal), 0));
  const discounts = round2(activeSales.reduce((sum, s) => sum + Number(s.discount), 0));
  // Requirement 11: ยอดขายสุทธิ = ยอดขายรวม - ส่วนลด
  const netSales = round2(grossSales - discounts);
  // Requirement 11: ต้นทุนสินค้าที่ขาย = จำนวนสินค้าที่ขาย × ต้นทุนต่อชิ้น
  const cogs = round2(activeSales.reduce((sum, s) => sum + Number(s.totalCost), 0));
  // Requirement 11: กำไรขั้นต้น = ยอดขายสุทธิ - ต้นทุนสินค้าที่ขาย
  const grossProfit = round2(netSales - cogs);
  const grossMarginPct = netSales > 0 ? round2((grossProfit / netSales) * 100) : 0;

  const unitsSold = activeSales.reduce(
    (sum, s) => sum + s.items.reduce((itemSum, item) => itemSum + Number(item.quantity), 0),
    0
  );

  // Active ledger transactions in range (excluding voided)
  const rangeTx = data.transactions.filter((tx) => !tx.voided && inRange(tx.date));

  // Other income (special orders & other income — NOT duplicating POS sales which have linkedSaleId)
  const otherIncome = round2(
    rangeTx
      .filter((tx) => tx.type === 'income' && !tx.linkedSaleId)
      .reduce((sum, tx) => sum + Number(tx.amount), 0)
  );

  // Requirement 11: ห้ามนำต้นทุนวัตถุดิบที่ถูกบันทึกเป็นต้นทุนการผลิตไปหักซ้ำเป็นค่าใช้จ่ายอีกครั้ง
  // Inventory/raw material & packaging purchases are capitalized into stock and reflected in COGS when sold.
  const expenseTx = rangeTx.filter((tx) => tx.type === 'expense');
  const inventoryPurchases = round2(
    expenseTx
      .filter((tx) => tx.isInventoryPurchase || isInventoryPurchaseCategory(tx.category))
      .reduce((sum, tx) => sum + Number(tx.amount), 0)
  );
  const operatingExpenses = round2(
    expenseTx
      .filter((tx) => !tx.isInventoryPurchase && !isInventoryPurchaseCategory(tx.category))
      .reduce((sum, tx) => sum + Number(tx.amount), 0)
  );
  const totalCashOutflowExpenses = round2(inventoryPurchases + operatingExpenses);

  // Requirement 11: กำไรสุทธิ = กำไรขั้นต้น (+ รายได้อื่น/ออเดอร์พิเศษ) - ค่าใช้จ่ายดำเนินงาน
  const netProfit = round2(grossProfit + otherIncome - operatingExpenses);

  // Cash Balance across all time up to endDate (Requirement 11: เงินสดคงเหลือ = เงินสดต้นงวด + เงินสดรับ - เงินสดจ่าย)
  const upToEnd = (dateStr: string) => {
    if (endDate && dateStr > endDate) return false;
    return true;
  };
  const allCompletedCashSales = data.sales.filter(
    (s) => s.status === 'completed' && s.paymentChannel === 'เงินสด' && upToEnd(s.date)
  );
  const allCashManualIncome = data.transactions.filter(
    (tx) => !tx.voided && tx.type === 'income' && !tx.linkedSaleId && tx.paymentChannel === 'เงินสด' && upToEnd(tx.date)
  );
  const allCashExpenses = data.transactions.filter(
    (tx) => !tx.voided && tx.type === 'expense' && tx.paymentChannel === 'เงินสด' && upToEnd(tx.date)
  );

  // Period cash flow (for display) vs cumulative cash balance
  const cashInflowPeriod = round2(
    activeSales
      .filter((s) => s.paymentChannel === 'เงินสด')
      .reduce((sum, s) => sum + Number(s.netTotal), 0) +
      rangeTx
        .filter((tx) => tx.type === 'income' && !tx.linkedSaleId && tx.paymentChannel === 'เงินสด')
        .reduce((sum, tx) => sum + Number(tx.amount), 0)
  );
  const cashOutflowPeriod = round2(
    expenseTx
      .filter((tx) => tx.paymentChannel === 'เงินสด')
      .reduce((sum, tx) => sum + Number(tx.amount), 0)
  );

  const cumulativeCashIn = round2(
    allCompletedCashSales.reduce((sum, s) => sum + Number(s.netTotal), 0) +
      allCashManualIncome.reduce((sum, tx) => sum + Number(tx.amount), 0)
  );
  const cumulativeCashOut = round2(
    allCashExpenses.reduce((sum, tx) => sum + Number(tx.amount), 0)
  );
  const cashBalance = round2(
    (Number(data.settings.openingCashBalance) || 0) + cumulativeCashIn - cumulativeCashOut
  );

  return {
    grossSales,
    discounts,
    netSales,
    cogs,
    grossProfit,
    grossMarginPct,
    otherIncome,
    operatingExpenses,
    inventoryPurchases,
    totalCashOutflowExpenses,
    netProfit,
    unitsSold,
    salesCount: activeSales.length,
    cashInflow: cashInflowPeriod,
    cashOutflow: cashOutflowPeriod,
    cashBalance,
  };
}
