import type {
  AuthUser,
  BackupPayloadV2,
  BakeryData,
  CostHistoryRecord,
  DailyClosingRecord,
  ExpenseCategory,
  IncomeCategory,
  Ingredient,
  IntegrityReport,
  LearningProgress,
  LedgerTransaction,
  PaymentChannel,
  Product,
  ProductCategory,
  ProductionBatch,
  Recipe,
  SaleItem,
  SaleRecord,
  StockMovement,
  StorageBackupStatus,
  StoreSettings,
} from '../types/bakery.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_CHANNELS,
  PRODUCT_CATEGORIES,
} from '../types/bakery.ts';
import {
  calculateRecipeCost,
  isInventoryPurchaseCategory,
  round2,
} from './accounting.ts';
import {getTodayISO} from './format.ts';

const DB_NAME = 'SOMXING_BAKERY_LOCAL_DB';
const DB_VERSION = 2;

const STORE_NAMES = [
  'settings',
  'ingredients',
  'recipes',
  'products',
  'productions',
  'sales',
  'transactions',
  'stockMovements',
  'costHistory',
  'dailyClosings',
  'users',
  'sessions',
  'processedRequestIds',
  'learningProgress',
  'meta',
] as const;

const BAKERY_RW_STORES = [
  'users',
  'sessions',
  'meta',
  'settings',
  'ingredients',
  'recipes',
  'products',
  'productions',
  'sales',
  'transactions',
  'stockMovements',
  'costHistory',
  'dailyClosings',
  'processedRequestIds',
] as const;

export function inferProductCategory(name: string, rawCategory?: unknown): ProductCategory {
  if (
    typeof rawCategory === 'string' &&
    PRODUCT_CATEGORIES.includes(rawCategory as ProductCategory)
  ) {
    return rawCategory as ProductCategory;
  }
  const n = (name || '').toLowerCase();
  if (n.includes('วาฟเฟิล') || n.includes('waffle')) return 'วาฟเฟิล';
  if (n.includes('บราวนี่') || n.includes('brownie')) return 'บราวนี่';
  return 'เค้ก';
}

interface StoredUser extends AuthUser {
  passwordHash: string;
  passwordSalt: string;
}

interface SessionRecord {
  token: string;
  userId: string;
  createdAt: string;
  expiresAt: number;
}

interface BackupMetaRecord {
  key: 'backup_status';
  lastBackupAt: string | null;
  lastRestoreAt: string | null;
  lastModifiedAt: string | null;
  dirtySinceBackup: boolean;
  lastIntegrityReport: IntegrityReport | null;
}

interface ActiveSessionMetaRecord {
  key: 'active_session';
  token: string | null;
}

function getDefaultSettings(): StoreSettings {
  return {
    storeName: 'ส้มซิ่ง เบเกอรี่ (SOM XING BAKERY)',
    logoUrl: '',
    phone: '',
    address: '',
    openingCashBalance: 0,
    taxId: '',
    promptPayId: '',
    promptPayName: '',
    waffleSharedPrice: 0,
  };
}

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 12)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

