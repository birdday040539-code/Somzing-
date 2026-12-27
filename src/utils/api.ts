import type {
  AuthUser,
  BackupPayloadV2,
  BakeryData,
  DailyClosingRecord,
  IntegrityReport,
  LearningProgress,
  SaleRecord,
  StorageBackupStatus,
  StoreSettings,
} from '../types/bakery.ts';
import {localDb} from './localDb.ts';

export const api = {
  getMe: (): Promise<{
    user: AuthUser | null;
    hasUsers: boolean;
    brandPreview?: {storeName: string; logoUrl?: string};
  }> => localDb.getMe(),

  register: (payload: {
    username: string;
    password: string;
    displayName: string;
  }): Promise<AuthUser> => localDb.register(payload),

  login: (payload: {username: string; password: string}): Promise<AuthUser> =>
    localDb.login(payload),

  logout: (): Promise<void> => localDb.logout(),

  getData: (): Promise<BakeryData> => localDb.getData(),

  updateSettings: (payload: StoreSettings): Promise<BakeryData> =>
    localDb.updateSettings(payload),

  updateWaffleSharedPrice: (sellingPrice: number): Promise<BakeryData> =>
    localDb.updateWaffleSharedPrice(sellingPrice),

  createIngredient: (payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.createIngredient(payload),

  updateIngredient: (id: string, payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.updateIngredient(id, payload),

  deleteIngredient: (id: string): Promise<BakeryData> => localDb.deleteIngredient(id),

  adjustIngredientStock: (id: string, payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.adjustIngredientStock(id, payload),

  createRecipe: (payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.createRecipe(payload),

  updateRecipe: (id: string, payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.updateRecipe(id, payload),

  deleteRecipe: (id: string): Promise<BakeryData> => localDb.deleteRecipe(id),

  createProduct: (payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.createProduct(payload),

  updateProduct: (id: string, payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.updateProduct(id, payload),

  deleteProduct: (id: string): Promise<BakeryData> => localDb.deleteProduct(id),

  recordProductSpoilage: (id: string, payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.recordProductSpoilage(id, payload),

  createProduction: (payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.createProduction(payload),

  createSale: (
    payload: Record<string, unknown>
  ): Promise<{sale: SaleRecord; data: BakeryData}> => localDb.createSale(payload),

  editSale: (id: string, payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.editSale(id, payload),

  voidSale: (id: string, reason: string): Promise<BakeryData> =>
    localDb.voidSale(id, reason),

  saveDailyClosing: (
    payload: Omit<DailyClosingRecord, 'id' | 'closedBy' | 'closedAt'>
  ): Promise<BakeryData> => localDb.saveDailyClosing(payload),

  createTransaction: (payload: Record<string, unknown>): Promise<BakeryData> =>
    localDb.createTransaction(payload),

  voidTransaction: (id: string): Promise<BakeryData> => localDb.voidTransaction(id),

  exportBackup: (): Promise<BackupPayloadV2> => localDb.exportBackup(),

  restoreBackup: (
    payload: unknown
  ): Promise<{
    data: BakeryData;
    integrity: IntegrityReport;
    schemaVersion: number;
  }> => localDb.restoreBackup(payload),

  runIntegrityCheck: (): Promise<IntegrityReport> => localDb.runIntegrityCheck(),

  getStorageAndBackupStatus: (): Promise<StorageBackupStatus> =>
    localDb.getStorageAndBackupStatus(),

  requestPersistentStorage: (): Promise<boolean> => localDb.requestPersistentStorage(),

  resetAllLocalData: (): Promise<BakeryData> => localDb.resetAllLocalData(),

  seedStarterCatalog: (): Promise<BakeryData> => localDb.seedStarterCatalog(),

  getLearningProgress: (): Promise<{progress: LearningProgress | null}> =>
    localDb.getLearningProgress(),

  saveLearningProgress: (
    progress: LearningProgress
  ): Promise<{progress: LearningProgress}> => localDb.saveLearningProgress(progress),
};
