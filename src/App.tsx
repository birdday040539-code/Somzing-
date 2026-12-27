import React, {useCallback, useEffect, useState} from 'react';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  ChefHat,
  ClipboardCheck,
  Factory,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingBag,
  Warehouse,
  X,
} from 'lucide-react';
import {AuthScreen} from './components/AuthScreen.tsx';
import {DailyClosingView} from './components/DailyClosingView.tsx';
import type {NavTab} from './components/DashboardView.tsx';
import {DashboardView} from './components/DashboardView.tsx';
import {InventoryView} from './components/InventoryView.tsx';
import {LedgerView} from './components/LedgerView.tsx';
import type {ManualSectionTab} from './components/ManualView.tsx';
import {ManualView} from './components/ManualView.tsx';
import {PosView} from './components/PosView.tsx';
import {ProductionView} from './components/ProductionView.tsx';
import {ProductsView} from './components/ProductsView.tsx';
import {RecipesView} from './components/RecipesView.tsx';
import {ReportsView} from './components/ReportsView.tsx';
import {PWAInstallButton} from './components/PWAControls.tsx';
import {SettingsView} from './components/SettingsView.tsx';
import {TutorialOverlay} from './components/TutorialOverlay.tsx';
import type {InteractiveTour} from './data/manualGuides.ts';
import {INTERACTIVE_TOURS} from './data/manualGuides.ts';
import type {
  AuthUser,
  BakeryData,
  LearningProgress,
  PracticeMissionsState,
} from './types/bakery.ts';
import {DEFAULT_STORE_LOGO} from './types/bakery.ts';
import {api} from './utils/api.ts';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}> = [
  {id: 'dashboard', label: 'แดชบอร์ด', icon: LayoutDashboard},
  {id: 'pos', label: 'ขายสินค้า (POS)', icon: ShoppingBag},
  {id: 'products', label: 'สินค้าและกำไร', icon: Package},
  {id: 'recipes', label: 'สูตรและต้นทุน', icon: ChefHat},
  {id: 'production', label: 'บันทึกการผลิต', icon: Factory},
  {id: 'inventory', label: 'คลังวัตถุดิบ/สต็อก', icon: Warehouse},
  {id: 'ledger', label: 'รายรับ–รายจ่าย', icon: BookOpen},
  {id: 'closing', label: 'ปิดยอดประจำวัน', icon: ClipboardCheck},
  {id: 'reports', label: 'รายงานและส่งออก', icon: BarChart3},
  {id: 'settings', label: 'ตั้งค่าและสำรองข้อมูล', icon: Settings},
  {id: 'manual', label: 'คู่มือการใช้งาน', icon: BookMarked},
];

function createDefaultProgress(): LearningProgress {
  return {
    completedManualIds: [],
    completedLessonIds: [],
    completedTourIds: [],
    quizScores: {},
    practiceMissions: {
      addedProduct: false,
      recordedSale: false,
      recordedExpense: false,
    },
    lastSection: 'manual',
    lastManualId: 'getting_started',
    lastLessonId: 'revenue_vs_profit',
    updatedAt: new Date().toISOString(),
  };
}

