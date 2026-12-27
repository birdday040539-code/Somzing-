export type PaymentChannel = 'เงินสด' | 'โอน' | 'อื่น ๆ';

export type ProductCategory = 'วาฟเฟิล' | 'เค้ก' | 'บราวนี่';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'วาฟเฟิล',
  'เค้ก',
  'บราวนี่',
];

export type IncomeCategory =
  | 'รายได้จากการขายขนม'
  | 'รายได้จากออเดอร์พิเศษ'
  | 'รายได้อื่น ๆ';

export type ExpenseCategory =
  | 'ซื้อวัตถุดิบ'
  | 'ค่าบรรจุภัณฑ์'
  | 'ค่าแก๊ส'
  | 'ค่าน้ำและค่าไฟ'
  | 'ค่าเดินทาง'
  | 'ค่าแรง'
  | 'ค่าเช่า'
  | 'ค่าอุปกรณ์'
  | 'ค่าใช้จ่ายอื่น ๆ';

export const INCOME_CATEGORIES: IncomeCategory[] = [
  'รายได้จากการขายขนม',
  'รายได้จากออเดอร์พิเศษ',
  'รายได้อื่น ๆ',
];

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'ซื้อวัตถุดิบ',
  'ค่าบรรจุภัณฑ์',
  'ค่าแก๊ส',
  'ค่าน้ำและค่าไฟ',
  'ค่าเดินทาง',
  'ค่าแรง',
  'ค่าเช่า',
  'ค่าอุปกรณ์',
  'ค่าใช้จ่ายอื่น ๆ',
];

export const INVENTORY_PURCHASE_CATEGORIES: ExpenseCategory[] = [
  'ซื้อวัตถุดิบ',
  'ค่าบรรจุภัณฑ์',
];

export const PAYMENT_CHANNELS: PaymentChannel[] = ['เงินสด', 'โอน', 'อื่น ๆ'];

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: 'owner' | 'staff';
  createdAt: string;
}

export const DEFAULT_STORE_LOGO = `${import.meta.env.BASE_URL}assets/aistudio/1798371824623_ff0fb2c4.jpg`;

export interface StoreSettings {
  storeName: string;
  logoUrl?: string;
  phone: string;
  address: string;
  openingCashBalance: number;
  taxId?: string;
  promptPayId?: string;
  promptPayName?: string;
  waffleSharedPrice?: number;
}

export interface Ingredient {
  id: string;
  code: string;
  name: string;
  unit: string;
  stockQty: number;
  minStockQty: number;
  unitCost: number;
  category: 'วัตถุดิบ' | 'บรรจุภัณฑ์';
  updatedAt: string;
}

export interface RecipeItem {
  ingredientId: string;
  quantity: number;
}

export interface Recipe {
  id: string;
  productId?: string;
  name: string;
  yieldQty: number;
  laborCost: number;
  overheadCost: number;
  packagingCostPerUnit: number;
  items: RecipeItem[];
  notes?: string;
  updatedAt: string;
}

export interface Product {
  id: string;
  sku: string;
  name: string;
  category?: ProductCategory;
  flavorOrVariant?: string;
  unit?: string;
  useSharedCategoryPrice?: boolean;
  imageUrl: string;
  sellingPrice: number;
  materialCostPerUnit: number;
  packagingCostPerUnit: number;
  overheadCostPerUnit: number;
  totalCostPerUnit: number;
  stockQty: number;
  minStockQty: number;
  recipeId?: string;
  active: boolean;
  updatedAt: string;
}

export interface CostHistoryRecord {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  category: ProductCategory;
  flavorOrVariant: string;
  previousCost: number;
  newCost: number;
  materialCostPerUnit: number;
  packagingCostPerUnit: number;
  overheadCostPerUnit: number;
  sellingPrice: number;
  reason: string;
  changedBy: string;
  changedAt: string;
}

export interface ProductionBatch {
  id: string;
  lotNumber: string;
  date: string;
  productId: string;
  productName: string;
  category?: ProductCategory;
  flavorOrVariant?: string;
  recipeId?: string;
  producedQty: number;
  damagedQty: number;
  goodQty: number;
  remainingQty?: number;
  batchCost: number;
  unitCost: number;
  note?: string;
  createdBy: string;
  createdAt: string;
}

export interface SaleItem {
  productId: string;
  sku: string;
  name: string;
  category?: ProductCategory;
  flavorOrVariant?: string;
  unit?: string;
  quantity: number;
  unitPrice: number;
  originalUnitPrice?: number;
  itemDiscount?: number;
  isClearance?: boolean;
  unitCost: number;
  lineTotal: number;
  lineCost: number;
}

export interface SaleAuditLog {
  action: string;
  by: string;
  at: string;
  note?: string;
}

