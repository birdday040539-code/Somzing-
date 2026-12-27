import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import {createServer as createViteServer} from 'vite';
import type {
  AuthUser,
  BakeryData,
  ExpenseCategory,
  IncomeCategory,
  Ingredient,
  LearningProgress,
  LedgerTransaction,
  PaymentChannel,
  Product,
  ProductionBatch,
  Recipe,
  SaleItem,
  SaleRecord,
  StockMovement,
  StoreSettings,
} from './src/types/bakery.ts';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PAYMENT_CHANNELS,
} from './src/types/bakery.ts';
import {
  calculateRecipeCost,
  isInventoryPurchaseCategory,
  round2,
} from './src/utils/accounting.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'somxing_db.json');
const PORT = Number(process.env.PORT) || 3000;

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

interface DatabaseFile {
  users: StoredUser[];
  sessions: SessionRecord[];
  processedRequestIds: string[];
  learningProgressByUser?: Record<string, LearningProgress>;
  data: BakeryData;
}

function getDefaultData(): BakeryData {
  return {
    settings: {
      storeName: 'ส้มซิ่ง เบเกอรี่ (SOM XING BAKERY)',
      logoUrl: '',
      phone: '',
      address: '',
      openingCashBalance: 0,
      taxId: '',
    },
    ingredients: [],
    recipes: [],
    products: [],
    productions: [],
    sales: [],
    transactions: [],
    stockMovements: [],
    costHistory: [],
    dailyClosings: [],
  };
}

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, {recursive: true});
  }
}

function loadDatabase(): DatabaseFile {
  ensureDataDir();
  if (!fs.existsSync(DB_FILE)) {
    const initial: DatabaseFile = {
      users: [],
      sessions: [],
      processedRequestIds: [],
      data: getDefaultData(),
    };
    saveDatabase(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<DatabaseFile>;
    const def = getDefaultData();
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      processedRequestIds: Array.isArray(parsed.processedRequestIds)
        ? parsed.processedRequestIds.slice(-500)
        : [],
      learningProgressByUser:
        parsed.learningProgressByUser && typeof parsed.learningProgressByUser === 'object'
          ? parsed.learningProgressByUser
          : {},
      data: {
        settings: {...def.settings, ...(parsed.data?.settings ?? {})},
        ingredients: Array.isArray(parsed.data?.ingredients) ? parsed.data.ingredients : [],
        recipes: Array.isArray(parsed.data?.recipes) ? parsed.data.recipes : [],
        products: Array.isArray(parsed.data?.products) ? parsed.data.products : [],
        productions: Array.isArray(parsed.data?.productions) ? parsed.data.productions : [],
        sales: Array.isArray(parsed.data?.sales) ? parsed.data.sales : [],
        transactions: Array.isArray(parsed.data?.transactions) ? parsed.data.transactions : [],
        stockMovements: Array.isArray(parsed.data?.stockMovements) ? parsed.data.stockMovements : [],
        costHistory: Array.isArray(parsed.data?.costHistory) ? parsed.data.costHistory : [],
        dailyClosings: Array.isArray(parsed.data?.dailyClosings) ? parsed.data.dailyClosings : [],
      },
    };
  } catch (err) {
    console.error('Failed to load DB file, initializing fresh store:', err);
    const fresh: DatabaseFile = {
      users: [],
      sessions: [],
      processedRequestIds: [],
      data: getDefaultData(),
    };
    saveDatabase(fresh);
    return fresh;
  }
}

function saveDatabase(dbState: DatabaseFile): void {
  ensureDataDir();
  if (dbState.processedRequestIds.length > 500) {
    dbState.processedRequestIds = dbState.processedRequestIds.slice(-500);
  }
  const nowMs = Date.now();
  dbState.sessions = dbState.sessions.filter((s) => s.expiresAt > nowMs);
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(dbState, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
}

let dbState: DatabaseFile = loadDatabase();

function hashPassword(password: string, salt?: string): {hash: string; salt: string} {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return {hash: derived, salt: actualSalt};
}

function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

function toPublicUser(u: StoredUser): AuthUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
  };
}

function getSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((c) => c.trim());
    for (const c of cookies) {
      if (c.startsWith('somxing_token=')) {
        return decodeURIComponent(c.slice('somxing_token='.length));
      }
    }
  }
  return null;
}

interface AuthedRequest extends Request {
  currentUser?: StoredUser;
}

function getAuthenticatedUser(req: Request): StoredUser | null {
  const token = getSessionToken(req);
  if (!token) return null;
  const nowMs = Date.now();
  const session = dbState.sessions.find((s) => s.token === token && s.expiresAt > nowMs);
  if (!session) return null;
  const user = dbState.users.find((u) => u.id === session.userId);
  return user ?? null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = getAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({error: 'กรุณาเข้าสู่ระบบก่อนทำรายการ'});
    return;
  }
  req.currentUser = user;
  next();
}

function checkAndRecordIdempotency(clientRequestId: unknown): boolean {
  if (typeof clientRequestId !== 'string' || !clientRequestId.trim()) {
    return true; // No clientRequestId supplied -> allow
  }
  if (dbState.processedRequestIds.includes(clientRequestId)) {
    return false; // Duplicate!
  }
  dbState.processedRequestIds.push(clientRequestId);
  return true;
}

function syncProductCostFromRecipe(recipe: Recipe): void {
  if (!recipe.productId) return;
  const product = dbState.data.products.find((p) => p.id === recipe.productId);
  if (!product) return;
  const costs = calculateRecipeCost(recipe, dbState.data.ingredients);
  product.recipeId = recipe.id;
  product.materialCostPerUnit = costs.materialPerUnit;
  product.packagingCostPerUnit = costs.packagingPerUnit;
  product.overheadCostPerUnit = costs.overheadPerUnit;
  product.totalCostPerUnit = costs.totalCostPerUnit;
  product.updatedAt = new Date().toISOString();
}

