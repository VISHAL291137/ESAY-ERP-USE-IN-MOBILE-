import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  LayoutDashboard,
  ShoppingCart,
  ShieldCheck,
  Package,
  TrendingUp,
  Factory,
  BookOpen,
  Users,
  FolderKanban,
  Building2,
  Settings,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { auth, testConnection } from './lib/firebase';
import { ensureUserProfile, fetchAllERPData, seedSampleERPData } from './lib/erpService';
import { ERPDataState, ModuleId } from './types/erp';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInView } from './components/SignInView';
import { DashboardView } from './components/DashboardView';
import { PurchaseFlowView } from './components/PurchaseFlowView';
import { SalesFlowView } from './components/SalesFlowView';
import { GateEntryView } from './components/GateEntryView';
import { StoreInventoryView } from './components/StoreInventoryView';
import { ProductionView } from './components/ProductionView';
import { AccountsView } from './components/AccountsView';
import { HRPayrollView } from './components/HRPayrollView';
import { ProjectsView, MastersView, AdminSettingsView } from './components/ProjectsMastersAdminView';

const NAV_GROUPS: {
  label: string;
  items: { id: ModuleId; label: string; icon: React.ComponentType<{ className?: string }> }[];
}[] = [
  {
    label: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Supply Chain',
    items: [
      { id: 'purchase', label: 'Purchase & QC', icon: ShoppingCart },
      { id: 'gate', label: 'Gate Entry', icon: ShieldCheck },
      { id: 'store', label: 'Store & Stock', icon: Package },
      { id: 'sales', label: 'Sales & Billing', icon: TrendingUp },
      { id: 'production', label: 'Production', icon: Factory },
    ],
  },
  {
    label: 'Finance & People',
    items: [
      { id: 'accounts', label: 'Accounts & GST', icon: BookOpen },
      { id: 'hr', label: 'HR & Payroll', icon: Users },
      { id: 'projects', label: 'Projects', icon: FolderKanban },
    ],
  },
  {
    label: 'Setup',
    items: [
      { id: 'masters', label: 'Vendors & Clients', icon: Building2 },
      { id: 'admin', label: 'Admin & Audit', icon: Settings },
    ],
  },
];

const EMPTY_STATE: ERPDataState = {
  workspace: null,
  items: [],
  parties: [],
  purchaseDocs: [],
  salesDocs: [],
  gateEntries: [],
  workOrders: [],
  ledgerEntries: [],
  employees: [],
  projects: [],
  auditLogs: [],
};

function ERPWorkspace() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeModule, setActiveModule] = useState<ModuleId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [data, setData] = useState<ERPDataState>(EMPTY_STATE);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [seeding, setSeeding] = useState(false);

  const loadData = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    setLoadError('');
    try {
      await ensureUserProfile();
      const fetched = await fetchAllERPData();
      setData(fetched);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load ERP data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (authReady && user) {
      loadData();
    } else if (authReady && !user) {
      setData(EMPTY_STATE);
    }
  }, [authReady, user, loadData]);

  const handleSeedDemo = async () => {
    setSeeding(true);
    setLoadError('');
    try {
      await seedSampleERPData();
      await loadData();
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to seed sample data.');
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm text-slate-600">Loading BharatFlow ERP...</p>
      </div>
    );
  }

  if (!user) {
    return <SignInView />;
  }

  const activeLabel =
    NAV_GROUPS.flatMap((g) => g.items).find((i) => i.id === activeModule)?.label || 'Dashboard';

  const navigate = (mod: ModuleId) => {
    setActiveModule(mod);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-slate-900 text-slate-200 shrink-0 sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-slate-800">
          <span className="text-base font-bold tracking-tight text-white font-display whitespace-nowrap">
            BharatFlow ERP
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">
                {group.label}
              </p>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigate(item.id)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-teal-700 text-white font-medium'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="px-4 py-4 border-t border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{user.displayName || 'User'}</p>
            <p className="text-[11px] text-slate-400 truncate">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            aria-label="Sign out"
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-slate-900 text-slate-200 flex flex-col h-full">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <span className="text-base font-bold text-white font-display">BharatFlow ERP</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
              {NAV_GROUPS.map((group) => (
                <div key={group.label}>
                  <p className="px-3 mb-1.5 text-[11px] font-medium text-slate-400">{group.label}</p>
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => navigate(item.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md whitespace-nowrap ${
                            activeModule === item.id
                              ? 'bg-teal-700 text-white font-medium'
                              : 'text-slate-300 hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            <div className="px-4 py-4 border-t border-slate-800">
              <button
                type="button"
                onClick={() => signOut(auth)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-500 truncate">
              {data.workspace?.companyName || 'Workspace'}
              <span className="mx-2 text-slate-300">/</span>
              <span className="text-slate-900">{activeLabel}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="text-xs font-medium text-slate-700 hover:text-slate-900 px-3 py-1.5 border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {loading ? 'Syncing...' : 'Refresh'}
          </button>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {loadError && (
            <div className="mb-6 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-md break-words">
              {loadError}
            </div>
          )}

          {activeModule === 'dashboard' && (
            <DashboardView
              data={data}
              onNavigate={navigate}
              onSeedDemo={handleSeedDemo}
              seeding={seeding}
            />
          )}
          {activeModule === 'purchase' && <PurchaseFlowView data={data} onRefresh={loadData} />}
          {activeModule === 'gate' && <GateEntryView data={data} onRefresh={loadData} />}
          {activeModule === 'store' && <StoreInventoryView data={data} onRefresh={loadData} />}
          {activeModule === 'sales' && <SalesFlowView data={data} onRefresh={loadData} />}
          {activeModule === 'production' && <ProductionView data={data} onRefresh={loadData} />}
          {activeModule === 'accounts' && <AccountsView data={data} onRefresh={loadData} />}
          {activeModule === 'hr' && <HRPayrollView data={data} onRefresh={loadData} />}
          {activeModule === 'projects' && <ProjectsView data={data} onRefresh={loadData} />}
          {activeModule === 'masters' && <MastersView data={data} onRefresh={loadData} />}
          {activeModule === 'admin' && (
            <AdminSettingsView
              data={data}
              onRefresh={loadData}
              userEmail={user.email || ''}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ERPWorkspace />
    </ErrorBoundary>
  );
}