// Deterministic hash fallback that works identically on http:// LAN, https:// PWA, and Node tests
function hashStringDeterministic(input: string): string {
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p2}${p1}`;
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const payload = `${salt}::somxing::${password}`;
  if (
    typeof crypto !== 'undefined' &&
    crypto.subtle &&
    typeof TextEncoder !== 'undefined'
  ) {
    try {
      const encoded = new TextEncoder().encode(payload);
      const buf = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback for non-secure context if needed
    }
  }
  return `fb_${hashStringDeterministic(payload)}_${hashStringDeterministic(payload + salt)}`;
}

export function computeDataChecksumV2(data: BakeryData): string {
  const canonical = JSON.stringify({
    settings: data.settings,
    ingredients: data.ingredients,
    recipes: data.recipes,
    products: data.products,
    productions: data.productions,
    sales: data.sales,
    transactions: data.transactions,
    stockMovements: data.stockMovements,
  });
  return `v2_${canonical.length}_${hashStringDeterministic(canonical)}`;
}

export function computeDataChecksum(data: BakeryData): string {
  const canonical = JSON.stringify({
    settings: data.settings,
    ingredients: data.ingredients,
    recipes: data.recipes,
    products: data.products,
    productions: data.productions,
    sales: data.sales,
    transactions: data.transactions,
    stockMovements: data.stockMovements,
    costHistory: data.costHistory,
    dailyClosings: data.dailyClosings,
  });
  return `v3_${canonical.length}_${hashStringDeterministic(canonical)}`;
}

function getIDBFactory(): IDBFactory {
  const idb = globalThis.indexedDB;
  if (!idb) {
    throw new Error('เบราว์เซอร์นี้ไม่รองรับ IndexedDB');
  }
  return idb;
}

let dbPromise: Promise<IDBDatabase> | null = null;

export function resetDbConnectionCache(): void {
  if (dbPromise) {
    dbPromise.then((db) => db.close()).catch(() => {});
  }
  dbPromise = null;
}

export async function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = getIDBFactory().open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      for (const storeName of STORE_NAMES) {
        if (!db.objectStoreNames.contains(storeName)) {
          if (storeName === 'sessions') {
            db.createObjectStore(storeName, {keyPath: 'token'});
          } else if (storeName === 'learningProgress') {
            db.createObjectStore(storeName, {keyPath: 'userId'});
          } else if (storeName === 'meta') {
            db.createObjectStore(storeName, {keyPath: 'key'});
          } else {
            db.createObjectStore(storeName, {keyPath: 'id'});
          }
        }
      }
    };

    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };

    req.onerror = () => {
      dbPromise = null;
      reject(req.error || new Error('ไม่สามารถเปิดฐานข้อมูล IndexedDB ได้'));
    };
  });

  return dbPromise;
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('เกิดข้อผิดพลาดในการเข้าถึง IndexedDB'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error || new Error('ธุรกรรมฐานข้อมูลถูกยกเลิก'));
    tx.onerror = () => reject(tx.error || new Error('เกิดข้อผิดพลาดในธุรกรรมฐานข้อมูล'));
  });
}

async function runTx<T>(
  storeNames: readonly string[],
  mode: IDBTransactionMode,
  fn: (tx: IDBTransaction) => Promise<T>
): Promise<T> {
  const db = await openDatabase();
  const tx = db.transaction([...storeNames], mode);
  const donePromise = txDone(tx);
  try {
    const result = await fn(tx);
    await donePromise;
    return result;
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // ignore if already finished
    }
    await donePromise.catch(() => {});
    throw err;
  }
}

async function readBakeryDataInTx(tx: IDBTransaction): Promise<BakeryData> {
  const [
    settingsRow,
    ingredients,
    recipes,
    rawProducts,
    rawProductions,
    sales,
    transactions,
    stockMovements,
    costHistory,
    dailyClosings,
  ] = await Promise.all([
    reqPromise(tx.objectStore('settings').get('store_settings')) as Promise<
      (StoreSettings & {id: string}) | undefined
    >,
    reqPromise(tx.objectStore('ingredients').getAll()) as Promise<Ingredient[]>,
    reqPromise(tx.objectStore('recipes').getAll()) as Promise<Recipe[]>,
    reqPromise(tx.objectStore('products').getAll()) as Promise<Product[]>,
    reqPromise(tx.objectStore('productions').getAll()) as Promise<ProductionBatch[]>,
    reqPromise(tx.objectStore('sales').getAll()) as Promise<SaleRecord[]>,
    reqPromise(tx.objectStore('transactions').getAll()) as Promise<LedgerTransaction[]>,
    reqPromise(tx.objectStore('stockMovements').getAll()) as Promise<StockMovement[]>,
    tx.objectStoreNames.contains('costHistory')
      ? (reqPromise(tx.objectStore('costHistory').getAll()) as Promise<CostHistoryRecord[]>)
      : Promise.resolve([] as CostHistoryRecord[]),
    tx.objectStoreNames.contains('dailyClosings')
      ? (reqPromise(tx.objectStore('dailyClosings').getAll()) as Promise<DailyClosingRecord[]>)
      : Promise.resolve([] as DailyClosingRecord[]),
  ]);

  const def = getDefaultSettings();
  const settings: StoreSettings = settingsRow
    ? {
        storeName: settingsRow.storeName ?? def.storeName,
        logoUrl: settingsRow.logoUrl ?? '',
        phone: settingsRow.phone ?? '',
        address: settingsRow.address ?? '',
        openingCashBalance: Number(settingsRow.openingCashBalance) || 0,
        taxId: settingsRow.taxId ?? '',
        promptPayId: settingsRow.promptPayId ?? '',
        promptPayName: settingsRow.promptPayName ?? '',
        waffleSharedPrice: Number(settingsRow.waffleSharedPrice) || 0,
      }
    : def;

  const products: Product[] = rawProducts.map((p) => {
    const cat = inferProductCategory(p.name, p.category);
    return {
      ...p,
      category: cat,
      flavorOrVariant: p.flavorOrVariant ?? '',
      unit: p.unit || 'ชิ้น',
      useSharedCategoryPrice:
        p.useSharedCategoryPrice !== undefined
          ? p.useSharedCategoryPrice
          : cat === 'วาฟเฟิล',
    };
  });

  const prodMap = new Map(products.map((p) => [p.id, p]));
  const productions: ProductionBatch[] = rawProductions
    .map((b) => {
      const p = prodMap.get(b.productId);
      return {
        ...b,
        category: b.category ?? p?.category ?? inferProductCategory(b.productName),
        flavorOrVariant: b.flavorOrVariant ?? p?.flavorOrVariant ?? '',
        remainingQty:
          b.remainingQty !== undefined ? Number(b.remainingQty) : Number(b.goodQty),
      };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    settings,
    ingredients,
    recipes,
    products,
    productions,
    sales: sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    transactions: transactions.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    stockMovements: stockMovements.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    costHistory: costHistory.sort((a, b) => b.changedAt.localeCompare(a.changedAt)),
    dailyClosings: dailyClosings.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

async function markDirtyInTx(tx: IDBTransaction): Promise<void> {
  const metaStore = tx.objectStore('meta');
  const existing = (await reqPromise(metaStore.get('backup_status'))) as
    | BackupMetaRecord
    | undefined;
  const next: BackupMetaRecord = {
    key: 'backup_status',
    lastBackupAt: existing?.lastBackupAt ?? null,
    lastRestoreAt: existing?.lastRestoreAt ?? null,
    lastModifiedAt: new Date().toISOString(),
    dirtySinceBackup: true,
    lastIntegrityReport: existing?.lastIntegrityReport ?? null,
  };
  await reqPromise(metaStore.put(next));
}

async function requireActiveUserInTx(tx: IDBTransaction): Promise<AuthUser> {
  const metaRow = (await reqPromise(tx.objectStore('meta').get('active_session'))) as
    | ActiveSessionMetaRecord
    | undefined;
  if (!metaRow?.token) {
    throw new Error('กรุณาเข้าสู่ระบบก่อนใช้งาน');
  }
  const session = (await reqPromise(tx.objectStore('sessions').get(metaRow.token))) as
    | SessionRecord
    | undefined;
  if (!session || session.expiresAt < Date.now()) {
    throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
  }
  const user = (await reqPromise(tx.objectStore('users').get(session.userId))) as
    | StoredUser
    | undefined;
  if (!user) {
    throw new Error('ไม่พบบัญชีผู้ใช้งาน');
  }
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt,
  };
}

async function checkAndConsumeIdempotencyInTx(
  tx: IDBTransaction,
  clientRequestId: unknown
): Promise<void> {
  if (typeof clientRequestId !== 'string' || !clientRequestId.trim()) return;
  const key = clientRequestId.trim();
  const store = tx.objectStore('processedRequestIds');
  const found = await reqPromise(store.get(key));
  if (found) {
    throw new Error('คำขอนี้ถูกบันทึกไปแล้ว (ป้องกันการบันทึกและตัดสต็อกซ้ำ)');
  }
  await reqPromise(store.put({id: key, at: new Date().toISOString()}));
}

async function recordCostHistoryInTx(
  tx: IDBTransaction,
  params: {
    product: Product;
    previousCost: number;
    reason: string;
    changedBy: string;
    now?: string;
  }
): Promise<void> {
  if (!tx.objectStoreNames.contains('costHistory')) return;
  const record: CostHistoryRecord = {
    id: newId('cost'),
    productId: params.product.id,
    productName: params.product.name,
    sku: params.product.sku,
    category: inferProductCategory(params.product.name, params.product.category),
    flavorOrVariant: params.product.flavorOrVariant || '',
    previousCost: round2(params.previousCost),
    newCost: round2(params.product.totalCostPerUnit),
    materialCostPerUnit: round2(params.product.materialCostPerUnit),
    packagingCostPerUnit: round2(params.product.packagingCostPerUnit),
    overheadCostPerUnit: round2(params.product.overheadCostPerUnit),
    sellingPrice: round2(params.product.sellingPrice),
    reason: params.reason,
    changedBy: params.changedBy,
    changedAt: params.now || new Date().toISOString(),
  };
  await reqPromise(tx.objectStore('costHistory').put(record));
}

async function consumeBatchesFifoInTx(
  tx: IDBTransaction,
  productId: string,
  qtyToConsume: number,
  preferredBatchId?: string
): Promise<void> {
  if (qtyToConsume <= 0) return;
  const prodStore = tx.objectStore('productions');
  const allBatches = (await reqPromise(prodStore.getAll())) as ProductionBatch[];
  const productBatches = allBatches
    .filter((b) => b.productId === productId)
    .sort((a, b) => {
      if (preferredBatchId) {
        if (a.id === preferredBatchId && b.id !== preferredBatchId) return -1;
        if (b.id === preferredBatchId && a.id !== preferredBatchId) return 1;
      }
      const cmp = a.date.localeCompare(b.date);
      return cmp !== 0 ? cmp : a.createdAt.localeCompare(b.createdAt);
    });

  let remaining = qtyToConsume;
  for (const batch of productBatches) {
    if (remaining <= 0) break;
    const curAvail =
      batch.remainingQty !== undefined ? Math.max(0, Number(batch.remainingQty)) : batch.goodQty;
    if (curAvail <= 0) continue;
    const take = Math.min(curAvail, remaining);
    await reqPromise(
      prodStore.put({
        ...batch,
        remainingQty: curAvail - take,
      })
    );
    remaining -= take;
  }
}

async function restoreBatchesInTx(
  tx: IDBTransaction,
  productId: string,
  qtyToRestore: number
): Promise<void> {
  if (qtyToRestore <= 0) return;
  const prodStore = tx.objectStore('productions');
  const allBatches = (await reqPromise(prodStore.getAll())) as ProductionBatch[];
  const productBatches = allBatches
    .filter((b) => b.productId === productId)
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date);
      return cmp !== 0 ? cmp : b.createdAt.localeCompare(a.createdAt);
    });

  let remaining = qtyToRestore;
  for (const batch of productBatches) {
    if (remaining <= 0) break;
    const curAvail =
      batch.remainingQty !== undefined ? Math.max(0, Number(batch.remainingQty)) : batch.goodQty;
    const capacity = Math.max(0, batch.goodQty - curAvail);
    if (capacity <= 0) continue;
    const add = Math.min(capacity, remaining);
    await reqPromise(
      prodStore.put({
        ...batch,
        remainingQty: curAvail + add,
      })
    );
    remaining -= add;
  }
}

async function syncProductsFromRecipesInTx(
  tx: IDBTransaction,
  targetRecipeIds?: Set<string>,
  changedBy = 'ระบบสูตรอัตโนมัติ',
  reason = 'อัปเดตต้นทุนตามสูตร/วัตถุดิบ'
): Promise<void> {
  const ingredients = (await reqPromise(
    tx.objectStore('ingredients').getAll()
  )) as Ingredient[];
  const recipes = (await reqPromise(tx.objectStore('recipes').getAll())) as Recipe[];
  const products = (await reqPromise(tx.objectStore('products').getAll())) as Product[];
  const productStore = tx.objectStore('products');
  const now = new Date().toISOString();

  for (const product of products) {
    if (!product.recipeId) continue;
    if (targetRecipeIds && !targetRecipeIds.has(product.recipeId)) continue;
    const recipe = recipes.find((r) => r.id === product.recipeId);
    if (!recipe) continue;
    const costs = calculateRecipeCost(recipe, ingredients);
    const updatedProduct: Product = {
      ...product,
      materialCostPerUnit: costs.materialPerUnit,
      packagingCostPerUnit: costs.packagingPerUnit,
      overheadCostPerUnit: costs.overheadPerUnit,
      totalCostPerUnit: costs.totalCostPerUnit,
      updatedAt: now,
    };
    await reqPromise(productStore.put(updatedProduct));
    if (Math.abs(round2(product.totalCostPerUnit) - round2(costs.totalCostPerUnit)) >= 0.005) {
      await recordCostHistoryInTx(tx, {
        product: updatedProduct,
        previousCost: product.totalCostPerUnit,
        reason,
        changedBy,
        now,
      });
    }
  }
}

export function verifyDataIntegrity(data: BakeryData): IntegrityReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const checkUniqueIds = (arr: Array<{id: string}>, label: string) => {
    const seen = new Set<string>();
    for (const item of arr) {
      if (!item || typeof item.id !== 'string' || !item.id.trim()) {
        errors.push(`พบข้อมูลใน ${label} ที่ไม่มีรหัสอ้างอิง (id)`);
        continue;
      }
      if (seen.has(item.id)) {
        errors.push(`พบรหัสซ้ำ (${item.id}) ใน ${label}`);
      }
      seen.add(item.id);
    }
  };

  checkUniqueIds(data.ingredients, 'วัตถุดิบ');
  checkUniqueIds(data.recipes, 'สูตรขนม');
  checkUniqueIds(data.products, 'สินค้า');
  checkUniqueIds(data.productions, 'รอบการผลิต');
  checkUniqueIds(data.sales, 'รายการขาย');
  checkUniqueIds(data.transactions, 'บัญชีรายรับ–รายจ่าย');
  checkUniqueIds(data.stockMovements, 'ประวัติสต็อก');

  const ingIds = new Set(data.ingredients.map((i) => i.id));
  const recIds = new Set(data.recipes.map((r) => r.id));

  for (const ing of data.ingredients) {
    if (!Number.isFinite(ing.unitCost) || ing.unitCost < 0) {
      errors.push(`วัตถุดิบ "${ing.name}" มีราคาต่อหน่วยไม่ถูกต้อง`);
    }
    if (!Number.isFinite(ing.stockQty)) {
      errors.push(`วัตถุดิบ "${ing.name}" มีจำนวนสต็อกไม่ถูกต้อง`);
    }
  }

  for (const rec of data.recipes) {
    if (!Number.isFinite(rec.yieldQty) || rec.yieldQty <= 0) {
      errors.push(`สูตร "${rec.name}" มีจำนวนผลผลิตต่อรอบ <= 0`);
    }
    for (const item of rec.items) {
      if (!ingIds.has(item.ingredientId)) {
        warnings.push(
          `สูตร "${rec.name}" อ้างอิงวัตถุดิบ (${item.ingredientId}) ที่ไม่พบในคลังปัจจุบัน`
        );
      }
    }
  }

  for (const prod of data.products) {
    if (!Number.isFinite(prod.sellingPrice) || prod.sellingPrice < 0) {
      errors.push(`สินค้า "${prod.name}" มีราคาขายไม่ถูกต้อง`);
    }
    if (!Number.isFinite(prod.totalCostPerUnit) || prod.totalCostPerUnit < 0) {
      errors.push(`สินค้า "${prod.name}" มีต้นทุนรวมต่อชิ้นติดลบหรือไม่ถูกต้อง`);
    }
    if (prod.recipeId && !recIds.has(prod.recipeId)) {
      warnings.push(`สินค้า "${prod.name}" เชื่อมสูตรที่ถูกลบไปแล้ว`);
    }
  }

  const txBySaleId = new Map<string, LedgerTransaction[]>();
  for (const tx of data.transactions) {
    if (tx.linkedSaleId && !tx.voided) {
      const list = txBySaleId.get(tx.linkedSaleId) ?? [];
      list.push(tx);
      txBySaleId.set(tx.linkedSaleId, list);
    }
  }

  for (const sale of data.sales) {
    if (!Number.isFinite(sale.netTotal) || sale.netTotal < 0) {
      errors.push(`บิล ${sale.receiptNo} มียอดสุทธิไม่ถูกต้อง`);
    }
    if (sale.status === 'completed' && sale.netTotal > 0) {
      const linked = txBySaleId.get(sale.id) ?? [];
      if (linked.length > 1) {
        errors.push(`บิล ${sale.receiptNo} มีรายรับเชื่อมโยงซ้ำ (${linked.length} รายการ)`);
      } else if (linked.length === 0) {
        warnings.push(`บิล ${sale.receiptNo} ยังไม่มีรายการรายรับที่เชื่อมโยง`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    checkedAt: new Date().toISOString(),
    errors,
    warnings,
    stats: {
      ingredients: data.ingredients.length,
      recipes: data.recipes.length,
      products: data.products.length,
      productions: data.productions.length,
      sales: data.sales.length,
      transactions: data.transactions.length,
      stockMovements: data.stockMovements.length,
      costHistory: data.costHistory.length,
      dailyClosings: data.dailyClosings.length,
    },
  };
}

export function validateBackupPayload(raw: unknown): {
  schemaVersion: number;
  data: BakeryData;
  learningProgressByUser?: Record<string, LearningProgress>;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('ไฟล์สำรองข้อมูลไม่ถูกต้อง (ไม่ใช่โครงสร้าง JSON Object)');
  }
  const obj = raw as Record<string, unknown>;

  if (obj.app !== undefined && typeof obj.app === 'string') {
    if (
      obj.app !== 'SOM_XING_BAKERY_LOCAL_DB' &&
      obj.app !== 'SOM_XING_BAKERY'
    ) {
      throw new Error('ไฟล์สำรองนี้ไม่ใช่ไฟล์ของระบบ ส้มซิ่ง เบเกอรี่');
    }
  }

  const version = Number(obj.schemaVersion ?? obj.version ?? 1);
  if (!Number.isInteger(version) || version < 1 || version > 3) {
    throw new Error(`ไม่รองรับเวอร์ชันไฟล์สำรองข้อมูลนี้ (v${String(obj.schemaVersion)})`);
  }

  const dataRaw = (obj.data ?? null) as Record<string, unknown> | null;
  if (!dataRaw || typeof dataRaw !== 'object') {
    throw new Error('ไม่พบหมวดข้อมูลหลัก (data) ในไฟล์สำรอง');
  }

  const requiredArrays = [
    'ingredients',
    'recipes',
    'products',
    'productions',
    'sales',
    'transactions',
    'stockMovements',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(dataRaw[key])) {
      throw new Error(`โครงสร้างไฟล์สำรองไม่สมบูรณ์: ขาดรายการ ${key}`);
    }
  }

  const defSettings = getDefaultSettings();
  const settingsRaw = (dataRaw.settings ?? {}) as Partial<StoreSettings>;
  const data: BakeryData = {
    settings: {
      storeName:
        typeof settingsRaw.storeName === 'string' && settingsRaw.storeName.trim()
          ? settingsRaw.storeName.trim()
          : defSettings.storeName,
      logoUrl: typeof settingsRaw.logoUrl === 'string' ? settingsRaw.logoUrl : '',
      phone: typeof settingsRaw.phone === 'string' ? settingsRaw.phone : '',
      address: typeof settingsRaw.address === 'string' ? settingsRaw.address : '',
      openingCashBalance: Number(settingsRaw.openingCashBalance) || 0,
      taxId: typeof settingsRaw.taxId === 'string' ? settingsRaw.taxId : '',
      promptPayId: typeof settingsRaw.promptPayId === 'string' ? settingsRaw.promptPayId : '',
      promptPayName:
        typeof settingsRaw.promptPayName === 'string' ? settingsRaw.promptPayName : '',
      waffleSharedPrice: Number(settingsRaw.waffleSharedPrice) || 0,
    },
    ingredients: dataRaw.ingredients as Ingredient[],
    recipes: dataRaw.recipes as Recipe[],
    products: (dataRaw.products as Product[]).map((p) => {
      const cat = inferProductCategory(p.name, p.category);
      return {
        ...p,
        category: cat,
        flavorOrVariant: p.flavorOrVariant ?? '',
        unit: p.unit || 'ชิ้น',
        useSharedCategoryPrice:
          p.useSharedCategoryPrice !== undefined
            ? p.useSharedCategoryPrice
            : cat === 'วาฟเฟิล',
      };
    }),
    productions: dataRaw.productions as ProductionBatch[],
    sales: dataRaw.sales as SaleRecord[],
    transactions: dataRaw.transactions as LedgerTransaction[],
    stockMovements: dataRaw.stockMovements as StockMovement[],
    costHistory: Array.isArray(dataRaw.costHistory)
      ? (dataRaw.costHistory as CostHistoryRecord[])
      : [],
    dailyClosings: Array.isArray(dataRaw.dailyClosings)
      ? (dataRaw.dailyClosings as DailyClosingRecord[])
      : [],
  };

  if (version === 2) {
    if (typeof obj.checksum !== 'string' || !obj.checksum) {
      throw new Error('ไฟล์สำรองเวอร์ชัน 2 ไม่มีรหัสตรวจสอบความถูกต้อง (checksum)');
    }
    const expectedV2 = computeDataChecksumV2(data);
    if (obj.checksum !== expectedV2) {
      throw new Error(
        'ไฟล์สำรองข้อมูลเสียหายหรือถูกแก้ไขไม่ตรงกับ Checksum ต้นฉบับ ปฏิเสธการนำเข้าเพื่อความปลอดภัย'
      );
    }
  } else if (version === 3) {
    if (typeof obj.checksum !== 'string' || !obj.checksum) {
      throw new Error('ไฟล์สำรองเวอร์ชัน 3 ไม่มีรหัสตรวจสอบความถูกต้อง (checksum)');
    }
    const expectedV3 = computeDataChecksum(data);
    if (obj.checksum !== expectedV3) {
      throw new Error(
        'ไฟล์สำรองข้อมูลเสียหายหรือถูกแก้ไขไม่ตรงกับ Checksum ต้นฉบับ ปฏิเสธการนำเข้าเพื่อความปลอดภัย'
      );
    }
  }

  const integrityPrecheck = verifyDataIntegrity(data);
  if (!integrityPrecheck.valid) {
    throw new Error(`ข้อมูลในไฟล์สำรองไม่สมบูรณ์: ${integrityPrecheck.errors[0]}`);
  }

  return {
    schemaVersion: version,
    data,
    learningProgressByUser:
      obj.learningProgressByUser && typeof obj.learningProgressByUser === 'object'
        ? (obj.learningProgressByUser as Record<string, LearningProgress>)
        : undefined,
  };
}

export const localDb = {
  async getMe(): Promise<{
    user: AuthUser | null;
    hasUsers: boolean;
    brandPreview?: {storeName: string; logoUrl?: string};
  }> {
    return runTx(['users', 'sessions', 'meta', 'settings'], 'readonly', async (tx) => {
      const users = (await reqPromise(tx.objectStore('users').getAll())) as StoredUser[];
      const hasUsers = users.length > 0;
      const settingsRow = (await reqPromise(
        tx.objectStore('settings').get('store_settings')
      )) as (StoreSettings & {id: string}) | undefined;
      const brandPreview = {
        storeName: settingsRow?.storeName?.trim() || getDefaultSettings().storeName,
        logoUrl: settingsRow?.logoUrl || '',
      };
      const metaRow = (await reqPromise(tx.objectStore('meta').get('active_session'))) as
        | ActiveSessionMetaRecord
        | undefined;
      if (!metaRow?.token) {
        return {user: null, hasUsers, brandPreview};
      }
      const session = (await reqPromise(tx.objectStore('sessions').get(metaRow.token))) as
        | SessionRecord
        | undefined;
      if (!session || session.expiresAt < Date.now()) {
        return {user: null, hasUsers, brandPreview};
      }
      const user = users.find((u) => u.id === session.userId);
      if (!user) return {user: null, hasUsers, brandPreview};
      return {
        hasUsers,
        brandPreview,
        user: {
          id: user.id,
          username: user.username,
          displayName: user.displayName,
          role: user.role,
          createdAt: user.createdAt,
        },
      };
    });
  },

  async register(payload: {
    username: string;
    password: string;
    displayName: string;
  }): Promise<AuthUser> {
    const cleanUser = payload.username.trim().toLowerCase();
    const cleanName = payload.displayName.trim() || cleanUser;
    if (!cleanUser || payload.password.length < 4) {
      throw new Error('กรุณาระบุชื่อผู้ใช้และรหัสผ่านอย่างน้อย 4 ตัวอักษร');
    }

    const salt = newId('salt');
    const passwordHash = await hashPassword(payload.password, salt);
    const now = new Date().toISOString();
    const token = newId('sess') + '_' + newId('tok');

    return runTx(['users', 'sessions', 'meta'], 'readwrite', async (tx) => {
      const usersStore = tx.objectStore('users');
      const existingUsers = (await reqPromise(usersStore.getAll())) as StoredUser[];
      if (existingUsers.some((u) => u.username === cleanUser)) {
        throw new Error('ชื่อผู้ใช้นี้มีอยู่ในเบราว์เซอร์นี้แล้ว');
      }

      const newUser: StoredUser = {
        id: newId('usr'),
        username: cleanUser,
        displayName: cleanName,
        role: existingUsers.length === 0 ? 'owner' : 'staff',
        createdAt: now,
        passwordHash,
        passwordSalt: salt,
      };
      await reqPromise(usersStore.put(newUser));

      const session: SessionRecord = {
        token,
        userId: newUser.id,
        createdAt: now,
        expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 365,
      };
      await reqPromise(tx.objectStore('sessions').put(session));
      await reqPromise(tx.objectStore('meta').put({key: 'active_session', token}));

      return {
        id: newUser.id,
        username: newUser.username,
        displayName: newUser.displayName,
        role: newUser.role,
        createdAt: newUser.createdAt,
      };
    });
  },

  async login(payload: {username: string; password: string}): Promise<AuthUser> {
    const cleanUser = payload.username.trim().toLowerCase();
    const db = await openDatabase();
    const readTx = db.transaction(['users'], 'readonly');
    const users = (await reqPromise(readTx.objectStore('users').getAll())) as StoredUser[];
    await txDone(readTx);

    const found = users.find((u) => u.username === cleanUser);
    if (!found) {
      throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    }
    const checkHash = await hashPassword(payload.password, found.passwordSalt);
    if (checkHash !== found.passwordHash) {
      throw new Error('ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    }

    const token = newId('sess') + '_' + newId('tok');
    const now = new Date().toISOString();
    return runTx(['sessions', 'meta'], 'readwrite', async (tx) => {
      await reqPromise(
        tx.objectStore('sessions').put({
          token,
          userId: found.id,
          createdAt: now,
          expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 365,
        })
      );
      await reqPromise(tx.objectStore('meta').put({key: 'active_session', token}));
      return {
        id: found.id,
        username: found.username,
        displayName: found.displayName,
        role: found.role,
        createdAt: found.createdAt,
      };
    });
  },

  async logout(): Promise<void> {
    await runTx(['sessions', 'meta'], 'readwrite', async (tx) => {
      const metaRow = (await reqPromise(tx.objectStore('meta').get('active_session'))) as
        | ActiveSessionMetaRecord
        | undefined;
      if (metaRow?.token) {
        await reqPromise(tx.objectStore('sessions').delete(metaRow.token));
      }
      await reqPromise(tx.objectStore('meta').put({key: 'active_session', token: null}));
    });
  },

  async getData(): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readonly', async (tx) => {
      await requireActiveUserInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async updateSettings(payload: StoreSettings): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      await requireActiveUserInTx(tx);
      const existing = (await reqPromise(
        tx.objectStore('settings').get('store_settings')
      )) as (StoreSettings & {id: string}) | undefined;
      const rawLogo =
        payload.logoUrl !== undefined ? String(payload.logoUrl).trim() : existing?.logoUrl || '';
      const safeLogoUrl =
        rawLogo &&
        (rawLogo.startsWith('data:image/') ||
          rawLogo.startsWith('https://') ||
          rawLogo.startsWith('http://') ||
          rawLogo.startsWith('/'))
          ? rawLogo
          : '';
      const settingsRow = {
        id: 'store_settings',
        storeName: String(payload.storeName || getDefaultSettings().storeName).trim(),
        logoUrl: safeLogoUrl,
        phone: String(payload.phone || '').trim(),
        address: String(payload.address || '').trim(),
        openingCashBalance: Math.max(0, Number(payload.openingCashBalance) || 0),
        taxId: String(payload.taxId || '').trim(),
        promptPayId: String(payload.promptPayId || '').trim(),
        promptPayName: String(payload.promptPayName || '').trim(),
        waffleSharedPrice:
          payload.waffleSharedPrice !== undefined
            ? Math.max(0, Number(payload.waffleSharedPrice) || 0)
            : Math.max(0, Number(existing?.waffleSharedPrice) || 0),
      };
      await reqPromise(tx.objectStore('settings').put(settingsRow));
      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async updateWaffleSharedPrice(sellingPrice: number): Promise<BakeryData> {
    const cleanPrice = Math.max(0, round2(Number(sellingPrice) || 0));
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      await requireActiveUserInTx(tx);
      const existingSettings = (await reqPromise(
        tx.objectStore('settings').get('store_settings')
      )) as (StoreSettings & {id: string}) | undefined;
      const base = existingSettings ?? {id: 'store_settings', ...getDefaultSettings()};
      await reqPromise(
        tx.objectStore('settings').put({
          ...base,
          waffleSharedPrice: cleanPrice,
        })
      );

      const prodStore = tx.objectStore('products');
      const products = (await reqPromise(prodStore.getAll())) as Product[];
      const now = new Date().toISOString();
      for (const p of products) {
        const cat = inferProductCategory(p.name, p.category);
        if (cat === 'วาฟเฟิล' && p.useSharedCategoryPrice !== false) {
          await reqPromise(
            prodStore.put({
              ...p,
              category: 'วาฟเฟิล',
              sellingPrice: cleanPrice,
              useSharedCategoryPrice: true,
              updatedAt: now,
            })
          );
        }
      }

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async createIngredient(payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
        'processedRequestIds',
      ],
      'readwrite',
      async (tx) => {
        const user = await requireActiveUserInTx(tx);
        await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);
        const name = String(payload.name || '').trim();
        if (!name) throw new Error('กรุณาระบุชื่อวัตถุดิบ');

        const existing = (await reqPromise(
          tx.objectStore('ingredients').getAll()
        )) as Ingredient[];
        const now = new Date().toISOString();
        const stockQty = Math.max(0, Number(payload.stockQty) || 0);
        const unitCost = Math.max(0, Number(payload.unitCost) || 0);
        const ing: Ingredient = {
          id: newId('ing'),
          code:
            String(payload.code || '').trim() ||
            `ING-${String(existing.length + 1).padStart(3, '0')}`,
          name,
          unit: String(payload.unit || 'กรัม').trim() || 'กรัม',
          stockQty,
          minStockQty: Math.max(0, Number(payload.minStockQty) || 0),
          unitCost,
          category: payload.category === 'บรรจุภัณฑ์' ? 'บรรจุภัณฑ์' : 'วัตถุดิบ',
          updatedAt: now,
        };

        await reqPromise(tx.objectStore('ingredients').put(ing));
        if (stockQty > 0) {
          const mov: StockMovement = {
            id: newId('mov'),
            targetType: 'ingredient',
            targetId: ing.id,
            targetName: ing.name,
            unit: ing.unit,
            movementType: 'รับเข้า',
            quantityDelta: stockQty,
            balanceAfter: stockQty,
            unitCost,
            note: 'ยอดตั้งต้นวัตถุดิบใหม่',
            date: getTodayISO(),
            createdBy: user.displayName,
            createdAt: now,
          };
          await reqPromise(tx.objectStore('stockMovements').put(mov));
        }

        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async updateIngredient(id: string, payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const store = tx.objectStore('ingredients');
      const cur = (await reqPromise(store.get(id))) as Ingredient | undefined;
      if (!cur) throw new Error('ไม่พบวัตถุดิบที่ต้องการแก้ไข');

      const updated: Ingredient = {
        ...cur,
        code:
          payload.code !== undefined ? String(payload.code).trim() || cur.code : cur.code,
        name:
          payload.name !== undefined ? String(payload.name).trim() || cur.name : cur.name,
        unit:
          payload.unit !== undefined ? String(payload.unit).trim() || cur.unit : cur.unit,
        minStockQty:
          payload.minStockQty !== undefined
            ? Math.max(0, Number(payload.minStockQty) || 0)
            : cur.minStockQty,
        unitCost:
          payload.unitCost !== undefined
            ? Math.max(0, Number(payload.unitCost) || 0)
            : cur.unitCost,
        category:
          payload.category === 'บรรจุภัณฑ์'
            ? 'บรรจุภัณฑ์'
            : payload.category === 'วัตถุดิบ'
              ? 'วัตถุดิบ'
              : cur.category,
        updatedAt: new Date().toISOString(),
      };

      await reqPromise(store.put(updated));
      await syncProductsFromRecipesInTx(
        tx,
        undefined,
        user.displayName,
        `ปรับต้นทุนวัตถุดิบ ${updated.name}`
      );
      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async deleteIngredient(id: string): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
      ],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);
        const recipes = (await reqPromise(tx.objectStore('recipes').getAll())) as Recipe[];
        if (recipes.some((r) => r.items.some((it) => it.ingredientId === id))) {
          throw new Error('ไม่สามารถลบวัตถุดิบนี้ได้ เนื่องจากถูกใช้อยู่ในสูตรขนม');
        }
        await reqPromise(tx.objectStore('ingredients').delete(id));
        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async adjustIngredientStock(
    id: string,
    payload: Record<string, unknown>
  ): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);

      const ingStore = tx.objectStore('ingredients');
      const ing = (await reqPromise(ingStore.get(id))) as Ingredient | undefined;
      if (!ing) throw new Error('ไม่พบวัตถุดิบ');

      const qty = Number(payload.quantity) || 0;
      if (qty <= 0) throw new Error('จำนวนต้องมากกว่า 0');

      const action = payload.action === 'out' ? 'out' : 'in';
      if (action === 'out' && ing.stockQty < qty) {
        throw new Error(`วัตถุดิบ "${ing.name}" คงเหลือไม่พอเบิกออก`);
      }

      const now = new Date().toISOString();
      const delta = action === 'in' ? qty : -qty;
      const nextStock = round2(ing.stockQty + delta);
      const nextCost =
        action === 'in' && payload.unitCost !== undefined && Number(payload.unitCost) >= 0
          ? Number(payload.unitCost)
          : ing.unitCost;

      await reqPromise(
        ingStore.put({
          ...ing,
          stockQty: nextStock,
          unitCost: nextCost,
          updatedAt: now,
        })
      );

      await reqPromise(
        tx.objectStore('stockMovements').put({
          id: newId('mov'),
          targetType: 'ingredient',
          targetId: ing.id,
          targetName: ing.name,
          unit: ing.unit,
          movementType: action === 'in' ? 'รับเข้า' : 'ปรับปรุงยอด',
          quantityDelta: delta,
          balanceAfter: nextStock,
          unitCost: nextCost,
          note:
            String(payload.note || '').trim() ||
            (action === 'in' ? 'รับเข้าสต็อกวัตถุดิบ' : 'เบิกออก/ปรับปรุงสต็อกวัตถุดิบ'),
          date: String(payload.date || '').trim() || getTodayISO(),
          createdBy: user.displayName,
          createdAt: now,
        } satisfies StockMovement)
      );

      if (action === 'in' && payload.recordExpense) {
        const totalAmt = round2(Number(payload.totalAmount) || qty * nextCost);
        if (totalAmt > 0) {
          const cat = ing.category === 'บรรจุภัณฑ์' ? 'ค่าบรรจุภัณฑ์' : 'ซื้อวัตถุดิบ';
          const channelRaw = String(payload.paymentChannel || 'เงินสด') as PaymentChannel;
          const channel = PAYMENT_CHANNELS.includes(channelRaw) ? channelRaw : 'เงินสด';
          await reqPromise(
            tx.objectStore('transactions').put({
              id: newId('tx'),
              type: 'expense',
              date: String(payload.date || '').trim() || getTodayISO(),
              category: cat,
              description: `ซื้อ${ing.name} (${qty} ${ing.unit})`,
              amount: totalAmt,
              paymentChannel: channel,
              linkedIngredientId: ing.id,
              isInventoryPurchase: true,
              createdBy: user.displayName,
              createdAt: now,
            } satisfies LedgerTransaction)
          );
        }
      }

      if (action === 'in' && payload.unitCost !== undefined) {
        await syncProductsFromRecipesInTx(
          tx,
          undefined,
          user.displayName,
          `รับเข้า ${ing.name} ราคาใหม่`
        );
      }

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async createRecipe(payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
      ],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);
        const name = String(payload.name || '').trim();
        if (!name) throw new Error('กรุณาระบุชื่อสูตรขนม');

        const yieldQty = Math.max(1, Number(payload.yieldQty) || 1);
        const itemsRaw = Array.isArray(payload.items) ? payload.items : [];
        const recipe: Recipe = {
          id: newId('rec'),
          productId: payload.productId ? String(payload.productId) : undefined,
          name,
          yieldQty,
          laborCost: Math.max(0, Number(payload.laborCost) || 0),
          overheadCost: Math.max(0, Number(payload.overheadCost) || 0),
          packagingCostPerUnit: Math.max(0, Number(payload.packagingCostPerUnit) || 0),
          items: itemsRaw
            .map((it: {ingredientId?: unknown; quantity?: unknown}) => ({
              ingredientId: String(it.ingredientId || ''),
              quantity: Math.max(0, Number(it.quantity) || 0),
            }))
            .filter((it) => it.ingredientId && it.quantity > 0),
          notes: payload.notes ? String(payload.notes) : '',
          updatedAt: new Date().toISOString(),
        };

        await reqPromise(tx.objectStore('recipes').put(recipe));
        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async updateRecipe(id: string, payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const recStore = tx.objectStore('recipes');
      const cur = (await reqPromise(recStore.get(id))) as Recipe | undefined;
      if (!cur) throw new Error('ไม่พบสูตรที่ต้องการแก้ไข');

      const itemsRaw = Array.isArray(payload.items) ? payload.items : cur.items;
      const updated: Recipe = {
        ...cur,
        name: payload.name !== undefined ? String(payload.name).trim() || cur.name : cur.name,
        yieldQty:
          payload.yieldQty !== undefined
            ? Math.max(1, Number(payload.yieldQty) || 1)
            : cur.yieldQty,
        laborCost:
          payload.laborCost !== undefined
            ? Math.max(0, Number(payload.laborCost) || 0)
            : cur.laborCost,
        overheadCost:
          payload.overheadCost !== undefined
            ? Math.max(0, Number(payload.overheadCost) || 0)
            : cur.overheadCost,
        packagingCostPerUnit:
          payload.packagingCostPerUnit !== undefined
            ? Math.max(0, Number(payload.packagingCostPerUnit) || 0)
            : cur.packagingCostPerUnit,
        items: itemsRaw
          .map((it: {ingredientId?: unknown; quantity?: unknown}) => ({
            ingredientId: String(it.ingredientId || ''),
            quantity: Math.max(0, Number(it.quantity) || 0),
          }))
          .filter((it) => it.ingredientId && it.quantity > 0),
        notes: payload.notes !== undefined ? String(payload.notes) : cur.notes,
        updatedAt: new Date().toISOString(),
      };

      await reqPromise(recStore.put(updated));
      await syncProductsFromRecipesInTx(
        tx,
        new Set([id]),
        user.displayName,
        `แก้ไขสูตร "${updated.name}"`
      );
      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async deleteRecipe(id: string): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
      ],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);
        await reqPromise(tx.objectStore('recipes').delete(id));
        const prodStore = tx.objectStore('products');
        const products = (await reqPromise(prodStore.getAll())) as Product[];
        for (const p of products) {
          if (p.recipeId === id) {
            await reqPromise(prodStore.put({...p, recipeId: undefined}));
          }
        }
        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async createProduct(payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);
      const name = String(payload.name || '').trim();
      if (!name) throw new Error('กรุณาระบุชื่อสินค้า');

      const ingredients = (await reqPromise(
        tx.objectStore('ingredients').getAll()
      )) as Ingredient[];
      const recipes = (await reqPromise(tx.objectStore('recipes').getAll())) as Recipe[];
      const products = (await reqPromise(tx.objectStore('products').getAll())) as Product[];

      const category = inferProductCategory(name, payload.category);
      const flavorOrVariant = String(payload.flavorOrVariant || '').trim();
      const unit = String(payload.unit || 'ชิ้น').trim() || 'ชิ้น';
      const useSharedCategoryPrice =
        category === 'วาฟเฟิล'
          ? payload.useSharedCategoryPrice !== false
          : Boolean(payload.useSharedCategoryPrice);

      const recipeId = payload.recipeId ? String(payload.recipeId) : undefined;
      let materialCostPerUnit = Math.max(0, Number(payload.materialCostPerUnit) || 0);
      let packagingCostPerUnit = Math.max(0, Number(payload.packagingCostPerUnit) || 0);
      let overheadCostPerUnit = Math.max(0, Number(payload.overheadCostPerUnit) || 0);

      if (recipeId) {
        const rec = recipes.find((r) => r.id === recipeId);
        if (rec) {
          const c = calculateRecipeCost(rec, ingredients);
          materialCostPerUnit = c.materialPerUnit;
          packagingCostPerUnit = c.packagingPerUnit;
          overheadCostPerUnit = c.overheadPerUnit;
        }
      }

      const totalCostPerUnit = round2(
        materialCostPerUnit + packagingCostPerUnit + overheadCostPerUnit
      );
      const stockQty = Math.max(0, Math.round(Number(payload.stockQty) || 0));
      const now = new Date().toISOString();

      const product: Product = {
        id: newId('prd'),
        sku:
          String(payload.sku || '').trim() ||
          `SX-${String(products.length + 1).padStart(3, '0')}`,
        name,
        category,
        flavorOrVariant,
        unit,
        useSharedCategoryPrice,
        imageUrl: String(payload.imageUrl || ''),
        sellingPrice: Math.max(0, Number(payload.sellingPrice) || 0),
        materialCostPerUnit,
        packagingCostPerUnit,
        overheadCostPerUnit,
        totalCostPerUnit,
        stockQty,
        minStockQty: Math.max(0, Math.round(Number(payload.minStockQty) || 5)),
        recipeId,
        active: payload.active !== false,
        updatedAt: now,
      };

      await reqPromise(tx.objectStore('products').put(product));
      await recordCostHistoryInTx(tx, {
        product,
        previousCost: 0,
        reason: 'สร้างสินค้าใหม่',
        changedBy: user.displayName,
        now,
      });

      if (stockQty > 0) {
        await reqPromise(
          tx.objectStore('stockMovements').put({
            id: newId('mov'),
            targetType: 'product',
            targetId: product.id,
            targetName: product.name,
            unit,
            movementType: 'รับเข้า',
            quantityDelta: stockQty,
            balanceAfter: stockQty,
            unitCost: totalCostPerUnit,
            note: 'สต็อกสินค้าตั้งต้น',
            date: getTodayISO(),
            createdBy: user.displayName,
            createdAt: now,
          } satisfies StockMovement)
        );
      }

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async updateProduct(id: string, payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const prodStore = tx.objectStore('products');
      const cur = (await reqPromise(prodStore.get(id))) as Product | undefined;
      if (!cur) throw new Error('ไม่พบสินค้าที่ต้องการแก้ไข');

      const ingredients = (await reqPromise(
        tx.objectStore('ingredients').getAll()
      )) as Ingredient[];
      const recipes = (await reqPromise(tx.objectStore('recipes').getAll())) as Recipe[];

      const nextName =
        payload.name !== undefined ? String(payload.name).trim() || cur.name : cur.name;
      const category =
        payload.category !== undefined
          ? inferProductCategory(nextName, payload.category)
          : inferProductCategory(nextName, cur.category);
      const flavorOrVariant =
        payload.flavorOrVariant !== undefined
          ? String(payload.flavorOrVariant).trim()
          : cur.flavorOrVariant || '';
      const unit =
        payload.unit !== undefined
          ? String(payload.unit).trim() || 'ชิ้น'
          : cur.unit || 'ชิ้น';
      const useSharedCategoryPrice =
        payload.useSharedCategoryPrice !== undefined
          ? Boolean(payload.useSharedCategoryPrice)
          : cur.useSharedCategoryPrice;

      const recipeId =
        payload.recipeId !== undefined
          ? payload.recipeId
            ? String(payload.recipeId)
            : undefined
          : cur.recipeId;

      let materialCostPerUnit =
        payload.materialCostPerUnit !== undefined
          ? Math.max(0, Number(payload.materialCostPerUnit) || 0)
          : cur.materialCostPerUnit;
      let packagingCostPerUnit =
        payload.packagingCostPerUnit !== undefined
          ? Math.max(0, Number(payload.packagingCostPerUnit) || 0)
          : cur.packagingCostPerUnit;
      let overheadCostPerUnit =
        payload.overheadCostPerUnit !== undefined
          ? Math.max(0, Number(payload.overheadCostPerUnit) || 0)
          : cur.overheadCostPerUnit;

      if (recipeId) {
        const rec = recipes.find((r) => r.id === recipeId);
        if (rec) {
          const c = calculateRecipeCost(rec, ingredients);
          materialCostPerUnit = c.materialPerUnit;
          packagingCostPerUnit = c.packagingPerUnit;
          overheadCostPerUnit = c.overheadPerUnit;
        }
      }

      const nextTotalCost = round2(
        materialCostPerUnit + packagingCostPerUnit + overheadCostPerUnit
      );
      const now = new Date().toISOString();

      const updated: Product = {
        ...cur,
        sku: payload.sku !== undefined ? String(payload.sku).trim() || cur.sku : cur.sku,
        name: nextName,
        category,
        flavorOrVariant,
        unit,
        useSharedCategoryPrice,
        imageUrl:
          payload.imageUrl !== undefined ? String(payload.imageUrl) : cur.imageUrl,
        sellingPrice:
          payload.sellingPrice !== undefined
            ? Math.max(0, Number(payload.sellingPrice) || 0)
            : cur.sellingPrice,
        materialCostPerUnit,
        packagingCostPerUnit,
        overheadCostPerUnit,
        totalCostPerUnit: nextTotalCost,
        minStockQty:
          payload.minStockQty !== undefined
            ? Math.max(0, Math.round(Number(payload.minStockQty) || 0))
            : cur.minStockQty,
        recipeId,
        active: payload.active !== undefined ? Boolean(payload.active) : cur.active,
        updatedAt: now,
      };

      await reqPromise(prodStore.put(updated));
      if (Math.abs(round2(cur.totalCostPerUnit) - nextTotalCost) >= 0.005) {
        await recordCostHistoryInTx(tx, {
          product: updated,
          previousCost: cur.totalCostPerUnit,
          reason: String(payload.costChangeReason || '').trim() || 'แก้ไขข้อมูล/ต้นทุนสินค้า',
          changedBy: user.displayName,
          now,
        });
      }
      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async deleteProduct(id: string): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
      ],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);
        const sales = (await reqPromise(tx.objectStore('sales').getAll())) as SaleRecord[];
        const hasSales = sales.some((s) => s.items.some((i) => i.productId === id));
        if (hasSales) {
          throw new Error(
            'ไม่สามารถลบสินค้าที่มีประวัติการขายแล้วได้ แนะนำให้ปิดการขายหน้า POS แทน'
          );
        }
        await reqPromise(tx.objectStore('products').delete(id));
        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async recordProductSpoilage(
    id: string,
    payload: Record<string, unknown>
  ): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);

      const prodStore = tx.objectStore('products');
      const product = (await reqPromise(prodStore.get(id))) as Product | undefined;
      if (!product) throw new Error('ไม่พบสินค้า');

      const qty = Math.max(0, Math.round(Number(payload.quantity) || 0));
      if (qty <= 0) throw new Error('จำนวนสินค้าเสียต้องมากกว่า 0');
      if (product.stockQty < qty) {
        throw new Error(`"${product.name}" มีสต็อกพร้อมขายเพียง ${product.stockQty} ชิ้น`);
      }

      const now = new Date().toISOString();
      const nextStock = product.stockQty - qty;
      const batchId = payload.batchId ? String(payload.batchId) : undefined;
      await consumeBatchesFifoInTx(tx, product.id, qty, batchId);
      await reqPromise(prodStore.put({...product, stockQty: nextStock, updatedAt: now}));

      await reqPromise(
        tx.objectStore('stockMovements').put({
          id: newId('mov'),
          targetType: 'product',
          targetId: product.id,
          targetName: product.name,
          unit: product.unit || 'ชิ้น',
          movementType: 'หมดอายุ/เสีย',
          quantityDelta: -qty,
          balanceAfter: nextStock,
          unitCost: product.totalCostPerUnit,
          note: String(payload.note || 'สินค้าหมดอายุ / เสียหาย'),
          date: String(payload.date || '').trim() || getTodayISO(),
          createdBy: user.displayName,
          createdAt: now,
        } satisfies StockMovement)
      );

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async createProduction(payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);

      const productId = String(payload.productId || '');
      const prodStore = tx.objectStore('products');
      const product = (await reqPromise(prodStore.get(productId))) as Product | undefined;
      if (!product) throw new Error('กรุณาเลือกสินค้าที่จะผลิต');

      const producedQty = Math.round(Number(payload.producedQty) || 0);
      const damagedQty = Math.max(0, Math.round(Number(payload.damagedQty) || 0));
      if (producedQty <= 0) throw new Error('จำนวนที่ผลิตต้องมากกว่า 0');
      if (damagedQty >= producedQty) {
        throw new Error('จำนวนสินค้าเสียต้องน้อยกว่าจำนวนที่ผลิต');
      }
      const goodQty = producedQty - damagedQty;

      const date = String(payload.date || '').trim() || getTodayISO();
      const allowNegative = Boolean(payload.allowNegativeStock);
      const now = new Date().toISOString();

      const recStore = tx.objectStore('recipes');
      const ingStore = tx.objectStore('ingredients');
      const productionsStore = tx.objectStore('productions');
      const movStore = tx.objectStore('stockMovements');

      const recipes = (await reqPromise(recStore.getAll())) as Recipe[];
      const recipe =
        (payload.recipeId ? recipes.find((r) => r.id === payload.recipeId) : undefined) ??
        (product.recipeId ? recipes.find((r) => r.id === product.recipeId) : undefined);

      const allProductions = (await reqPromise(
        productionsStore.getAll()
      )) as ProductionBatch[];
      const sameDayCount = allProductions.filter((b) => b.date === date).length;
      const lotNumber =
        String(payload.lotNumber || '').trim() ||
        `LOT-${date.replace(/-/g, '')}-${String(sameDayCount + 1).padStart(2, '0')}`;

      let batchCost = 0;

      if (recipe) {
        const ingredients = (await reqPromise(ingStore.getAll())) as Ingredient[];
        const ratio = producedQty / Math.max(1, recipe.yieldQty);

        const requiredList: Array<{ing: Ingredient; need: number}> = [];
        for (const item of recipe.items) {
          const ing = ingredients.find((i) => i.id === item.ingredientId);
          if (!ing) continue;
          const need = round2(item.quantity * ratio);
          if (!allowNegative && ing.stockQty < need) {
            throw new Error(
              `วัตถุดิบ "${ing.name}" ไม่เพียงพอ (ต้องการ ${need} ${ing.unit} / คงเหลือ ${ing.stockQty} ${ing.unit})`
            );
          }
          requiredList.push({ing, need});
        }

        let materialTotal = 0;
        for (const {ing, need} of requiredList) {
          const nextIngQty = round2(ing.stockQty - need);
          materialTotal += need * ing.unitCost;
          await reqPromise(
            ingStore.put({...ing, stockQty: nextIngQty, updatedAt: now})
          );
          await reqPromise(
            movStore.put({
              id: newId('mov'),
              targetType: 'ingredient',
              targetId: ing.id,
              targetName: ing.name,
              unit: ing.unit,
              movementType: 'เบิกผลิต',
              quantityDelta: -need,
              balanceAfter: nextIngQty,
              unitCost: ing.unitCost,
              lotNumber,
              note: `เบิกผลิต ${product.name} (${lotNumber})`,
              date,
              createdBy: user.displayName,
              createdAt: now,
            } satisfies StockMovement)
          );
        }

        const laborAndOverhead = (recipe.laborCost + recipe.overheadCost) * ratio;
        const packagingTotal = recipe.packagingCostPerUnit * goodQty;
        batchCost = round2(materialTotal + laborAndOverhead + packagingTotal);
      } else {
        batchCost = round2(product.totalCostPerUnit * producedQty);
      }

      const unitCost = round2(batchCost / goodQty);
      const nextProductStock = product.stockQty + goodQty;

      await reqPromise(
        prodStore.put({
          ...product,
          stockQty: nextProductStock,
          updatedAt: now,
        })
      );

      const cat = inferProductCategory(product.name, product.category);
      const batch: ProductionBatch = {
        id: newId('bat'),
        lotNumber,
        date,
        productId: product.id,
        productName: product.name,
        category: cat,
        flavorOrVariant: product.flavorOrVariant || '',
        recipeId: recipe?.id,
        producedQty,
        damagedQty,
        goodQty,
        remainingQty: goodQty,
        batchCost,
        unitCost,
        note: payload.note ? String(payload.note) : '',
        createdBy: user.displayName,
        createdAt: now,
      };
      await reqPromise(productionsStore.put(batch));

      await reqPromise(
        movStore.put({
          id: newId('mov'),
          targetType: 'product',
          targetId: product.id,
          targetName: product.name,
          unit: product.unit || 'ชิ้น',
          movementType: 'รับเข้า',
          quantityDelta: goodQty,
          balanceAfter: nextProductStock,
          unitCost,
          lotNumber,
          referenceId: batch.id,
          note: `รับเข้าจากการผลิต ${lotNumber}`,
          date,
          createdBy: user.displayName,
          createdAt: now,
        } satisfies StockMovement)
      );

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async createSale(
    payload: Record<string, unknown>
  ): Promise<{sale: SaleRecord; data: BakeryData}> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);

      const itemsRaw = Array.isArray(payload.items) ? payload.items : [];
      if (itemsRaw.length === 0) {
        throw new Error('กรุณาเลือกสินค้าลงตะกร้าอย่างน้อย 1 รายการ');
      }

      const prodStore = tx.objectStore('products');
      const salesStore = tx.objectStore('sales');
      const txStore = tx.objectStore('transactions');
      const movStore = tx.objectStore('stockMovements');

      // Merge duplicate product lines cleanly and combine per-item discounts safely
      const mergedByProductId = new Map<
        string,
        {qty: number; itemDiscount: number; isClearance: boolean}
      >();
      for (const row of itemsRaw as Array<{
        productId?: unknown;
        quantity?: unknown;
        itemDiscount?: unknown;
        isClearance?: unknown;
      }>) {
        const pid = String(row.productId || '');
        const q = Math.round(Number(row.quantity) || 0);
        if (!pid || q <= 0) continue;
        const cur = mergedByProductId.get(pid) ?? {
          qty: 0,
          itemDiscount: 0,
          isClearance: false,
        };
        cur.qty += q;
        cur.itemDiscount = round2(
          cur.itemDiscount + Math.max(0, Number(row.itemDiscount) || 0)
        );
        cur.isClearance = cur.isClearance || Boolean(row.isClearance);
        mergedByProductId.set(pid, cur);
      }
      if (mergedByProductId.size === 0) {
        throw new Error('จำนวนสินค้าในรายการขายไม่ถูกต้อง');
      }

      const saleItems: SaleItem[] = [];
      const updates: Array<{product: Product; qty: number}> = [];
      let totalItemDiscounts = 0;
      let grossTotal = 0;

      for (const [pid, lineSpec] of mergedByProductId.entries()) {
        const product = (await reqPromise(prodStore.get(pid))) as Product | undefined;
        if (!product) {
          throw new Error('ไม่พบสินค้าในระบบ');
        }
        if (product.stockQty < lineSpec.qty) {
          throw new Error(
            `สินค้า "${product.name}" คงเหลือพร้อมขายเพียง ${product.stockQty} ${
              product.unit || 'ชิ้น'
            }`
          );
        }
        const lineGross = round2(product.sellingPrice * lineSpec.qty);
        const itemDiscount = Math.min(lineGross, Math.max(0, round2(lineSpec.itemDiscount)));
        const lineTotal = round2(lineGross - itemDiscount);
        const lineCost = round2(product.totalCostPerUnit * lineSpec.qty);
        grossTotal = round2(grossTotal + lineGross);
        totalItemDiscounts = round2(totalItemDiscounts + itemDiscount);

        saleItems.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: inferProductCategory(product.name, product.category),
          flavorOrVariant: product.flavorOrVariant || '',
          unit: product.unit || 'ชิ้น',
          quantity: lineSpec.qty,
          unitPrice: product.sellingPrice,
          originalUnitPrice: product.sellingPrice,
          itemDiscount,
          isClearance: lineSpec.isClearance || itemDiscount > 0,
          unitCost: product.totalCostPerUnit,
          lineTotal,
          lineCost,
        });
        updates.push({product, qty: lineSpec.qty});
      }

      const rawBillDiscount = Math.max(
        0,
        round2(Number(payload.billDiscount ?? payload.discount) || 0)
      );
      const afterItemDiscount = round2(grossTotal - totalItemDiscounts);
      if (rawBillDiscount > afterItemDiscount) {
        throw new Error('ส่วนลดต้องไม่เกินยอดขายรวม');
      }
      const discount = round2(totalItemDiscounts + rawBillDiscount);
      const netTotal = Math.max(0, round2(grossTotal - discount));
      const totalCost = round2(saleItems.reduce((s, i) => s + i.lineCost, 0));

      const channelRaw = String(payload.paymentChannel || 'เงินสด') as PaymentChannel;
      const paymentChannel: PaymentChannel = PAYMENT_CHANNELS.includes(channelRaw)
        ? channelRaw
        : 'เงินสด';

      const cashReceived =
        paymentChannel === 'เงินสด'
          ? round2(Number(payload.cashReceived ?? netTotal))
          : netTotal;
      if (paymentChannel === 'เงินสด' && cashReceived < netTotal) {
        throw new Error('ยอดรับเงินสดน้อยกว่ายอดสุทธิ');
      }
      const changeAmount =
        paymentChannel === 'เงินสด' ? Math.max(0, round2(cashReceived - netTotal)) : 0;

      const date = String(payload.date || '').trim() || getTodayISO();
      const now = new Date().toISOString();

      const existingSales = (await reqPromise(salesStore.getAll())) as SaleRecord[];
      const sameDayCount = existingSales.filter((s) => s.date === date).length;
      const receiptNo = `SX-${date.replace(/-/g, '')}-${String(sameDayCount + 1).padStart(3, '0')}`;

      const sale: SaleRecord = {
        id: newId('sale'),
        receiptNo,
        date,
        createdAt: now,
        items: saleItems,
        grossTotal,
        billDiscount: rawBillDiscount,
        discount,
        netTotal,
        totalCost,
        paymentChannel,
        cashReceived,
        changeAmount,
        note: payload.note ? String(payload.note) : '',
        cashierName: user.displayName,
        status: 'completed',
        auditLogs: [{action: 'บันทึกขายหน้าร้าน', by: user.displayName, at: now}],
      };

      // Atomic updates across products, FIFO batches, sales, transactions, stockMovements
      for (const {product, qty} of updates) {
        const nextStock = product.stockQty - qty;
        await consumeBatchesFifoInTx(tx, product.id, qty);
        await reqPromise(prodStore.put({...product, stockQty: nextStock, updatedAt: now}));
        await reqPromise(
          movStore.put({
            id: newId('mov'),
            targetType: 'product',
            targetId: product.id,
            targetName: product.name,
            unit: product.unit || 'ชิ้น',
            movementType: 'ขาย',
            quantityDelta: -qty,
            balanceAfter: nextStock,
            unitCost: product.totalCostPerUnit,
            referenceId: sale.id,
            note: `ขายหน้าร้าน (${receiptNo})`,
            date,
            createdBy: user.displayName,
            createdAt: now,
          } satisfies StockMovement)
        );
      }

      await reqPromise(salesStore.put(sale));

      const incomeTx: LedgerTransaction = {
        id: newId('tx'),
        type: 'income',
        date,
        category: 'รายได้จากการขายขนม',
        description: `ขายหน้าร้าน ${receiptNo}`,
        amount: netTotal,
        paymentChannel,
        linkedSaleId: sale.id,
        createdBy: user.displayName,
        createdAt: now,
      };
      await reqPromise(txStore.put(incomeTx));

      await markDirtyInTx(tx);
      const data = await readBakeryDataInTx(tx);
      return {sale, data};
    });
  },

  async editSale(id: string, payload: Record<string, unknown>): Promise<BakeryData> {
    const cleanReason = String(payload.reason || '').trim();
    if (!cleanReason) {
      throw new Error('กรุณาระบุเหตุผลการแก้ไขใบเสร็จ');
    }

    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);

      const salesStore = tx.objectStore('sales');
      const prodStore = tx.objectStore('products');
      const txStore = tx.objectStore('transactions');
      const movStore = tx.objectStore('stockMovements');

      const curSale = (await reqPromise(salesStore.get(id))) as SaleRecord | undefined;
      if (!curSale) throw new Error('ไม่พบใบเสร็จที่ต้องการแก้ไข');
      if (curSale.status === 'voided') {
        throw new Error('ไม่สามารถแก้ไขบิลที่ถูกยกเลิกไปแล้วได้');
      }

      const itemsRaw = Array.isArray(payload.items) ? payload.items : [];
      if (itemsRaw.length === 0) {
        throw new Error('รายการสินค้าในบิลต้องมีอย่างน้อย 1 รายการ (หากต้องการลบทั้งหมดให้ใช้ "ยกเลิกบิล")');
      }

      // First restore old quantities temporarily onto products & batches
      const now = new Date().toISOString();
      const oldQtyByPid = new Map<string, number>();
      const oldItemMap = new Map<string, SaleItem>();
      for (const oldItem of curSale.items) {
        oldQtyByPid.set(
          oldItem.productId,
          (oldQtyByPid.get(oldItem.productId) ?? 0) + oldItem.quantity
        );
        oldItemMap.set(oldItem.productId, oldItem);
        const prod = (await reqPromise(prodStore.get(oldItem.productId))) as
          | Product
          | undefined;
        if (prod) {
          await reqPromise(
            prodStore.put({
              ...prod,
              stockQty: prod.stockQty + oldItem.quantity,
              updatedAt: now,
            })
          );
          await restoreBatchesInTx(tx, prod.id, oldItem.quantity);
        }
      }

      // Merge new items
      const mergedNew = new Map<
        string,
        {qty: number; itemDiscount: number; isClearance: boolean}
      >();
      for (const row of itemsRaw as Array<{
        productId?: unknown;
        quantity?: unknown;
        itemDiscount?: unknown;
        isClearance?: unknown;
      }>) {
        const pid = String(row.productId || '');
        const q = Math.round(Number(row.quantity) || 0);
        if (!pid || q <= 0) continue;
        const cur = mergedNew.get(pid) ?? {qty: 0, itemDiscount: 0, isClearance: false};
        cur.qty += q;
        cur.itemDiscount = round2(
          cur.itemDiscount + Math.max(0, Number(row.itemDiscount) || 0)
        );
        cur.isClearance = cur.isClearance || Boolean(row.isClearance);
        mergedNew.set(pid, cur);
      }
      if (mergedNew.size === 0) {
        throw new Error('จำนวนสินค้าที่แก้ไขไม่ถูกต้อง');
      }

      const nextItems: SaleItem[] = [];
      let grossTotal = 0;
      let totalItemDiscounts = 0;

      for (const [pid, spec] of mergedNew.entries()) {
        const product = (await reqPromise(prodStore.get(pid))) as Product | undefined;
        if (!product) throw new Error('ไม่พบสินค้าในระบบ');
        if (product.stockQty < spec.qty) {
          throw new Error(
            `สินค้า "${product.name}" มีสต็อกพร้อมขายเพียง ${product.stockQty} ชิ้น`
          );
        }
        // Preserve snapshot price & cost if item was already in this receipt; otherwise use current
        const prevSnap = oldItemMap.get(pid);
        const unitPrice = prevSnap ? prevSnap.unitPrice : product.sellingPrice;
        const unitCost = prevSnap ? prevSnap.unitCost : product.totalCostPerUnit;

        const lineGross = round2(unitPrice * spec.qty);
        const itemDiscount = Math.min(lineGross, Math.max(0, round2(spec.itemDiscount)));
        const lineTotal = round2(lineGross - itemDiscount);
        const lineCost = round2(unitCost * spec.qty);
        grossTotal = round2(grossTotal + lineGross);
        totalItemDiscounts = round2(totalItemDiscounts + itemDiscount);

        nextItems.push({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          category: inferProductCategory(product.name, product.category),
          flavorOrVariant: product.flavorOrVariant || '',
          unit: product.unit || 'ชิ้น',
          quantity: spec.qty,
          unitPrice,
          originalUnitPrice: unitPrice,
          itemDiscount,
          isClearance: spec.isClearance || itemDiscount > 0,
          unitCost,
          lineTotal,
          lineCost,
        });

        const nextStock = product.stockQty - spec.qty;
        await consumeBatchesFifoInTx(tx, product.id, spec.qty);
        await reqPromise(prodStore.put({...product, stockQty: nextStock, updatedAt: now}));

        const oldQty = oldQtyByPid.get(pid) ?? 0;
        const qtyDiff = spec.qty - oldQty;
        if (qtyDiff !== 0) {
          await reqPromise(
            movStore.put({
              id: newId('mov'),
              targetType: 'product',
              targetId: product.id,
              targetName: product.name,
              unit: product.unit || 'ชิ้น',
              movementType: 'ปรับปรุงยอด',
              quantityDelta: -qtyDiff,
              balanceAfter: nextStock,
              unitCost,
              referenceId: curSale.id,
              note: `แก้ไขใบเสร็จ ${curSale.receiptNo} (${cleanReason})`,
              date: getTodayISO(),
              createdBy: user.displayName,
              createdAt: now,
            } satisfies StockMovement)
          );
        }
      }

      // Log stock return for products completely removed from the edited receipt
      for (const [oldPid, oldQty] of oldQtyByPid.entries()) {
        if (!mergedNew.has(oldPid)) {
          const prod = (await reqPromise(prodStore.get(oldPid))) as Product | undefined;
          if (prod) {
            await reqPromise(
              movStore.put({
                id: newId('mov'),
                targetType: 'product',
                targetId: prod.id,
                targetName: prod.name,
                unit: prod.unit || 'ชิ้น',
                movementType: 'ปรับปรุงยอด',
                quantityDelta: oldQty,
                balanceAfter: prod.stockQty,
                unitCost: prod.totalCostPerUnit,
                referenceId: curSale.id,
                note: `ตัดรายการออกจากใบเสร็จ ${curSale.receiptNo} (${cleanReason})`,
                date: getTodayISO(),
                createdBy: user.displayName,
                createdAt: now,
              } satisfies StockMovement)
            );
          }
        }
      }

      const billDiscount = Math.max(
        0,
        round2(Number(payload.billDiscount ?? curSale.billDiscount ?? 0) || 0)
      );
      const afterItem = round2(grossTotal - totalItemDiscounts);
      if (billDiscount > afterItem) {
        throw new Error('ส่วนลดท้ายบิลต้องไม่เกินยอดหลังหักส่วนลดรายชิ้น');
      }
      const discount = round2(totalItemDiscounts + billDiscount);
      const netTotal = Math.max(0, round2(grossTotal - discount));
      const totalCost = round2(nextItems.reduce((s, i) => s + i.lineCost, 0));

      const channelRaw = String(
        payload.paymentChannel || curSale.paymentChannel
      ) as PaymentChannel;
      const paymentChannel: PaymentChannel = PAYMENT_CHANNELS.includes(channelRaw)
        ? channelRaw
        : curSale.paymentChannel;
      const cashReceived =
        paymentChannel === 'เงินสด'
          ? Math.max(netTotal, round2(Number(payload.cashReceived ?? netTotal)))
          : netTotal;
      const changeAmount =
        paymentChannel === 'เงินสด' ? Math.max(0, round2(cashReceived - netTotal)) : 0;
      const nextDate = String(payload.date || curSale.date).trim() || curSale.date;
      const nextNote =
        payload.note !== undefined ? String(payload.note) : curSale.note || '';

      const updatedSale: SaleRecord = {
        ...curSale,
        date: nextDate,
        items: nextItems,
        grossTotal,
        billDiscount,
        discount,
        netTotal,
        totalCost,
        paymentChannel,
        cashReceived,
        changeAmount,
        note: nextNote,
        auditLogs: [
          ...curSale.auditLogs,
          {
            action: 'แก้ไขรายการขาย',
            by: user.displayName,
            at: now,
            note: `${cleanReason} (ยอดสุทธิเดิม ${curSale.netTotal} → ใหม่ ${netTotal})`,
          },
        ],
      };
      await reqPromise(salesStore.put(updatedSale));

      const allTx = (await reqPromise(txStore.getAll())) as LedgerTransaction[];
      for (const ltx of allTx) {
        if (ltx.linkedSaleId === curSale.id && !ltx.voided) {
          await reqPromise(
            txStore.put({
              ...ltx,
              date: nextDate,
              amount: netTotal,
              paymentChannel,
            })
          );
        }
      }

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async voidSale(id: string, reason: string): Promise<BakeryData> {
    const cleanReason = reason.trim();
    if (!cleanReason) {
      throw new Error('กรุณาระบุเหตุผลในการยกเลิกรายการขาย');
    }

    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const salesStore = tx.objectStore('sales');
      const prodStore = tx.objectStore('products');
      const txStore = tx.objectStore('transactions');
      const movStore = tx.objectStore('stockMovements');

      const sale = (await reqPromise(salesStore.get(id))) as SaleRecord | undefined;
      if (!sale) throw new Error('ไม่พบใบเสร็จที่ต้องการยกเลิก');
      if (sale.status === 'voided') {
        throw new Error('ใบเสร็จนี้ถูกยกเลิกไปแล้ว');
      }

      const now = new Date().toISOString();
      const today = getTodayISO();

      for (const item of sale.items) {
        const product = (await reqPromise(prodStore.get(item.productId))) as
          | Product
          | undefined;
        if (!product) continue;
        const nextStock = product.stockQty + item.quantity;
        await restoreBatchesInTx(tx, product.id, item.quantity);
        await reqPromise(prodStore.put({...product, stockQty: nextStock, updatedAt: now}));
        await reqPromise(
          movStore.put({
            id: newId('mov'),
            targetType: 'product',
            targetId: product.id,
            targetName: product.name,
            unit: product.unit || 'ชิ้น',
            movementType: 'คืนสต็อกจากการยกเลิกขาย',
            quantityDelta: item.quantity,
            balanceAfter: nextStock,
            unitCost: product.totalCostPerUnit,
            referenceId: sale.id,
            note: `ยกเลิกใบเสร็จ ${sale.receiptNo}: ${cleanReason}`,
            date: today,
            createdBy: user.displayName,
            createdAt: now,
          } satisfies StockMovement)
        );
      }

      const allTx = (await reqPromise(txStore.getAll())) as LedgerTransaction[];
      for (const ltx of allTx) {
        if (ltx.linkedSaleId === sale.id) {
          await reqPromise(txStore.put({...ltx, voided: true}));
        }
      }

      const updatedSale: SaleRecord = {
        ...sale,
        status: 'voided',
        voidedAt: now,
        voidedBy: user.displayName,
        voidReason: cleanReason,
        auditLogs: [
          ...sale.auditLogs,
          {action: 'ยกเลิกรายการขาย', by: user.displayName, at: now, note: cleanReason},
        ],
      };
      await reqPromise(salesStore.put(updatedSale));

      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async saveDailyClosing(payload: Omit<DailyClosingRecord, 'id' | 'closedBy' | 'closedAt'>): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const closingStore = tx.objectStore('dailyClosings');
      const existing = (await reqPromise(closingStore.getAll())) as DailyClosingRecord[];
      const sameDate = existing.find((c) => c.date === payload.date);
      const now = new Date().toISOString();
      const record: DailyClosingRecord = {
        ...payload,
        id: sameDate ? sameDate.id : newId('close'),
        closedBy: user.displayName,
        closedAt: now,
      };
      await reqPromise(closingStore.put(record));
      await markDirtyInTx(tx);
      return readBakeryDataInTx(tx);
    });
  },

  async createTransaction(payload: Record<string, unknown>): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
        'processedRequestIds',
      ],
      'readwrite',
      async (tx) => {
        const user = await requireActiveUserInTx(tx);
        await checkAndConsumeIdempotencyInTx(tx, payload.clientRequestId);

        const type = payload.type === 'income' ? 'income' : 'expense';
        const amount = round2(Number(payload.amount) || 0);
        if (amount <= 0) throw new Error('จำนวนเงินต้องมากกว่า 0');

        const categoryRaw = String(payload.category || '');
        const validCategories: readonly string[] =
          type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
        const category = (validCategories.includes(categoryRaw)
          ? categoryRaw
          : validCategories[0]) as IncomeCategory | ExpenseCategory;

        const channelRaw = String(payload.paymentChannel || 'เงินสด') as PaymentChannel;
        const paymentChannel: PaymentChannel = PAYMENT_CHANNELS.includes(channelRaw)
          ? channelRaw
          : 'เงินสด';

        const isInv =
          type === 'expense' && isInventoryPurchaseCategory(category as ExpenseCategory);
        const now = new Date().toISOString();

        const record: LedgerTransaction = {
          id: newId('tx'),
          type,
          date: String(payload.date || '').trim() || getTodayISO(),
          category,
          description: String(payload.description || '').trim() || category,
          amount,
          paymentChannel,
          isInventoryPurchase: isInv,
          createdBy: user.displayName,
          createdAt: now,
        };

        await reqPromise(tx.objectStore('transactions').put(record));
        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async voidTransaction(id: string): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
      ],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);
        const txStore = tx.objectStore('transactions');
        const record = (await reqPromise(txStore.get(id))) as LedgerTransaction | undefined;
        if (!record) throw new Error('ไม่พบรายการที่ต้องการยกเลิก');
        if (record.linkedSaleId) {
          throw new Error('รายการขายจากหน้า POS ต้องยกเลิกจากแท็บ "ประวัติใบเสร็จ" เท่านั้น');
        }
        await reqPromise(txStore.put({...record, voided: true}));
        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async seedStarterCatalog(): Promise<BakeryData> {
    return runTx(
      [
        'users',
        'sessions',
        'meta',
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
      ],
      'readwrite',
      async (tx) => {
        const user = await requireActiveUserInTx(tx);
        const existingProducts = (await reqPromise(
          tx.objectStore('products').getAll()
        )) as Product[];
        const existingIngredients = (await reqPromise(
          tx.objectStore('ingredients').getAll()
        )) as Ingredient[];

        if (existingProducts.length > 0 || existingIngredients.length > 0) {
          throw new Error('ร้านมีข้อมูลสินค้าหรือวัตถุดิบอยู่แล้ว สามารถเพิ่มหรือแก้ไขได้โดยตรง');
        }

        const now = new Date().toISOString();
        const today = getTodayISO();

        const ingredients: Ingredient[] = [
          {id: 'ing_flour_cake', code: 'ING-001', name: 'แป้งเค้ก', unit: 'กรัม', stockQty: 5000, minStockQty: 1000, unitCost: 0.055, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_flour_bread', code: 'ING-002', name: 'แป้งขนมปัง', unit: 'กรัม', stockQty: 5000, minStockQty: 1000, unitCost: 0.048, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_butter', code: 'ING-003', name: 'เนยสดแท้', unit: 'กรัม', stockQty: 3000, minStockQty: 600, unitCost: 0.34, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_sugar', code: 'ING-004', name: 'น้ำตาลทรายเบเกอรี่', unit: 'กรัม', stockQty: 4000, minStockQty: 800, unitCost: 0.028, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_egg', code: 'ING-005', name: 'ไข่ไก่เบอร์ 2', unit: 'ฟอง', stockQty: 90, minStockQty: 20, unitCost: 4.5, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_milk', code: 'ING-006', name: 'นมสดจืด', unit: 'มล.', stockQty: 4000, minStockQty: 1000, unitCost: 0.052, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_orange', code: 'ING-007', name: 'น้ำส้มคั้นเข้มข้น', unit: 'มล.', stockQty: 2000, minStockQty: 500, unitCost: 0.14, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_choc', code: 'ING-008', name: 'ดาร์กช็อกโกแลต 70%', unit: 'กรัม', stockQty: 2000, minStockQty: 400, unitCost: 0.42, category: 'วัตถุดิบ', updatedAt: now},
          {id: 'ing_creamcheese', code: 'ING-009', name: 'ครีมชีส', unit: 'กรัม', stockQty: 2000, minStockQty: 500, unitCost: 0.38, category: 'วัตถุดิบ', updatedAt: now},
        ];

        const recipes: Recipe[] = [
          {
            id: 'rec_orange_cake',
            productId: 'prd_orange_cake',
            name: 'สูตรเค้กส้มซิ่งหน้านิ่ม (10 ชิ้น)',
            yieldQty: 10,
            laborCost: 45,
            overheadCost: 25,
            packagingCostPerUnit: 5,
            items: [
              {ingredientId: 'ing_flour_cake', quantity: 250},
              {ingredientId: 'ing_butter', quantity: 180},
              {ingredientId: 'ing_sugar', quantity: 200},
              {ingredientId: 'ing_egg', quantity: 5},
              {ingredientId: 'ing_orange', quantity: 300},
            ],
            notes: 'อบไฟบนล่าง 170°C ประมาณ 30 นาที แล้วราดซอสส้มซิ่ง',
            updatedAt: now,
          },
          {
            id: 'rec_croissant',
            productId: 'prd_croissant',
            name: 'สูตรครัวซองต์เนยสดฝรั่งเศส (12 ชิ้น)',
            yieldQty: 12,
            laborCost: 70,
            overheadCost: 40,
            packagingCostPerUnit: 4,
            items: [
              {ingredientId: 'ing_flour_bread', quantity: 500},
              {ingredientId: 'ing_butter', quantity: 320},
              {ingredientId: 'ing_sugar', quantity: 60},
              {ingredientId: 'ing_milk', quantity: 240},
            ],
            notes: 'รีดพับ 3 ทบ อบ 190°C นาน 18 นาที',
            updatedAt: now,
          },
          {
            id: 'rec_shokupan',
            productId: 'prd_shokupan',
            name: 'สูตรขนมปังนมสดฮอกไกโด (8 ก้อน)',
            yieldQty: 8,
            laborCost: 50,
            overheadCost: 30,
            packagingCostPerUnit: 5,
            items: [
              {ingredientId: 'ing_flour_bread', quantity: 600},
              {ingredientId: 'ing_milk', quantity: 360},
              {ingredientId: 'ing_butter', quantity: 100},
              {ingredientId: 'ing_sugar', quantity: 80},
            ],
            notes: 'พักแป้งให้ขึ้นฟู 2 เท่า อบ 180°C',
            updatedAt: now,
          },
          {
            id: 'rec_brownie',
            productId: 'prd_brownie',
            name: 'สูตรบราวนี่ดาร์กช็อกโกแลต (16 ชิ้น)',
            yieldQty: 16,
            laborCost: 45,
            overheadCost: 25,
            packagingCostPerUnit: 3,
            items: [
              {ingredientId: 'ing_choc', quantity: 350},
              {ingredientId: 'ing_butter', quantity: 200},
              {ingredientId: 'ing_sugar', quantity: 220},
              {ingredientId: 'ing_egg', quantity: 4},
              {ingredientId: 'ing_flour_cake', quantity: 130},
            ],
            notes: 'อบไฟ 175°C ประมาณ 22 นาที หน้าฟิล์มเงาสวย',
            updatedAt: now,
          },
          {
            id: 'rec_cheesecake',
            productId: 'prd_cheesecake',
            name: 'สูตรชีสเค้กหน้าไหม้ (8 ชิ้น)',
            yieldQty: 8,
            laborCost: 55,
            overheadCost: 35,
            packagingCostPerUnit: 6,
            items: [
              {ingredientId: 'ing_creamcheese', quantity: 500},
              {ingredientId: 'ing_sugar', quantity: 150},
              {ingredientId: 'ing_egg', quantity: 4},
              {ingredientId: 'ing_milk', quantity: 250},
              {ingredientId: 'ing_flour_cake', quantity: 30},
            ],
            notes: 'อบไฟแรง 210°C ประมาณ 25 นาที แล้วแช่เย็น 1 คืน',
            updatedAt: now,
          },
        ];

        const productsBase = [
          {id: 'prd_orange_cake', sku: 'SX-001', name: 'เค้กส้มซิ่งหน้านิ่ม', category: 'เค้ก' as ProductCategory, flavorOrVariant: 'หน้านิ่มส้มสด', imageUrl: `${import.meta.env.BASE_URL}src/assets/images/product_orange_cake_1798371775281.jpg`, sellingPrice: 65, stockQty: 18, recipeId: 'rec_orange_cake'},
          {id: 'prd_croissant', sku: 'SX-002', name: 'ครัวซองต์เนยสดฝรั่งเศส', category: 'เค้ก' as ProductCategory, flavorOrVariant: 'เนยสดแท้', imageUrl: `${import.meta.env.BASE_URL}src/assets/images/product_butter_croissant_1798371776606.jpg`, sellingPrice: 75, stockQty: 14, recipeId: 'rec_croissant'},
          {id: 'prd_shokupan', sku: 'SX-003', name: 'ขนมปังนมสดฮอกไกโด', category: 'เค้ก' as ProductCategory, flavorOrVariant: 'นมสดฮอกไกโด', imageUrl: `${import.meta.env.BASE_URL}src/assets/images/product_milk_bread_1798371775932.jpg`, sellingPrice: 95, stockQty: 12, recipeId: 'rec_shokupan'},
          {id: 'prd_brownie', sku: 'SX-004', name: 'บราวนี่ดาร์กช็อกโกแลต', category: 'บราวนี่' as ProductCategory, flavorOrVariant: 'หน้าฟิล์มดาร์กช็อก 70%', imageUrl: `${import.meta.env.BASE_URL}src/assets/images/product_fudge_brownie_1798371777140.jpg`, sellingPrice: 45, stockQty: 20, recipeId: 'rec_brownie'},
          {id: 'prd_cheesecake', sku: 'SX-005', name: 'ชีสเค้กหน้าไหม้', category: 'เค้ก' as ProductCategory, flavorOrVariant: 'ออริจินัลครีมชีส', imageUrl: `${import.meta.env.BASE_URL}src/assets/images/product_basque_cheesecake_1798371778610.jpg`, sellingPrice: 110, stockQty: 10, recipeId: 'rec_cheesecake'},
        ];

        const ingStore = tx.objectStore('ingredients');
        const recStore = tx.objectStore('recipes');
        const prodStore = tx.objectStore('products');
        const movStore = tx.objectStore('stockMovements');

        for (const ing of ingredients) {
          await reqPromise(ingStore.put(ing));
          await reqPromise(
            movStore.put({
              id: newId('mov'),
              targetType: 'ingredient',
              targetId: ing.id,
              targetName: ing.name,
              unit: ing.unit,
              movementType: 'รับเข้า',
              quantityDelta: ing.stockQty,
              balanceAfter: ing.stockQty,
              unitCost: ing.unitCost,
              note: 'นำเข้าชุดวัตถุดิบตั้งต้น',
              date: today,
              createdBy: user.displayName,
              createdAt: now,
            } satisfies StockMovement)
          );
        }

        for (const rec of recipes) {
          await reqPromise(recStore.put(rec));
        }

        for (const pb of productsBase) {
          const rec = recipes.find((r) => r.id === pb.recipeId)!;
          const c = calculateRecipeCost(rec, ingredients);
          const product: Product = {
            id: pb.id,
            sku: pb.sku,
            name: pb.name,
            category: pb.category,
            flavorOrVariant: pb.flavorOrVariant,
            unit: 'ชิ้น',
            useSharedCategoryPrice: false,
            imageUrl: pb.imageUrl,
            sellingPrice: pb.sellingPrice,
            materialCostPerUnit: c.materialPerUnit,
            packagingCostPerUnit: c.packagingPerUnit,
            overheadCostPerUnit: c.overheadPerUnit,
            totalCostPerUnit: c.totalCostPerUnit,
            stockQty: pb.stockQty,
            minStockQty: 5,
            recipeId: pb.recipeId,
            active: true,
            updatedAt: now,
          };
          await reqPromise(prodStore.put(product));
          await reqPromise(
            movStore.put({
              id: newId('mov'),
              targetType: 'product',
              targetId: product.id,
              targetName: product.name,
              unit: 'ชิ้น',
              movementType: 'รับเข้า',
              quantityDelta: product.stockQty,
              balanceAfter: product.stockQty,
              unitCost: product.totalCostPerUnit,
              note: 'นำเข้าชุดสินค้าตั้งต้น',
              date: today,
              createdBy: user.displayName,
              createdAt: now,
            } satisfies StockMovement)
          );
        }

        await markDirtyInTx(tx);
        return readBakeryDataInTx(tx);
      }
    );
  },

  async exportBackup(): Promise<BackupPayloadV2> {
    return runTx(
      [...BAKERY_RW_STORES, 'learningProgress'],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);
        const data = await readBakeryDataInTx(tx);
        const progressRows = (await reqPromise(
          tx.objectStore('learningProgress').getAll()
        )) as Array<LearningProgress & {userId: string}>;

        const learningProgressByUser: Record<string, LearningProgress> = {};
        for (const row of progressRows) {
          const {userId, ...rest} = row;
          learningProgressByUser[userId] = rest;
        }

        const now = new Date().toISOString();
        const metaStore = tx.objectStore('meta');
        const existingMeta = (await reqPromise(metaStore.get('backup_status'))) as
          | BackupMetaRecord
          | undefined;

        await reqPromise(
          metaStore.put({
            key: 'backup_status',
            lastBackupAt: now,
            lastRestoreAt: existingMeta?.lastRestoreAt ?? null,
            lastModifiedAt: existingMeta?.lastModifiedAt ?? null,
            dirtySinceBackup: false,
            lastIntegrityReport: existingMeta?.lastIntegrityReport ?? null,
          } satisfies BackupMetaRecord)
        );

        return {
          app: 'SOM_XING_BAKERY_LOCAL_DB',
          schemaVersion: 3,
          exportedAt: now,
          timezone: 'Asia/Bangkok',
          checksum: computeDataChecksum(data),
          data,
          learningProgressByUser,
        };
      }
    );
  },

  async restoreBackup(rawPayload: unknown): Promise<{
    data: BakeryData;
    integrity: IntegrityReport;
    schemaVersion: number;
  }> {
    const validated = validateBackupPayload(rawPayload);

    return runTx(
      [...BAKERY_RW_STORES, 'learningProgress'],
      'readwrite',
      async (tx) => {
        await requireActiveUserInTx(tx);

        const dataStores = [
          'ingredients',
          'recipes',
          'products',
          'productions',
          'sales',
          'transactions',
          'stockMovements',
          'costHistory',
          'dailyClosings',
        ] as const;

        for (const sName of dataStores) {
          if (tx.objectStoreNames.contains(sName)) {
            await reqPromise(tx.objectStore(sName).clear());
          }
        }

        await reqPromise(
          tx.objectStore('settings').put({
            id: 'store_settings',
            ...validated.data.settings,
          })
        );

        for (const item of validated.data.ingredients) {
          await reqPromise(tx.objectStore('ingredients').put(item));
        }
        for (const item of validated.data.recipes) {
          await reqPromise(tx.objectStore('recipes').put(item));
        }
        for (const item of validated.data.products) {
          await reqPromise(tx.objectStore('products').put(item));
        }
        for (const item of validated.data.productions) {
          await reqPromise(tx.objectStore('productions').put(item));
        }
        for (const item of validated.data.sales) {
          await reqPromise(tx.objectStore('sales').put(item));
        }
        for (const item of validated.data.transactions) {
          await reqPromise(tx.objectStore('transactions').put(item));
        }
        for (const item of validated.data.stockMovements) {
          await reqPromise(tx.objectStore('stockMovements').put(item));
        }
        for (const item of validated.data.costHistory) {
          await reqPromise(tx.objectStore('costHistory').put(item));
        }
        for (const item of validated.data.dailyClosings) {
          await reqPromise(tx.objectStore('dailyClosings').put(item));
        }

        if (validated.learningProgressByUser) {
          const lpStore = tx.objectStore('learningProgress');
          for (const [uid, prog] of Object.entries(validated.learningProgressByUser)) {
            await reqPromise(lpStore.put({...prog, userId: uid}));
          }
        }

        const restoredData = await readBakeryDataInTx(tx);
        const integrity = verifyDataIntegrity(restoredData);
        const now = new Date().toISOString();

        const existingMeta = (await reqPromise(
          tx.objectStore('meta').get('backup_status')
        )) as BackupMetaRecord | undefined;

        await reqPromise(
          tx.objectStore('meta').put({
            key: 'backup_status',
            lastBackupAt: existingMeta?.lastBackupAt ?? null,
            lastRestoreAt: now,
            lastModifiedAt: now,
            dirtySinceBackup: false,
            lastIntegrityReport: integrity,
          } satisfies BackupMetaRecord)
        );

        return {
          data: restoredData,
          integrity,
          schemaVersion: validated.schemaVersion,
        };
      }
    );
  },

  async runIntegrityCheck(): Promise<IntegrityReport> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      await requireActiveUserInTx(tx);
      const data = await readBakeryDataInTx(tx);
      const report = verifyDataIntegrity(data);
      const metaStore = tx.objectStore('meta');
      const existing = (await reqPromise(metaStore.get('backup_status'))) as
        | BackupMetaRecord
        | undefined;
      await reqPromise(
        metaStore.put({
          key: 'backup_status',
          lastBackupAt: existing?.lastBackupAt ?? null,
          lastRestoreAt: existing?.lastRestoreAt ?? null,
          lastModifiedAt: existing?.lastModifiedAt ?? null,
          dirtySinceBackup: existing?.dirtySinceBackup ?? false,
          lastIntegrityReport: report,
        } satisfies BackupMetaRecord)
      );
      return report;
    });
  },

  async getStorageAndBackupStatus(): Promise<StorageBackupStatus> {
    let usageBytes: number | null = null;
    let quotaBytes: number | null = null;
    let persisted: boolean | null = null;

    if (typeof navigator !== 'undefined' && navigator.storage) {
      try {
        if (typeof navigator.storage.estimate === 'function') {
          const est = await navigator.storage.estimate();
          usageBytes = typeof est.usage === 'number' ? est.usage : null;
          quotaBytes = typeof est.quota === 'number' ? est.quota : null;
        }
        if (typeof navigator.storage.persisted === 'function') {
          persisted = await navigator.storage.persisted();
        }
      } catch {
        // StorageManager optional on some environments
      }
    }

    return runTx(BAKERY_RW_STORES, 'readonly', async (tx) => {
      await requireActiveUserInTx(tx);
      const data = await readBakeryDataInTx(tx);
      const meta = (await reqPromise(tx.objectStore('meta').get('backup_status'))) as
        | BackupMetaRecord
        | undefined;

      const hasAnyData =
        data.products.length > 0 ||
        data.ingredients.length > 0 ||
        data.sales.length > 0 ||
        data.transactions.length > 0;

      return {
        usageBytes,
        quotaBytes,
        persisted,
        lastBackupAt: meta?.lastBackupAt ?? null,
        lastRestoreAt: meta?.lastRestoreAt ?? null,
        lastModifiedAt: meta?.lastModifiedAt ?? null,
        dirtySinceBackup: meta ? meta.dirtySinceBackup : hasAnyData,
        lastIntegrityReport: meta?.lastIntegrityReport ?? null,
        counts: {
          ingredients: data.ingredients.length,
          recipes: data.recipes.length,
          products: data.products.length,
          productions: data.productions.length,
          sales: data.sales.length,
          transactions: data.transactions.length,
          stockMovements: data.stockMovements.length,
        },
      };
    });
  },

  async requestPersistentStorage(): Promise<boolean> {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      return navigator.storage.persist();
    }
    return false;
  },

  async resetAllLocalData(): Promise<BakeryData> {
    return runTx(BAKERY_RW_STORES, 'readwrite', async (tx) => {
      await requireActiveUserInTx(tx);

      const toClear = [
        'settings',
        'ingredients',
        'recipes',
        'products',
        'productions',
        'sales',
        'transactions',
        'stockMovements',
        'costHistory',
        'dailyClosings',
        'processedRequestIds',
      ] as const;

      for (const sName of toClear) {
        if (tx.objectStoreNames.contains(sName)) {
          await reqPromise(tx.objectStore(sName).clear());
        }
      }

      await reqPromise(
        tx.objectStore('settings').put({
          id: 'store_settings',
          ...getDefaultSettings(),
        })
      );

      await reqPromise(
        tx.objectStore('meta').put({
          key: 'backup_status',
          lastBackupAt: null,
          lastRestoreAt: null,
          lastModifiedAt: new Date().toISOString(),
          dirtySinceBackup: false,
          lastIntegrityReport: null,
        } satisfies BackupMetaRecord)
      );

      return readBakeryDataInTx(tx);
    });
  },

  async getLearningProgress(): Promise<{progress: LearningProgress | null}> {
    return runTx(['users', 'sessions', 'meta', 'learningProgress'], 'readonly', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const row = (await reqPromise(
        tx.objectStore('learningProgress').get(user.id)
      )) as (LearningProgress & {userId?: string}) | undefined;
      if (!row) return {progress: null};
      const {userId: _uid, ...rest} = row;
      return {progress: rest};
    });
  },

  async saveLearningProgress(
    progress: LearningProgress
  ): Promise<{progress: LearningProgress}> {
    return runTx(['users', 'sessions', 'meta', 'learningProgress'], 'readwrite', async (tx) => {
      const user = await requireActiveUserInTx(tx);
      const saved: LearningProgress = {
        ...progress,
        updatedAt: new Date().toISOString(),
      };
      await reqPromise(tx.objectStore('learningProgress').put({...saved, userId: user.id}));
      return {progress: saved};
    });
  },
};