export default function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [hasUsers, setHasUsers] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [data, setData] = useState<BakeryData | null>(null);
  const [brandPreview, setBrandPreview] = useState<{storeName: string; logoUrl?: string}>({
    storeName: 'ส้มซิ่ง เบเกอรี่',
    logoUrl: '',
  });
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);

  // Manual, Interactive Tutorial, Help Drawer & Learning Progress state
  const [learningProgress, setLearningProgress] = useState<LearningProgress>(
    createDefaultProgress
  );
  const [manualSection, setManualSection] = useState<ManualSectionTab>('manual');
  const [manualTopicId, setManualTopicId] = useState('getting_started');
  const [manualLessonId, setManualLessonId] = useState('revenue_vs_profit');
  const [activeTour, setActiveTour] = useState<InteractiveTour | null>(null);
  const [tourStepIdx, setTourStepIdx] = useState(0);

  const loadLearningProgress = useCallback(async (_userId: string) => {
    let loaded: LearningProgress | null = null;
    try {
      const res = await api.getLearningProgress();
      if (res.progress) {
        loaded = res.progress;
      }
    } catch {
      // use default progress when DB store has none yet
    }

    if (loaded) {
      setLearningProgress(loaded);
      setManualSection(loaded.lastSection || 'manual');
      setManualTopicId(loaded.lastManualId || 'getting_started');
      setManualLessonId(loaded.lastLessonId || 'revenue_vs_profit');
    } else {
      setLearningProgress(createDefaultProgress());
    }
  }, []);

  const persistProgress = useCallback(
    (updater: (prev: LearningProgress) => LearningProgress) => {
      setLearningProgress((prev) => {
        const next = {
          ...updater(prev),
          updatedAt: new Date().toISOString(),
        };
        if (user) {
          api.saveLearningProgress(next).catch(() => {
            // ignore transient IndexedDB write errors
          });
        }
        return next;
      });
    },
    [user]
  );

  const loadStoreData = useCallback(async () => {
    try {
      const storeData = await api.getData();
      setData(storeData);
      setGlobalError(null);
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลร้านได้'
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.getMe();
        if (!active) return;
        setHasUsers(res.hasUsers);
        if (res.brandPreview) setBrandPreview(res.brandPreview);
        setUser(res.user);
        if (res.user) {
          const storeData = await api.getData();
          if (active) setData(storeData);
          if (active) await loadLearningProgress(res.user.id);
        }
      } catch {
        // stay on auth screen
      } finally {
        if (active) setAuthLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadLearningProgress]);

  const handleAuthenticated = async (authedUser: AuthUser) => {
    setUser(authedUser);
    setHasUsers(true);
    await Promise.all([loadStoreData(), loadLearningProgress(authedUser.id)]);
  };

  const handleLogout = async () => {
    if (data?.settings) {
      setBrandPreview({
        storeName: data.settings.storeName,
        logoUrl: data.settings.logoUrl || '',
      });
    }
    await api.logout();
    setUser(null);
    setData(null);
    setActiveTab('dashboard');
    setActiveTour(null);
  };

  useEffect(() => {
    const activeName = data?.settings.storeName?.trim() || brandPreview.storeName?.trim();
    if (activeName) {
      document.title = `${activeName} — ระบบบัญชีและบริหารร้านเบเกอรี่`;
    }
  }, [data?.settings.storeName, brandPreview.storeName]);

  const handleSeedStarter = async () => {
    const updated = await api.seedStarterCatalog();
    setData(updated);
  };

  const handleStartTour = (tourId: string) => {
    const found = INTERACTIVE_TOURS.find((t) => t.id === tourId);
    if (!found) return;
    setMobileMenuOpen(false);
    setActiveTour(found);
    setTourStepIdx(0);
    setActiveTab(found.steps[0].targetTab);
  };

  const handleCloseTour = (completed: boolean) => {
    if (completed && activeTour) {
      const tid = activeTour.id;
      persistProgress((prev) => ({
        ...prev,
        completedTourIds: prev.completedTourIds.includes(tid)
          ? prev.completedTourIds
          : [...prev.completedTourIds, tid],
      }));
    }
    setActiveTour(null);
    setTourStepIdx(0);
  };

  const handleOpenPractice = () => {
    setManualSection('practice');
    setActiveTab('manual');
    persistProgress((prev) => ({
      ...prev,
      lastSection: 'practice',
    }));
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#EFE8DC] mx-auto animate-pulse" />
          <p className="text-sm text-[#6E5849]">กำลังเปิดฐานข้อมูล Local-First ส้มซิ่ง เบเกอรี่...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        hasUsers={hasUsers}
        storeName={brandPreview.storeName}
        logoUrl={brandPreview.logoUrl}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E7DFD3] rounded-xl p-6 max-w-md text-center space-y-3">
          <p className="text-sm text-[#B91C1C]">
            {globalError || 'กำลังโหลดข้อมูลร้าน...'}
          </p>
          <button
            type="button"
            onClick={loadStoreData}
            className="px-4 py-2 bg-[#EA580C] text-white text-sm rounded-lg cursor-pointer"
          >
            ลองโหลดใหม่
          </button>
        </div>
      </div>
    );
  }

  const lowIngredientCount = data.ingredients.filter(
    (i) => i.stockQty <= i.minStockQty
  ).length;
  const storeName = data.settings.storeName.trim() || 'ส้มซิ่ง เบเกอรี่';
  const storeLogo = data.settings.logoUrl?.trim() || DEFAULT_STORE_LOGO;

  return (
    <div className="min-h-screen bg-[#FAF7F2] text-[#2C1E16] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-white border-r border-[#E7DFD3] no-print">
        <div className="px-5 py-5 border-b border-[#EFE8DC] flex items-center gap-3">
          <img
            src={storeLogo}
            alt={storeName}
            className="w-12 h-12 rounded-xl object-contain bg-white p-0.5 border border-[#E7DFD3] shrink-0"
            referrerPolicy="no-referrer"
          />
          <div className="min-w-0">
            <p className="font-display font-bold text-base text-[#2C1E16] truncate">
              {storeName}
            </p>
            <p className="text-[11px] text-[#6E5849] truncate">
              {data.settings.phone || 'ระบบจัดการร้านเบเกอรี่'}
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tour={`nav-${item.id}`}
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#FFF7ED] text-[#EA580C]'
                    : 'text-[#6E5849] hover:bg-[#FAF7F2] hover:text-[#2C1E16]'
                }`}
              >
                <span className="flex items-center gap-3 truncate">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'inventory' && lowIngredientCount > 0 && (
                  <span className="text-xs font-mono-num font-semibold text-[#B45309]">
                    {lowIngredientCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#EFE8DC] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#2C1E16] truncate">
              {user.displayName}
            </p>
            <p className="text-[11px] text-[#6E5849] truncate">
              {user.role === 'owner' ? 'เจ้าของร้าน' : 'พนักงาน'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="p-2 text-[#6E5849] hover:text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] cursor-pointer"
            title="ออกจากระบบ"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile / Tablet Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-white border-b border-[#E7DFD3] px-4 py-3 flex items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={storeLogo}
            alt={storeName}
            className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 border border-[#E7DFD3] shrink-0"
            referrerPolicy="no-referrer"
          />
          <span className="font-display font-bold text-base text-[#2C1E16] truncate">
            {storeName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="p-2 rounded-lg border border-[#E0D5C5] text-[#2C1E16] cursor-pointer"
            aria-label="เปิดเมนู"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 top-[57px] z-40 bg-black/40 no-print">
          <div className="bg-white border-b border-[#E7DFD3] p-4 space-y-1 max-h-[80vh] overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium cursor-pointer ${
                    active
                      ? 'bg-[#FFF7ED] text-[#EA580C]'
                      : 'text-[#6E5849] hover:bg-[#FAF7F2]'
                  }`}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                </button>
              );
            })}
            <div className="pt-3 mt-3 border-t border-[#EFE8DC] flex items-center justify-between">
              <span className="text-xs text-[#6E5849]">{user.displayName}</span>
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-medium text-[#B91C1C] flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากระบบ</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 min-w-0">
        {/* Universal Desktop Top Utility Bar */}
        <div className="hidden lg:flex items-center justify-between gap-4 px-8 py-2.5 bg-white/85 backdrop-blur-sm border-b border-[#EFE8DC] sticky top-0 z-20 no-print">
          <div className="flex items-center gap-2.5 text-xs text-[#6E5849]">
            <span className="font-semibold text-[#2C1E16]">
              {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
            </span>
            <span>·</span>
            <span>{storeName}</span>
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={handleOpenPractice}
              className="px-3 py-1.5 rounded-lg bg-[#FAF7F2] hover:bg-[#EFE8DC] border border-[#E0D5C5] text-[#2C1E16] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FlaskConical className="w-3.5 h-3.5 text-[#EA580C]" />
              <span>โหมดทดลองใช้งาน</span>
            </button>
          </div>
        </div>

        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
          {activeTab === 'dashboard' && (
            <DashboardView
              data={data}
              onNavigate={setActiveTab}
              onSeedStarter={handleSeedStarter}
            />
          )}
          {activeTab === 'pos' && <PosView data={data} onDataChange={setData} />}
          {activeTab === 'products' && <ProductsView data={data} onDataChange={setData} />}
          {activeTab === 'recipes' && <RecipesView data={data} onDataChange={setData} />}
          {activeTab === 'production' && (
            <ProductionView data={data} onDataChange={setData} />
          )}
          {activeTab === 'inventory' && (
            <InventoryView data={data} onDataChange={setData} />
          )}
          {activeTab === 'ledger' && <LedgerView data={data} onDataChange={setData} />}
          {activeTab === 'closing' && (
            <DailyClosingView data={data} onDataChange={setData} />
          )}
          {activeTab === 'reports' && <ReportsView data={data} />}
          {activeTab === 'settings' && (
            <SettingsView
              user={user}
              data={data}
              onDataChange={setData}
              onLogout={handleLogout}
              onSeedStarter={handleSeedStarter}
            />
          )}
          {activeTab === 'manual' && (
            <ManualView
              storeName={storeName}
              logoUrl={storeLogo}
              progress={learningProgress}
              section={manualSection}
              selectedTopicId={manualTopicId}
              selectedLessonId={manualLessonId}
              onSectionChange={(sec) => {
                setManualSection(sec);
                persistProgress((prev) => ({...prev, lastSection: sec}));
              }}
              onSelectTopic={(tid) => {
                setManualTopicId(tid);
                persistProgress((prev) => ({...prev, lastManualId: tid}));
              }}
              onSelectLesson={(lid) => {
                setManualLessonId(lid);
                persistProgress((prev) => ({...prev, lastLessonId: lid}));
              }}
              onToggleManualDone={(tid) => {
                persistProgress((prev) => {
                  const exists = prev.completedManualIds.includes(tid);
                  return {
                    ...prev,
                    completedManualIds: exists
                      ? prev.completedManualIds.filter((x) => x !== tid)
                      : [...prev.completedManualIds, tid],
                  };
                });
              }}
              onToggleLessonDone={(lid) => {
                persistProgress((prev) => {
                  const exists = prev.completedLessonIds.includes(lid);
                  return {
                    ...prev,
                    completedLessonIds: exists
                      ? prev.completedLessonIds.filter((x) => x !== lid)
                      : [...prev.completedLessonIds, lid],
                  };
                });
              }}
              onSaveQuizScore={(quizId, score, total, passed) => {
                persistProgress((prev) => ({
                  ...prev,
                  quizScores: {
                    ...prev.quizScores,
                    [quizId]: {score, total, passed},
                  },
                }));
              }}
              onCompleteMission={(key: keyof PracticeMissionsState) => {
                persistProgress((prev) => ({
                  ...prev,
                  practiceMissions: {
                    ...prev.practiceMissions,
                    [key]: true,
                  },
                }));
              }}
              onStartTour={handleStartTour}
              onNavigateApp={setActiveTab}
            />
          )}
        </div>
      </main>

      {/* Interactive Live Coachmark Tutorial Overlay */}
      <TutorialOverlay
        tour={activeTour}
        stepIndex={tourStepIdx}
        activeTab={activeTab}
        onNavigate={setActiveTab}
        onStepChange={setTourStepIdx}
        onClose={handleCloseTour}
      />
    </div>
  );
}