function syncAllProductsFromRecipes(): void {
  for (const recipe of dbState.data.recipes) {
    syncProductCostFromRecipe(recipe);
  }
}

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function newId(prefix: string): string {
  return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie('somxing_token', token, {
    httpOnly: true,
    sameSite: isProd ? 'none' : 'lax',
    secure: isProd,
    maxAge: 30 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({limit: '10mb'}));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ok: true, app: 'SOM XING BAKERY'});
  });

  // Auth routes
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const user = getAuthenticatedUser(req);
    res.json({
      user: user ? toPublicUser(user) : null,
      hasUsers: dbState.users.length > 0,
    });
  });

  app.post('/api/auth/register', (req: Request, res: Response) => {
    const {username, password, displayName} = req.body as {
      username?: string;
      password?: string;
      displayName?: string;
    };
    const cleanUsername = String(username ?? '').trim().toLowerCase();
    const cleanName = String(displayName ?? '').trim();
    const rawPass = String(password ?? '');

    if (cleanUsername.length < 3) {
      res.status(400).json({error: 'ชื่อผู้ใช้ต้องมีอย่างน้อย 3 ตัวอักษร'});
      return;
    }
    if (!/^[a-z0-9_.-]+$/.test(cleanUsername)) {
      res.status(400).json({error: 'ชื่อผู้ใช้ใช้ได้เฉพาะตัวอักษรภาษาอังกฤษ ตัวเลข และ _ . -'});
      return;
    }
    if (rawPass.length < 4) {
      res.status(400).json({error: 'รหัสผ่านต้องมีอย่างน้อย 4 ตัวอักษร'});
      return;
    }
    if (!cleanName) {
      res.status(400).json({error: 'กรุณาระบุชื่อ-นามสกุล หรือชื่อผู้ใช้งาน'});
      return;
    }
    if (dbState.users.some((u) => u.username === cleanUsername)) {
      res.status(409).json({error: 'ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว'});
      return;
    }

    const {hash, salt} = hashPassword(rawPass);
    const newUser: StoredUser = {
      id: newId('usr'),
      username: cleanUsername,
      displayName: cleanName,
      role: dbState.users.length === 0 ? 'owner' : 'staff',
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: new Date().toISOString(),
    };
    dbState.users.push(newUser);

    const token = crypto.randomBytes(32).toString('hex');
    dbState.sessions.push({
      token,
      userId: newUser.id,
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
    });
    saveDatabase(dbState);
    setSessionCookie(res, token);
    res.status(201).json({user: toPublicUser(newUser), token});
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    const {username, password} = req.body as {username?: string; password?: string};
    const cleanUsername = String(username ?? '').trim().toLowerCase();
    const rawPass = String(password ?? '');

    const user = dbState.users.find((u) => u.username === cleanUsername);
    if (!user || !verifyPassword(rawPass, user.passwordHash, user.passwordSalt)) {
      res.status(401).json({error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'});
      return;
    }

    const token = crypto.randomBytes(32).toString('hex');
    dbState.sessions.push({
      token,
      userId: user.id,
      createdAt: new Date().toISOString(),
      expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000,
    });
    saveDatabase(dbState);
    setSessionCookie(res, token);
    res.json({user: toPublicUser(user), token});
  });

  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const token = getSessionToken(req);
    if (token) {
      dbState.sessions = dbState.sessions.filter((s) => s.token !== token);
      saveDatabase(dbState);
    }
    res.clearCookie('somxing_token', {path: '/'});
    res.json({ok: true});
  });

  // Get full store data
  app.get('/api/data', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json(dbState.data);
  });

  // Update Store Settings
  app.put('/api/settings', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as Partial<StoreSettings>;
    const storeName = String(body.storeName ?? dbState.data.settings.storeName).trim();
    const openingCashBalance = Number(body.openingCashBalance ?? dbState.data.settings.openingCashBalance);
    if (!storeName) {
      res.status(400).json({error: 'กรุณาระบุชื่อร้าน'});
      return;
    }
    if (Number.isNaN(openingCashBalance) || openingCashBalance < 0) {
      res.status(400).json({error: 'เงินสดต้นงวดต้องไม่ติดลบ'});
      return;
    }
    dbState.data.settings = {
      ...dbState.data.settings,
      storeName,
      logoUrl:
        body.logoUrl !== undefined
          ? String(body.logoUrl).trim()
          : dbState.data.settings.logoUrl || '',
      phone: String(body.phone ?? dbState.data.settings.phone).trim(),
      address: String(body.address ?? dbState.data.settings.address).trim(),
      openingCashBalance: round2(openingCashBalance),
      taxId: String(body.taxId ?? dbState.data.settings.taxId ?? '').trim(),
    };
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Ingredients CRUD + Stock Movement
  app.post('/api/ingredients', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as Partial<Ingredient> & {clientRequestId?: string};
    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'ตรวจพบการส่งข้อมูลซ้ำ กรุณารอสักครู่'});
      return;
    }
    const name = String(body.name ?? '').trim();
    const code = String(body.code ?? '').trim().toUpperCase();
    const unit = String(body.unit ?? '').trim();
    const stockQty = Number(body.stockQty ?? 0);
    const minStockQty = Number(body.minStockQty ?? 0);
    const unitCost = Number(body.unitCost ?? 0);
    const category = body.category === 'บรรจุภัณฑ์' ? 'บรรจุภัณฑ์' : 'วัตถุดิบ';

    if (!name || !unit) {
      res.status(400).json({error: 'กรุณาระบุชื่อวัตถุดิบและหน่วยนับ'});
      return;
    }
    if (stockQty < 0 || minStockQty < 0 || unitCost < 0) {
      res.status(400).json({error: 'จำนวนสต็อกและต้นทุนต่อหน่วยต้องไม่ติดลบ'});
      return;
    }
    if (dbState.data.ingredients.some((i) => i.name.toLowerCase() === name.toLowerCase())) {
      res.status(409).json({error: `มีวัตถุดิบชื่อ "${name}" อยู่ในระบบแล้ว`});
      return;
    }
    const finalCode = code || `ING-${String(dbState.data.ingredients.length + 1).padStart(3, '0')}`;
    if (dbState.data.ingredients.some((i) => i.code.toLowerCase() === finalCode.toLowerCase())) {
      res.status(409).json({error: `รหัสวัตถุดิบ "${finalCode}" ซ้ำในระบบ`});
      return;
    }

    const now = new Date().toISOString();
    const ing: Ingredient = {
      id: newId('ing'),
      code: finalCode,
      name,
      unit,
      stockQty: round2(stockQty),
      minStockQty: round2(minStockQty),
      unitCost: round2(unitCost),
      category,
      updatedAt: now,
    };
    dbState.data.ingredients.push(ing);

    if (ing.stockQty > 0) {
      dbState.data.stockMovements.unshift({
        id: newId('mov'),
        targetType: 'ingredient',
        targetId: ing.id,
        targetName: ing.name,
        unit: ing.unit,
        movementType: 'รับเข้า',
        quantityDelta: ing.stockQty,
        balanceAfter: ing.stockQty,
        unitCost: ing.unitCost,
        note: 'ยอดยกมาตั้งต้น',
        date: todayISO(),
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }

    saveDatabase(dbState);
    res.status(201).json(dbState.data);
  });

  app.put('/api/ingredients/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const ing = dbState.data.ingredients.find((i) => i.id === req.params.id);
    if (!ing) {
      res.status(404).json({error: 'ไม่พบวัตถุดิบที่ต้องการแก้ไข'});
      return;
    }
    const body = req.body as Partial<Ingredient>;
    const name = String(body.name ?? ing.name).trim();
    const code = String(body.code ?? ing.code).trim().toUpperCase();
    const unit = String(body.unit ?? ing.unit).trim();
    const minStockQty = Number(body.minStockQty ?? ing.minStockQty);
    const unitCost = Number(body.unitCost ?? ing.unitCost);
    const category = body.category === 'บรรจุภัณฑ์' ? 'บรรจุภัณฑ์' : 'วัตถุดิบ';

    if (!name || !unit) {
      res.status(400).json({error: 'กรุณาระบุชื่อวัตถุดิบและหน่วยนับ'});
      return;
    }
    if (minStockQty < 0 || unitCost < 0) {
      res.status(400).json({error: 'จุดแจ้งเตือนและต้นทุนต่อหน่วยต้องไม่ติดลบ'});
      return;
    }
    if (dbState.data.ingredients.some((i) => i.id !== ing.id && i.code.toLowerCase() === code.toLowerCase())) {
      res.status(409).json({error: `รหัสวัตถุดิบ "${code}" ซ้ำกับรายการอื่น`});
      return;
    }

    ing.name = name;
    ing.code = code;
    ing.unit = unit;
    ing.minStockQty = round2(minStockQty);
    ing.unitCost = round2(unitCost);
    ing.category = category;
    ing.updatedAt = new Date().toISOString();

    // Auto-recalculate all recipes & linked products when raw material price changes!
    syncAllProductsFromRecipes();
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  app.delete('/api/ingredients/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = req.params.id;
    const usedInRecipe = dbState.data.recipes.find((r) =>
      r.items.some((item) => item.ingredientId === id)
    );
    if (usedInRecipe) {
      res.status(400).json({
        error: `ไม่สามารถลบได้ เนื่องจากวัตถุดิบนี้ถูกใช้งานในสูตร "${usedInRecipe.name}"`,
      });
      return;
    }
    const before = dbState.data.ingredients.length;
    dbState.data.ingredients = dbState.data.ingredients.filter((i) => i.id !== id);
    if (dbState.data.ingredients.length === before) {
      res.status(404).json({error: 'ไม่พบวัตถุดิบ'});
      return;
    }
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  app.post('/api/ingredients/:id/stock', requireAuth, (req: AuthedRequest, res: Response) => {
    const ing = dbState.data.ingredients.find((i) => i.id === req.params.id);
    if (!ing) {
      res.status(404).json({error: 'ไม่พบวัตถุดิบ'});
      return;
    }
    const body = req.body as {
      action: 'in' | 'out' | 'adjust';
      quantity: number;
      unitCost?: number;
      totalAmount?: number;
      date?: string;
      note?: string;
      recordExpense?: boolean;
      paymentChannel?: PaymentChannel;
      clientRequestId?: string;
    };

    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการนี้ถูกบันทึกไปแล้ว'});
      return;
    }

    const qty = Number(body.quantity);
    const txDate = String(body.date || todayISO());
    if (Number.isNaN(qty) || qty <= 0) {
      res.status(400).json({error: 'จำนวนต้องมากกว่า 0'});
      return;
    }

    const now = new Date().toISOString();
    let delta = qty;
    let movementType: StockMovement['movementType'] = 'รับเข้า';

    if (body.action === 'in') {
      delta = qty;
      movementType = 'รับเข้า';
      if (typeof body.unitCost === 'number' && body.unitCost >= 0) {
        ing.unitCost = round2(body.unitCost);
        syncAllProductsFromRecipes();
      }
      ing.stockQty = round2(ing.stockQty + delta);

      if (body.recordExpense) {
        const expenseAmount =
          typeof body.totalAmount === 'number' && body.totalAmount > 0
            ? round2(body.totalAmount)
            : round2(qty * ing.unitCost);
        const channel: PaymentChannel = PAYMENT_CHANNELS.includes(body.paymentChannel as PaymentChannel)
          ? (body.paymentChannel as PaymentChannel)
          : 'เงินสด';
        const category: ExpenseCategory =
          ing.category === 'บรรจุภัณฑ์' ? 'ค่าบรรจุภัณฑ์' : 'ซื้อวัตถุดิบ';
        const tx: LedgerTransaction = {
          id: newId('tx'),
          type: 'expense',
          date: txDate,
          category,
          description: body.note?.trim()
            ? `${body.note.trim()} (${ing.name} ${qty} ${ing.unit})`
            : `ซื้อ${ing.name} จำนวน ${qty} ${ing.unit}`,
          amount: expenseAmount,
          paymentChannel: channel,
          linkedIngredientId: ing.id,
          isInventoryPurchase: true,
          createdBy: req.currentUser!.displayName,
          createdAt: now,
        };
        dbState.data.transactions.unshift(tx);
      }
    } else if (body.action === 'out') {
      if (ing.stockQty < qty) {
        res.status(400).json({
          error: `สต็อก "${ing.name}" คงเหลือไม่เพียงพอ (เหลือ ${ing.stockQty} ${ing.unit})`,
        });
        return;
      }
      delta = -qty;
      movementType = 'เบิกผลิต';
      ing.stockQty = round2(ing.stockQty - qty);
    } else {
      // adjust to exact quantity
      delta = round2(qty - ing.stockQty);
      movementType = 'ปรับปรุงยอด';
      ing.stockQty = round2(qty);
    }

    ing.updatedAt = now;
    dbState.data.stockMovements.unshift({
      id: newId('mov'),
      targetType: 'ingredient',
      targetId: ing.id,
      targetName: ing.name,
      unit: ing.unit,
      movementType,
      quantityDelta: round2(delta),
      balanceAfter: ing.stockQty,
      unitCost: ing.unitCost,
      note: String(body.note ?? (body.action === 'in' ? 'รับเข้าคลังวัตถุดิบ' : 'เบิกใช้วัตถุดิบ')).trim(),
      date: txDate,
      createdBy: req.currentUser!.displayName,
      createdAt: now,
    });

    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Recipes CRUD
  app.post('/api/recipes', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as Partial<Recipe> & {clientRequestId?: string};
    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการนี้ถูกบันทึกไปแล้ว'});
      return;
    }
    const name = String(body.name ?? '').trim();
    const yieldQty = Number(body.yieldQty ?? 1);
    const laborCost = Number(body.laborCost ?? 0);
    const overheadCost = Number(body.overheadCost ?? 0);
    const packagingCostPerUnit = Number(body.packagingCostPerUnit ?? 0);
    const items = Array.isArray(body.items) ? body.items : [];

    if (!name) {
      res.status(400).json({error: 'กรุณาระบุชื่อสูตรขนม'});
      return;
    }
    if (yieldQty <= 0 || laborCost < 0 || overheadCost < 0 || packagingCostPerUnit < 0) {
      res.status(400).json({error: 'จำนวนที่ได้ต่อรอบต้องมากกว่า 0 และต้นทุนต้องไม่ติดลบ'});
      return;
    }
    if (items.length === 0) {
      res.status(400).json({error: 'กรุณาเพิ่มวัตถุดิบในสูตรอย่างน้อย 1 รายการ'});
      return;
    }

    const cleanItems = items
      .filter((i) => i.ingredientId && Number(i.quantity) > 0)
      .map((i) => ({ingredientId: i.ingredientId, quantity: round2(Number(i.quantity))}));
    if (cleanItems.length === 0) {
      res.status(400).json({error: 'ปริมาณวัตถุดิบในสูตรต้องมากกว่า 0'});
      return;
    }

    const recipe: Recipe = {
      id: newId('rec'),
      productId: body.productId || undefined,
      name,
      yieldQty: round2(yieldQty),
      laborCost: round2(laborCost),
      overheadCost: round2(overheadCost),
      packagingCostPerUnit: round2(packagingCostPerUnit),
      items: cleanItems,
      notes: String(body.notes ?? '').trim(),
      updatedAt: new Date().toISOString(),
    };

    dbState.data.recipes.push(recipe);
    syncProductCostFromRecipe(recipe);
    saveDatabase(dbState);
    res.status(201).json(dbState.data);
  });

  app.put('/api/recipes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const recipe = dbState.data.recipes.find((r) => r.id === req.params.id);
    if (!recipe) {
      res.status(404).json({error: 'ไม่พบสูตรขนม'});
      return;
    }
    const body = req.body as Partial<Recipe>;
    const name = String(body.name ?? recipe.name).trim();
    const yieldQty = Number(body.yieldQty ?? recipe.yieldQty);
    const laborCost = Number(body.laborCost ?? recipe.laborCost);
    const overheadCost = Number(body.overheadCost ?? recipe.overheadCost);
    const packagingCostPerUnit = Number(body.packagingCostPerUnit ?? recipe.packagingCostPerUnit);
    const items = Array.isArray(body.items) ? body.items : recipe.items;

    if (!name || yieldQty <= 0 || laborCost < 0 || overheadCost < 0 || packagingCostPerUnit < 0) {
      res.status(400).json({error: 'ข้อมูลสูตรไม่ถูกต้อง กรุณาตรวจสอบตัวเลขและชื่อสูตร'});
      return;
    }

    const prevProductId = recipe.productId;
    recipe.name = name;
    recipe.productId = body.productId || undefined;
    recipe.yieldQty = round2(yieldQty);
    recipe.laborCost = round2(laborCost);
    recipe.overheadCost = round2(overheadCost);
    recipe.packagingCostPerUnit = round2(packagingCostPerUnit);
    recipe.items = items
      .filter((i) => i.ingredientId && Number(i.quantity) > 0)
      .map((i) => ({ingredientId: i.ingredientId, quantity: round2(Number(i.quantity))}));
    recipe.notes = String(body.notes ?? recipe.notes ?? '').trim();
    recipe.updatedAt = new Date().toISOString();

    if (prevProductId && prevProductId !== recipe.productId) {
      const oldProd = dbState.data.products.find((p) => p.id === prevProductId);
      if (oldProd && oldProd.recipeId === recipe.id) {
        oldProd.recipeId = undefined;
      }
    }

    syncProductCostFromRecipe(recipe);
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  app.delete('/api/recipes/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = req.params.id;
    const before = dbState.data.recipes.length;
    dbState.data.recipes = dbState.data.recipes.filter((r) => r.id !== id);
    if (dbState.data.recipes.length === before) {
      res.status(404).json({error: 'ไม่พบสูตรขนม'});
      return;
    }
    for (const p of dbState.data.products) {
      if (p.recipeId === id) {
        p.recipeId = undefined;
      }
    }
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Products CRUD + Spoilage
  app.post('/api/products', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as Partial<Product> & {clientRequestId?: string};
    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการนี้ถูกบันทึกไปแล้ว'});
      return;
    }
    const name = String(body.name ?? '').trim();
    const sku = String(body.sku ?? '').trim().toUpperCase();
    const sellingPrice = Number(body.sellingPrice ?? 0);
    const materialCostPerUnit = Number(body.materialCostPerUnit ?? 0);
    const packagingCostPerUnit = Number(body.packagingCostPerUnit ?? 0);
    const overheadCostPerUnit = Number(body.overheadCostPerUnit ?? 0);
    const stockQty = Number(body.stockQty ?? 0);
    const minStockQty = Number(body.minStockQty ?? 5);

    if (!name) {
      res.status(400).json({error: 'กรุณาระบุชื่อสินค้า'});
      return;
    }
    if (sellingPrice < 0 || materialCostPerUnit < 0 || packagingCostPerUnit < 0 || overheadCostPerUnit < 0 || stockQty < 0) {
      res.status(400).json({error: 'ราคาขาย ต้นทุน และสต็อกต้องไม่ติดลบ'});
      return;
    }
    const finalSku = sku || `SX-${String(dbState.data.products.length + 1).padStart(3, '0')}`;
    if (dbState.data.products.some((p) => p.sku.toLowerCase() === finalSku.toLowerCase())) {
      res.status(409).json({error: `รหัสสินค้า "${finalSku}" มีอยู่ในระบบแล้ว`});
      return;
    }

    const now = new Date().toISOString();
    const totalCostPerUnit = round2(materialCostPerUnit + packagingCostPerUnit + overheadCostPerUnit);
    const product: Product = {
      id: newId('prd'),
      sku: finalSku,
      name,
      imageUrl: String(body.imageUrl ?? '').trim(),
      sellingPrice: round2(sellingPrice),
      materialCostPerUnit: round2(materialCostPerUnit),
      packagingCostPerUnit: round2(packagingCostPerUnit),
      overheadCostPerUnit: round2(overheadCostPerUnit),
      totalCostPerUnit,
      stockQty: round2(stockQty),
      minStockQty: round2(minStockQty),
      recipeId: body.recipeId || undefined,
      active: body.active !== false,
      updatedAt: now,
    };

    dbState.data.products.push(product);
    if (product.recipeId) {
      const rec = dbState.data.recipes.find((r) => r.id === product.recipeId);
      if (rec) {
        rec.productId = product.id;
        syncProductCostFromRecipe(rec);
      }
    }
    if (product.stockQty > 0) {
      dbState.data.stockMovements.unshift({
        id: newId('mov'),
        targetType: 'product',
        targetId: product.id,
        targetName: product.name,
        unit: 'ชิ้น',
        movementType: 'รับเข้า',
        quantityDelta: product.stockQty,
        balanceAfter: product.stockQty,
        unitCost: product.totalCostPerUnit,
        note: 'สต็อกสินค้าตั้งต้น',
        date: todayISO(),
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }

    saveDatabase(dbState);
    res.status(201).json(dbState.data);
  });

  app.put('/api/products/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const product = dbState.data.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({error: 'ไม่พบสินค้า'});
      return;
    }
    const body = req.body as Partial<Product>;
    const name = String(body.name ?? product.name).trim();
    const sku = String(body.sku ?? product.sku).trim().toUpperCase();
    const sellingPrice = Number(body.sellingPrice ?? product.sellingPrice);
    const materialCostPerUnit = Number(body.materialCostPerUnit ?? product.materialCostPerUnit);
    const packagingCostPerUnit = Number(body.packagingCostPerUnit ?? product.packagingCostPerUnit);
    const overheadCostPerUnit = Number(body.overheadCostPerUnit ?? product.overheadCostPerUnit);
    const minStockQty = Number(body.minStockQty ?? product.minStockQty);

    if (!name || !sku) {
      res.status(400).json({error: 'กรุณาระบุชื่อสินค้าและรหัสสินค้า'});
      return;
    }
    if (sellingPrice < 0 || materialCostPerUnit < 0 || packagingCostPerUnit < 0 || overheadCostPerUnit < 0) {
      res.status(400).json({error: 'ราคาและต้นทุนต้องไม่ติดลบ'});
      return;
    }
    if (dbState.data.products.some((p) => p.id !== product.id && p.sku.toLowerCase() === sku.toLowerCase())) {
      res.status(409).json({error: `รหัสสินค้า "${sku}" ซ้ำกับสินค้าอื่น`});
      return;
    }

    product.name = name;
    product.sku = sku;
    product.imageUrl = body.imageUrl !== undefined ? String(body.imageUrl).trim() : product.imageUrl;
    product.sellingPrice = round2(sellingPrice);
    product.materialCostPerUnit = round2(materialCostPerUnit);
    product.packagingCostPerUnit = round2(packagingCostPerUnit);
    product.overheadCostPerUnit = round2(overheadCostPerUnit);
    product.totalCostPerUnit = round2(materialCostPerUnit + packagingCostPerUnit + overheadCostPerUnit);
    product.minStockQty = round2(minStockQty);
    product.active = body.active !== undefined ? Boolean(body.active) : product.active;
    product.recipeId = body.recipeId !== undefined ? body.recipeId || undefined : product.recipeId;
    product.updatedAt = new Date().toISOString();

    if (product.recipeId) {
      const rec = dbState.data.recipes.find((r) => r.id === product.recipeId);
      if (rec) {
        rec.productId = product.id;
        syncProductCostFromRecipe(rec);
      }
    }

    saveDatabase(dbState);
    res.json(dbState.data);
  });

  app.delete('/api/products/:id', requireAuth, (req: AuthedRequest, res: Response) => {
    const id = req.params.id;
    const usedInSales = dbState.data.sales.some((s) =>
      s.items.some((i) => i.productId === id)
    );
    const usedInProd = dbState.data.productions.some((p) => p.productId === id);
    if (usedInSales || usedInProd) {
      res.status(400).json({
        error: 'ไม่สามารถลบสินค้าที่มีประวัติการผลิตหรือการขายแล้วได้ (สามารถปิดการขายชั่วคราวแทนได้)',
      });
      return;
    }
    const before = dbState.data.products.length;
    dbState.data.products = dbState.data.products.filter((p) => p.id !== id);
    if (dbState.data.products.length === before) {
      res.status(404).json({error: 'ไม่พบสินค้า'});
      return;
    }
    for (const r of dbState.data.recipes) {
      if (r.productId === id) r.productId = undefined;
    }
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Record finished goods spoilage / expiration
  app.post('/api/products/:id/spoilage', requireAuth, (req: AuthedRequest, res: Response) => {
    const product = dbState.data.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({error: 'ไม่พบสินค้า'});
      return;
    }
    const body = req.body as {
      quantity: number;
      date?: string;
      note?: string;
      clientRequestId?: string;
    };
    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการนี้ถูกบันทึกไปแล้ว'});
      return;
    }
    const qty = Number(body.quantity);
    if (Number.isNaN(qty) || qty <= 0) {
      res.status(400).json({error: 'จำนวนสินค้าเสีย/หมดอายุต้องมากกว่า 0'});
      return;
    }
    if (product.stockQty < qty) {
      res.status(400).json({
        error: `จำนวนคงเหลือของ "${product.name}" ไม่เพียงพอ (คงเหลือ ${product.stockQty} ชิ้น)`,
      });
      return;
    }

    const now = new Date().toISOString();
    product.stockQty = round2(product.stockQty - qty);
    product.updatedAt = now;

    dbState.data.stockMovements.unshift({
      id: newId('mov'),
      targetType: 'product',
      targetId: product.id,
      targetName: product.name,
      unit: 'ชิ้น',
      movementType: 'หมดอายุ/เสีย',
      quantityDelta: -round2(qty),
      balanceAfter: product.stockQty,
      unitCost: product.totalCostPerUnit,
      note: String(body.note ?? 'ตัดสต็อกสินค้าหมดอายุ/ชำรุด').trim(),
      date: String(body.date || todayISO()),
      createdBy: req.currentUser!.displayName,
      createdAt: now,
    });

    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Production Batch Recording (cuts ingredients by recipe, adds goodQty to product stock)
  app.post('/api/productions', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      date?: string;
      productId?: string;
      recipeId?: string;
      producedQty?: number;
      damagedQty?: number;
      lotNumber?: string;
      note?: string;
      allowNegativeIngredients?: boolean;
      clientRequestId?: string;
    };
    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการผลิตนี้ถูกบันทึกไปแล้ว'});
      return;
    }

    const product = dbState.data.products.find((p) => p.id === body.productId);
    if (!product) {
      res.status(400).json({error: 'กรุณาเลือกสินค้าที่ผลิต'});
      return;
    }

    const producedQty = Number(body.producedQty ?? 0);
    const damagedQty = Number(body.damagedQty ?? 0);
    const prodDate = String(body.date || todayISO());

    if (Number.isNaN(producedQty) || producedQty <= 0) {
      res.status(400).json({error: 'จำนวนที่ผลิตต้องมากกว่า 0'});
      return;
    }
    if (Number.isNaN(damagedQty) || damagedQty < 0 || damagedQty > producedQty) {
      res.status(400).json({error: 'จำนวนที่เสียต้องอยู่ระหว่าง 0 ถึงจำนวนที่ผลิตทั้งหมด'});
      return;
    }

    const goodQty = round2(producedQty - damagedQty);
    const recipe =
      dbState.data.recipes.find((r) => r.id === (body.recipeId || product.recipeId)) ??
      dbState.data.recipes.find((r) => r.productId === product.id);

    const lotNumber =
      String(body.lotNumber ?? '').trim() ||
      `LOT-${prodDate.replace(/-/g, '')}-${String(dbState.data.productions.length + 1).padStart(3, '0')}`;

    const now = new Date().toISOString();

    // Check ingredient stock first if recipe exists
    const deductions: Array<{ing: Ingredient; needQty: number}> = [];
    if (recipe && recipe.items.length > 0) {
      const batchFactor = producedQty / Math.max(1, recipe.yieldQty);
      for (const item of recipe.items) {
        const ing = dbState.data.ingredients.find((i) => i.id === item.ingredientId);
        if (!ing) continue;
        const needQty = round2(item.quantity * batchFactor);
        if (!body.allowNegativeIngredients && ing.stockQty < needQty) {
          res.status(400).json({
            error: `วัตถุดิบ "${ing.name}" ไม่พอผลิต (ต้องใช้ ${needQty} ${ing.unit}, คงเหลือ ${ing.stockQty} ${ing.unit})`,
          });
          return;
        }
        deductions.push({ing, needQty});
      }
    }

    // Calculate batch cost & unit cost
    let batchCost = round2(producedQty * product.totalCostPerUnit);
    let unitCost = product.totalCostPerUnit;
    if (recipe) {
      const costs = calculateRecipeCost(recipe, dbState.data.ingredients);
      const batchFactor = producedQty / Math.max(1, recipe.yieldQty);
      batchCost = round2(costs.totalBatchCost * batchFactor);
      unitCost = goodQty > 0 ? round2(batchCost / goodQty) : costs.totalCostPerUnit;
    }

    // Deduct ingredients & log movements
    for (const {ing, needQty} of deductions) {
      ing.stockQty = round2(ing.stockQty - needQty);
      ing.updatedAt = now;
      dbState.data.stockMovements.unshift({
        id: newId('mov'),
        targetType: 'ingredient',
        targetId: ing.id,
        targetName: ing.name,
        unit: ing.unit,
        movementType: 'เบิกผลิต',
        quantityDelta: -needQty,
        balanceAfter: ing.stockQty,
        unitCost: ing.unitCost,
        lotNumber,
        note: `ตัดวัตถุดิบผลิต ${product.name} (${producedQty} ชิ้น)`,
        date: prodDate,
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }

    // Add good finished goods to product stock
    product.stockQty = round2(product.stockQty + goodQty);
    product.updatedAt = now;

    const batch: ProductionBatch = {
      id: newId('prd_lot'),
      lotNumber,
      date: prodDate,
      productId: product.id,
      productName: product.name,
      recipeId: recipe?.id,
      producedQty: round2(producedQty),
      damagedQty: round2(damagedQty),
      goodQty,
      batchCost,
      unitCost,
      note: String(body.note ?? '').trim(),
      createdBy: req.currentUser!.displayName,
      createdAt: now,
    };
    dbState.data.productions.unshift(batch);

    if (goodQty > 0) {
      dbState.data.stockMovements.unshift({
        id: newId('mov'),
        targetType: 'product',
        targetId: product.id,
        targetName: product.name,
        unit: 'ชิ้น',
        movementType: 'รับเข้า',
        quantityDelta: goodQty,
        balanceAfter: product.stockQty,
        unitCost: product.totalCostPerUnit,
        lotNumber,
        referenceId: batch.id,
        note:
          damagedQty > 0
            ? `ผลิตล็อต ${lotNumber} (ผลิต ${producedQty}, เสีย ${damagedQty}, พร้อมขาย ${goodQty})`
            : `ผลิตล็อต ${lotNumber} จำนวน ${goodQty} ชิ้น`,
        date: prodDate,
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }

    saveDatabase(dbState);
    res.status(201).json(dbState.data);
  });

  // POS Sale Checkout
  app.post('/api/sales', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      items?: Array<{productId: string; quantity: number}>;
      discount?: number;
      paymentChannel?: PaymentChannel;
      cashReceived?: number;
      date?: string;
      note?: string;
      clientRequestId?: string;
    };

    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการขายนี้ถูกบันทึกไปแล้ว กรุณาตรวจสอบประวัติการขาย'});
      return;
    }

    const reqItems = Array.isArray(body.items) ? body.items : [];
    if (reqItems.length === 0) {
      res.status(400).json({error: 'กรุณาเลือกสินค้าอย่างน้อย 1 รายการ'});
      return;
    }

    const discount = round2(Math.max(0, Number(body.discount ?? 0)));
    const paymentChannel: PaymentChannel = PAYMENT_CHANNELS.includes(body.paymentChannel as PaymentChannel)
      ? (body.paymentChannel as PaymentChannel)
      : 'เงินสด';
    const saleDate = String(body.date || todayISO());

    const saleItems: SaleItem[] = [];
    for (const ri of reqItems) {
      const qty = round2(Number(ri.quantity));
      if (Number.isNaN(qty) || qty <= 0) {
        res.status(400).json({error: 'จำนวนสินค้าต้องมากกว่า 0'});
        return;
      }
      const product = dbState.data.products.find((p) => p.id === ri.productId);
      if (!product) {
        res.status(400).json({error: 'พบสินค้าที่ไม่มีอยู่ในระบบ'});
        return;
      }
      if (product.stockQty < qty) {
        res.status(400).json({
          error: `สินค้า "${product.name}" คงเหลือไม่พอขาย (เหลือ ${product.stockQty} ชิ้น)`,
        });
        return;
      }
      const lineTotal = round2(qty * product.sellingPrice);
      const lineCost = round2(qty * product.totalCostPerUnit);
      saleItems.push({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        quantity: qty,
        unitPrice: product.sellingPrice,
        unitCost: product.totalCostPerUnit,
        lineTotal,
        lineCost,
      });
    }

    const grossTotal = round2(saleItems.reduce((s, i) => s + i.lineTotal, 0));
    if (discount > grossTotal) {
      res.status(400).json({error: 'ส่วนลดต้องไม่เกินยอดขายรวม'});
      return;
    }
    const netTotal = round2(grossTotal - discount);
    const totalCost = round2(saleItems.reduce((s, i) => s + i.lineCost, 0));

    let cashReceived = netTotal;
    let changeAmount = 0;
    if (paymentChannel === 'เงินสด') {
      cashReceived = round2(Number(body.cashReceived ?? netTotal));
      if (cashReceived < netTotal) {
        res.status(400).json({error: 'ยอดรับเงินสดน้อยกว่ายอดสุทธิที่ต้องชำระ'});
        return;
      }
      changeAmount = round2(cashReceived - netTotal);
    }

    const now = new Date().toISOString();
    const saleId = newId('sale');
    const dateStamp = saleDate.replace(/-/g, '');
    const dayCount =
      dbState.data.sales.filter((s) => s.date === saleDate).length + 1;
    const receiptNo = `SX-${dateStamp}-${String(dayCount).padStart(4, '0')}`;

    // Deduct stock & write movements
    for (const si of saleItems) {
      const product = dbState.data.products.find((p) => p.id === si.productId)!;
      product.stockQty = round2(product.stockQty - si.quantity);
      product.updatedAt = now;
      dbState.data.stockMovements.unshift({
        id: newId('mov'),
        targetType: 'product',
        targetId: product.id,
        targetName: product.name,
        unit: 'ชิ้น',
        movementType: 'ขาย',
        quantityDelta: -si.quantity,
        balanceAfter: product.stockQty,
        unitCost: si.unitCost,
        referenceId: saleId,
        note: `ขายหน้าร้าน ใบเสร็จ ${receiptNo}`,
        date: saleDate,
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }

    const sale: SaleRecord = {
      id: saleId,
      receiptNo,
      date: saleDate,
      createdAt: now,
      items: saleItems,
      grossTotal,
      discount,
      netTotal,
      totalCost,
      paymentChannel,
      cashReceived,
      changeAmount,
      note: String(body.note ?? '').trim(),
      cashierName: req.currentUser!.displayName,
      status: 'completed',
      auditLogs: [
        {
          action: 'บันทึกการขาย',
          by: req.currentUser!.displayName,
          at: now,
          note: `รับชำระ ${paymentChannel} ยอดสุทธิ ${netTotal.toFixed(2)} บาท`,
        },
      ],
    };
    dbState.data.sales.unshift(sale);

    // Linked ledger income transaction
    const tx: LedgerTransaction = {
      id: newId('tx'),
      type: 'income',
      date: saleDate,
      category: 'รายได้จากการขายขนม',
      description: `ยอดขายหน้าร้าน เลขที่ใบเสร็จ ${receiptNo}`,
      amount: netTotal,
      paymentChannel,
      linkedSaleId: sale.id,
      createdBy: req.currentUser!.displayName,
      createdAt: now,
    };
    dbState.data.transactions.unshift(tx);

    saveDatabase(dbState);
    res.status(201).json({sale, data: dbState.data});
  });

  // Void Sale (preserving audit history & restoring stock)
  app.post('/api/sales/:id/void', requireAuth, (req: AuthedRequest, res: Response) => {
    const sale = dbState.data.sales.find((s) => s.id === req.params.id);
    if (!sale) {
      res.status(404).json({error: 'ไม่พบรายการขาย'});
      return;
    }
    if (sale.status === 'voided') {
      res.status(400).json({error: 'รายการขายนี้ถูกยกเลิกไปแล้ว'});
      return;
    }
    const reason = String((req.body as {reason?: string}).reason ?? '').trim();
    if (!reason) {
      res.status(400).json({error: 'กรุณาระบุเหตุผลการยกเลิกรายการขาย'});
      return;
    }

    const now = new Date().toISOString();
    sale.status = 'voided';
    sale.voidedAt = now;
    sale.voidedBy = req.currentUser!.displayName;
    sale.voidReason = reason;
    sale.auditLogs.push({
      action: 'ยกเลิกรายการขาย',
      by: req.currentUser!.displayName,
      at: now,
      note: reason,
    });

    // Restore product stock
    for (const si of sale.items) {
      const product = dbState.data.products.find((p) => p.id === si.productId);
      if (product) {
        product.stockQty = round2(product.stockQty + si.quantity);
        product.updatedAt = now;
        dbState.data.stockMovements.unshift({
          id: newId('mov'),
          targetType: 'product',
          targetId: product.id,
          targetName: product.name,
          unit: 'ชิ้น',
          movementType: 'คืนสต็อกจากการยกเลิกขาย',
          quantityDelta: si.quantity,
          balanceAfter: product.stockQty,
          unitCost: si.unitCost,
          referenceId: sale.id,
          note: `ยกเลิกใบเสร็จ ${sale.receiptNo}: ${reason}`,
          date: todayISO(),
          createdBy: req.currentUser!.displayName,
          createdAt: now,
        });
      }
    }

    // Void linked income transaction
    for (const tx of dbState.data.transactions) {
      if (tx.linkedSaleId === sale.id) {
        tx.voided = true;
      }
    }

    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Ledger Transactions (Manual Income & Expenses)
  app.post('/api/transactions', requireAuth, (req: AuthedRequest, res: Response) => {
    const body = req.body as {
      type?: 'income' | 'expense';
      date?: string;
      category?: string;
      description?: string;
      amount?: number;
      paymentChannel?: PaymentChannel;
      clientRequestId?: string;
    };
    if (!checkAndRecordIdempotency(body.clientRequestId)) {
      res.status(409).json({error: 'รายการนี้ถูกบันทึกไปแล้ว'});
      return;
    }

    const type = body.type === 'income' ? 'income' : body.type === 'expense' ? 'expense' : null;
    if (!type) {
      res.status(400).json({error: 'ประเภทต้องเป็นรายรับหรือรายจ่าย'});
      return;
    }

    const txDate = String(body.date ?? '').trim();
    const description = String(body.description ?? '').trim();
    const amount = round2(Number(body.amount ?? 0));
    const paymentChannel = body.paymentChannel as PaymentChannel;
    const category = String(body.category ?? '').trim();

    if (!txDate) {
      res.status(400).json({error: 'กรุณาระบุวันที่'});
      return;
    }
    if (!description) {
      res.status(400).json({error: 'กรุณาระบุรายละเอียด'});
      return;
    }
    if (Number.isNaN(amount) || amount <= 0) {
      res.status(400).json({error: 'จำนวนเงินต้องมากกว่า 0'});
      return;
    }
    if (!PAYMENT_CHANNELS.includes(paymentChannel)) {
      res.status(400).json({error: 'ช่องทางชำระเงินไม่ถูกต้อง'});
      return;
    }
    if (type === 'income' && !INCOME_CATEGORIES.includes(category as IncomeCategory)) {
      res.status(400).json({error: 'ประเภทรายรับไม่ถูกต้อง'});
      return;
    }
    if (type === 'expense' && !EXPENSE_CATEGORIES.includes(category as ExpenseCategory)) {
      res.status(400).json({error: 'ประเภทรายจ่ายไม่ถูกต้อง'});
      return;
    }

    const tx: LedgerTransaction = {
      id: newId('tx'),
      type,
      date: txDate,
      category: category as IncomeCategory | ExpenseCategory,
      description,
      amount,
      paymentChannel,
      isInventoryPurchase: type === 'expense' && isInventoryPurchaseCategory(category),
      createdBy: req.currentUser!.displayName,
      createdAt: new Date().toISOString(),
    };

    dbState.data.transactions.unshift(tx);
    saveDatabase(dbState);
    res.status(201).json(dbState.data);
  });

  app.post('/api/transactions/:id/void', requireAuth, (req: AuthedRequest, res: Response) => {
    const tx = dbState.data.transactions.find((t) => t.id === req.params.id);
    if (!tx) {
      res.status(404).json({error: 'ไม่พบรายการบัญชี'});
      return;
    }
    if (tx.linkedSaleId) {
      res.status(400).json({
        error: 'รายการนี้เชื่อมโยงกับใบเสร็จขาย กรุณายกเลิกจากหน้าประวัติการขายเพื่อคืนสต็อกอัตโนมัติ',
      });
      return;
    }
    tx.voided = true;
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Backup Export & Restore
  app.get('/api/backup/export', requireAuth, (_req: AuthedRequest, res: Response) => {
    res.json({
      exportedAt: new Date().toISOString(),
      version: 1,
      app: 'SOM_XING_BAKERY',
      data: dbState.data,
    });
  });

  app.post('/api/backup/restore', requireAuth, (req: AuthedRequest, res: Response) => {
    const payload = req.body as {data?: BakeryData};
    const incoming = payload?.data ?? (req.body as BakeryData);
    if (
      !incoming ||
      !incoming.settings ||
      !Array.isArray(incoming.ingredients) ||
      !Array.isArray(incoming.recipes) ||
      !Array.isArray(incoming.products) ||
      !Array.isArray(incoming.productions) ||
      !Array.isArray(incoming.sales) ||
      !Array.isArray(incoming.transactions) ||
      !Array.isArray(incoming.stockMovements)
    ) {
      res.status(400).json({error: 'รูปแบบไฟล์สำรองข้อมูลไม่ถูกต้อง'});
      return;
    }
    dbState.data = incoming;
    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Optional starter catalog (products, ingredients, recipes only - NO fake sales/expenses)
  app.post('/api/seed-starter', requireAuth, (req: AuthedRequest, res: Response) => {
    if (dbState.data.products.length > 0 || dbState.data.ingredients.length > 0) {
      res.status(400).json({
        error: 'ร้านมีข้อมูลสินค้าหรือวัตถุดิบอยู่แล้ว สามารถเพิ่มหรือแก้ไขได้โดยตรง',
      });
      return;
    }

    const now = new Date().toISOString();
    const today = todayISO();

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
        laborCost: 60,
        overheadCost: 35,
        packagingCostPerUnit: 4,
        items: [
          {ingredientId: 'ing_flour_bread', quantity: 500},
          {ingredientId: 'ing_butter', quantity: 280},
          {ingredientId: 'ing_sugar', quantity: 60},
          {ingredientId: 'ing_milk', quantity: 260},
        ],
        notes: 'รีดพับ 3 ทบ พักเย็น 45 นาทีก่อนขึ้นรูป',
        updatedAt: now,
      },
      {
        id: 'rec_shokupan',
        productId: 'prd_shokupan',
        name: 'สูตรโชกุปังนมสดฮอกไกโด (4 แถว)',
        yieldQty: 4,
        laborCost: 40,
        overheadCost: 24,
        packagingCostPerUnit: 6,
        items: [
          {ingredientId: 'ing_flour_bread', quantity: 1000},
          {ingredientId: 'ing_milk', quantity: 650},
          {ingredientId: 'ing_butter', quantity: 120},
          {ingredientId: 'ing_sugar', quantity: 100},
        ],
        notes: 'นวดจนขึ้นฟิล์ม พักแป้ง 60 นาที อบ 32 นาที',
        updatedAt: now,
      },
      {
        id: 'rec_brownie',
        productId: 'prd_brownie',
        name: 'สูตรบราวนี่ดาร์กช็อกโกแลตฟัดจ์ (16 ชิ้น)',
        yieldQty: 16,
        laborCost: 40,
        overheadCost: 20,
        packagingCostPerUnit: 3.5,
        items: [
          {ingredientId: 'ing_choc', quantity: 350},
          {ingredientId: 'ing_butter', quantity: 200},
          {ingredientId: 'ing_sugar', quantity: 250},
          {ingredientId: 'ing_egg', quantity: 4},
          {ingredientId: 'ing_flour_cake', quantity: 140},
        ],
        notes: 'อบถาด 8x8 นิ้ว หน้าฟิล์มกรอบเนื้อหนึบ',
        updatedAt: now,
      },
      {
        id: 'rec_cheesecake',
        productId: 'prd_cheesecake',
        name: 'สูตรชีสเค้กหน้าไหม้บาสก์ (8 ชิ้น)',
        yieldQty: 8,
        laborCost: 50,
        overheadCost: 30,
        packagingCostPerUnit: 6,
        items: [
          {ingredientId: 'ing_creamcheese', quantity: 500},
          {ingredientId: 'ing_sugar', quantity: 150},
          {ingredientId: 'ing_egg', quantity: 4},
          {ingredientId: 'ing_milk', quantity: 250},
          {ingredientId: 'ing_flour_cake', quantity: 20},
        ],
        notes: 'อบไฟแรง 220°C 25 นาที ให้หน้าสีคาราเมลเข้ม',
        updatedAt: now,
      },
    ];

    const productsBase: Array<{
      id: string;
      sku: string;
      name: string;
      imageUrl: string;
      sellingPrice: number;
      stockQty: number;
      recipeId: string;
    }> = [
      {
        id: 'prd_orange_cake',
        sku: 'SX-001',
        name: 'เค้กส้มซิ่งหน้านิ่ม',
        imageUrl: '/src/assets/images/product_orange_cake_1798371775281.jpg',
        sellingPrice: 65,
        stockQty: 12,
        recipeId: 'rec_orange_cake',
      },
      {
        id: 'prd_croissant',
        sku: 'SX-002',
        name: 'ครัวซองต์เนยสด',
        imageUrl: '/src/assets/images/product_butter_croissant_1798371776606.jpg',
        sellingPrice: 55,
        stockQty: 18,
        recipeId: 'rec_croissant',
      },
      {
        id: 'prd_shokupan',
        sku: 'SX-003',
        name: 'โชกุปังนมสด',
        imageUrl: '/src/assets/images/product_milk_bread_1798371775932.jpg',
        sellingPrice: 95,
        stockQty: 8,
        recipeId: 'rec_shokupan',
      },
      {
        id: 'prd_brownie',
        sku: 'SX-004',
        name: 'บราวนี่ดาร์กช็อกโกแลต',
        imageUrl: '/src/assets/images/product_fudge_brownie_1798371777140.jpg',
        sellingPrice: 45,
        stockQty: 20,
        recipeId: 'rec_brownie',
      },
      {
        id: 'prd_cheesecake',
        sku: 'SX-005',
        name: 'ชีสเค้กหน้าไหม้',
        imageUrl: '/src/assets/images/product_basque_cheesecake_1798371778610.jpg',
        sellingPrice: 110,
        stockQty: 10,
        recipeId: 'rec_cheesecake',
      },
    ];

    const products: Product[] = productsBase.map((pb) => {
      const rec = recipes.find((r) => r.id === pb.recipeId)!;
      const c = calculateRecipeCost(rec, ingredients);
      return {
        id: pb.id,
        sku: pb.sku,
        name: pb.name,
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
    });

    dbState.data.ingredients = ingredients;
    dbState.data.recipes = recipes;
    dbState.data.products = products;

    for (const ing of ingredients) {
      dbState.data.stockMovements.push({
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
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }
    for (const prod of products) {
      dbState.data.stockMovements.push({
        id: newId('mov'),
        targetType: 'product',
        targetId: prod.id,
        targetName: prod.name,
        unit: 'ชิ้น',
        movementType: 'รับเข้า',
        quantityDelta: prod.stockQty,
        balanceAfter: prod.stockQty,
        unitCost: prod.totalCostPerUnit,
        note: 'นำเข้าชุดสินค้าตั้งต้น',
        date: today,
        createdBy: req.currentUser!.displayName,
        createdAt: now,
      });
    }

    saveDatabase(dbState);
    res.json(dbState.data);
  });

  // Learning progress tracking (completely separate from store accounting data)
  app.get('/api/learning-progress', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.currentUser!.id;
    const map = dbState.learningProgressByUser || {};
    res.json({progress: map[uid] ?? null});
  });

  app.put('/api/learning-progress', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.currentUser!.id;
    const body = req.body as Partial<LearningProgress>;
    if (!body || typeof body !== 'object') {
      res.status(400).json({error: 'ข้อมูลความคืบหน้าไม่ถูกต้อง'});
      return;
    }
    const nextProgress: LearningProgress = {
      completedManualIds: Array.isArray(body.completedManualIds)
        ? body.completedManualIds.map(String)
        : [],
      completedLessonIds: Array.isArray(body.completedLessonIds)
        ? body.completedLessonIds.map(String)
        : [],
      completedTourIds: Array.isArray(body.completedTourIds)
        ? body.completedTourIds.map(String)
        : [],
      quizScores:
        body.quizScores && typeof body.quizScores === 'object' ? body.quizScores : {},
      practiceMissions: {
        addedProduct: Boolean(body.practiceMissions?.addedProduct),
        recordedSale: Boolean(body.practiceMissions?.recordedSale),
        recordedExpense: Boolean(body.practiceMissions?.recordedExpense),
      },
      lastSection:
        body.lastSection === 'tutorials' ||
        body.lastSection === 'accounting' ||
        body.lastSection === 'practice'
          ? body.lastSection
          : 'manual',
      lastManualId: String(body.lastManualId || 'getting_started'),
      lastLessonId: String(body.lastLessonId || 'revenue_vs_profit'),
      updatedAt: new Date().toISOString(),
    };

    if (!dbState.learningProgressByUser) {
      dbState.learningProgressByUser = {};
    }
    dbState.learningProgressByUser[uid] = nextProgress;
    saveDatabase(dbState);
    res.json({progress: nextProgress});
  });

  // Vite dev middleware or static dist serving
  const isProduction = process.env.NODE_ENV === 'production';
  if (!isProduction) {
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SOM XING BAKERY server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