export interface SaleRecord {
  id: string;
  receiptNo: string;
  date: string;
  createdAt: string;
  items: SaleItem[];
  grossTotal: number;
  billDiscount?: number;
  discount: number;
  netTotal: number;
  totalCost: number;
  paymentChannel: PaymentChannel;
  cashReceived: number;
  changeAmount: number;
  note?: string;
  cashierName: string;
  status: 'completed' | 'voided';
  voidedAt?: string;
  voidedBy?: string;
  voidReason?: string;
  auditLogs: SaleAuditLog[];
}

export interface LedgerTransaction {
  id: string;
  type: 'income' | 'expense';
  date: string;
  category: IncomeCategory | ExpenseCategory;
  description: string;
  amount: number;
  paymentChannel: PaymentChannel;
  linkedSaleId?: string;
  linkedIngredientId?: string;
  isInventoryPurchase?: boolean;
  voided?: boolean;
  createdBy: string;
  createdAt: string;
}

export interface StockMovement {
  id: string;
  targetType: 'ingredient' | 'product';
  targetId: string;
  targetName: string;
  unit: string;
  movementType:
    | 'รับเข้า'
    | 'เบิกผลิต'
    | 'ขาย'
    | 'หมดอายุ/เสีย'
    | 'คืนสต็อกจากการยกเลิกขาย'
    | 'ปรับปรุงยอด';
  quantityDelta: number;
  balanceAfter: number;
  unitCost?: number;
  lotNumber?: string;
  referenceId?: string;
  note: string;
  date: string;
  createdBy: string;
  createdAt: string;
}

export interface DailyClosingRecord {
  id: string;
  date: string;
  producedUnits: number;
  soldUnits: number;
  normalPriceUnits: number;
  discountedUnits: number;
  endingStockUnits: number;
  spoiledUnits: number;
  expectedCashSales: number;
  expectedTransferSales: number;
  expectedOtherSales: number;
  grossSales: number;
  discounts: number;
  netSales: number;
  cogs: number;
  operatingExpenses: number;
  grossProfit: number;
  netProfit: number;
  countedCashAmount: number;
  countedTransferAmount: number;
  cashVariance: number;
  transferVariance: number;
  note: string;
  closedBy: string;
  closedAt: string;
}

export interface BakeryData {
  settings: StoreSettings;
  ingredients: Ingredient[];
  recipes: Recipe[];
  products: Product[];
  productions: ProductionBatch[];
  sales: SaleRecord[];
  transactions: LedgerTransaction[];
  stockMovements: StockMovement[];
  costHistory: CostHistoryRecord[];
  dailyClosings: DailyClosingRecord[];
}

export interface AccountingSummary {
  grossSales: number;
  discounts: number;
  netSales: number;
  cogs: number;
  grossProfit: number;
  grossMarginPct: number;
  otherIncome: number;
  operatingExpenses: number;
  inventoryPurchases: number;
  totalCashOutflowExpenses: number;
  netProfit: number;
  unitsSold: number;
  salesCount: number;
  cashInflow: number;
  cashOutflow: number;
  cashBalance: number;
}

export interface QuizScoreRecord {
  score: number;
  total: number;
  passed: boolean;
}

export interface PracticeMissionsState {
  addedProduct: boolean;
  recordedSale: boolean;
  recordedExpense: boolean;
}

export interface LearningProgress {
  completedManualIds: string[];
  completedLessonIds: string[];
  completedTourIds: string[];
  quizScores: Record<string, QuizScoreRecord>;
  practiceMissions: PracticeMissionsState;
  lastSection: 'manual' | 'tutorials' | 'accounting' | 'practice';
  lastManualId: string;
  lastLessonId: string;
  updatedAt: string;
}

export interface IntegrityReport {
  valid: boolean;
  checkedAt: string;
  errors: string[];
  warnings: string[];
  stats: {
    ingredients: number;
    recipes: number;
    products: number;
    productions: number;
    sales: number;
    transactions: number;
    stockMovements: number;
    costHistory?: number;
    dailyClosings?: number;
  };
}

export interface BackupPayloadV2 {
  app: 'SOM_XING_BAKERY_LOCAL_DB';
  schemaVersion: 2 | 3;
  exportedAt: string;
  timezone: 'Asia/Bangkok';
  checksum: string;
  data: BakeryData;
  learningProgressByUser?: Record<string, LearningProgress>;
}

export interface StorageBackupStatus {
  usageBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
  lastBackupAt: string | null;
  lastRestoreAt: string | null;
  lastModifiedAt: string | null;
  dirtySinceBackup: boolean;
  lastIntegrityReport: IntegrityReport | null;
  counts: {
    ingredients: number;
    recipes: number;
    products: number;
    productions: number;
    sales: number;
    transactions: number;
    stockMovements: number;
  };
}

