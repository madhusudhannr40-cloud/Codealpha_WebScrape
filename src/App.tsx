import { useEffect, useState } from 'react';
import {
  BarChart3,
  Database,
  Download,
  Eye,
  FolderPlus,
  Globe,
  History,
  LayoutDashboard,
  Menu,
  Moon,
  Play,
  Plus,
  Settings,
  Sparkles,
  Sun,
  Table2,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { api } from './api';
import { DashboardPage } from './pages/DashboardPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { UrlManagerPage } from './pages/UrlManagerPage';
import { ExtractionPage } from './pages/ExtractionPage';
import { DataPreviewPage } from './pages/DataPreviewPage';
import { DataCleaningPage } from './pages/DataCleaningPage';
import { DatasetGeneratorPage } from './pages/DatasetGeneratorPage';
import { ExportPage } from './pages/ExportPage';
import { HistoryPage } from './pages/HistoryPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { SettingsPage } from './pages/SettingsPage';

type PageId =
  | 'dashboard'
  | 'new-project'
  | 'url-manager'
  | 'extraction'
  | 'preview'
  | 'cleaning'
  | 'generator'
  | 'export'
  | 'history'
  | 'analytics'
  | 'settings';

const NAV_GROUPS: {
  group: string;
  items: { id: PageId; label: string; icon: typeof LayoutDashboard }[];
}[] = [
  {
    group: 'Overview',
    items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    group: 'Scraping Pipeline',
    items: [
      { id: 'new-project', label: 'New Scraping Project', icon: FolderPlus },
      { id: 'url-manager', label: 'Website URL Manager', icon: Globe },
      { id: 'extraction', label: 'Data Extraction', icon: Play },
      { id: 'preview', label: 'Data Preview', icon: Eye },
    ],
  },
  {
    group: 'Dataset Studio',
    items: [
      { id: 'cleaning', label: 'Data Cleaning', icon: Sparkles },
      { id: 'generator', label: 'Dataset Generator', icon: Table2 },
      { id: 'export', label: 'Export Dataset', icon: Download },
    ],
  },
  {
    group: 'Operations',
    items: [
      { id: 'history', label: 'Scraping History', icon: History },
      { id: 'analytics', label: 'Analytics & Reports', icon: BarChart3 },
      { id: 'settings', label: 'Settings / Profile', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Home / Dashboard',
  'new-project': 'New Scraping Project',
  'url-manager': 'Website URL Manager',
  extraction: 'Data Extraction',
  preview: 'Data Preview',
  cleaning: 'Data Cleaning',
  generator: 'Dataset Generator',
  export: 'Export Dataset',
  history: 'Scraping History',
  analytics: 'Analytics & Reports',
  settings: 'Settings / Profile',
};

const DEFAULT_AVATAR_URL = '/src/assets/images/avatar_data_engineer_1794756261519.jpg';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'WS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('dashboard');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('webscrape_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [avatarUrl, setAvatarUrl] = useState<string>(DEFAULT_AVATAR_URL);
  const [userName, setUserName] = useState<string>('Elena Vance');
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [toast, setToast] = useState<{
    id: number;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('webscrape_theme', theme);
  }, [theme]);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        if (s.theme === 'dark' || s.theme === 'light') {
          setTheme(s.theme);
        }
        if (typeof s.avatar_url === 'string') {
          setAvatarUrl(s.avatar_url);
          setAvatarFailed(false);
        }
        if (s.user_name) {
          setUserName(s.user_name);
        }
      })
      .catch(() => {
        // fallback to localStorage
      });
  }, []);

  const notify = (type: 'success' | 'error', message: string) => {
    const id = Date.now();
    setToast({ id, type, message });
    setTimeout(() => {
      setToast((prev) => (prev && prev.id === id ? null : prev));
    }, 5000);
  };

  const handleToggleTheme = (next?: 'light' | 'dark') => {
    const resolved = next || (theme === 'dark' ? 'light' : 'dark');
    setTheme(resolved);
    api.updateSettings({ theme: resolved }).catch(() => {});
  };

  const navigate = (page: string) => {
    setActivePage(page as PageId);
    setSidebarOpen(false);
  };

  const handleSelectProjectForAction = (projectId: number, page: string) => {
    setSelectedProjectId(projectId);
    setActivePage(page as PageId);
    setSidebarOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            onClick={() => navigate('dashboard')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <Database className="w-4 h-4" />
            </span>
            <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              WebScrape
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((grp) => (
            <div key={grp.group} className="space-y-1">
              <div className="px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {grp.group}
              </div>
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, Theme + Primary CTA + Profile on right */}
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              aria-label="Open navigation"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 truncate">
              <button
                type="button"
                onClick={() => navigate('dashboard')}
                className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
              >
                WebScrape
              </button>
              <span aria-hidden="true">/</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {PAGE_TITLES[activePage]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => handleToggleTheme()}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => navigate('new-project')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Project
            </button>

            <button
              type="button"
              onClick={() => navigate('settings')}
              title="Settings & Profile"
              className="w-8 h-8 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {avatarUrl && !avatarFailed ? (
                <img
                  src={avatarUrl}
                  alt={userName}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="w-full h-full bg-blue-600 text-white text-xs font-semibold flex items-center justify-center">
                  {getInitials(userName)}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {activePage === 'dashboard' && (
            <DashboardPage
              onNavigate={navigate}
              onSelectProjectForAction={handleSelectProjectForAction}
              notify={notify}
            />
          )}
          {activePage === 'new-project' && (
            <NewProjectPage
              notify={notify}
              onCreated={(projectId, autoRun) => {
                setSelectedProjectId(projectId);
                navigate(autoRun ? 'preview' : 'url-manager');
              }}
            />
          )}
          {activePage === 'url-manager' && (
            <UrlManagerPage
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onNavigate={navigate}
              notify={notify}
            />
          )}
          {activePage === 'extraction' && (
            <ExtractionPage
              selectedProjectId={selectedProjectId}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onNavigate={navigate}
              notify={notify}
            />
          )}
          {activePage === 'preview' && (
            <DataPreviewPage
              selectedProjectId={selectedProjectId}
              onSelectProject={setSelectedProjectId}
              onNavigate={navigate}
              notify={notify}
            />
          )}
          {activePage === 'cleaning' && (
            <DataCleaningPage
              selectedProjectId={selectedProjectId}
              onSelectProject={(id) => setSelectedProjectId(id)}
              onNavigate={navigate}
              notify={notify}
            />
          )}
          {activePage === 'generator' && (
            <DatasetGeneratorPage
              selectedProjectId={selectedProjectId}
              onNavigate={navigate}
              notify={notify}
            />
          )}
          {activePage === 'export' && (
            <ExportPage selectedProjectId={selectedProjectId} notify={notify} />
          )}
          {activePage === 'history' && (
            <HistoryPage
              onSelectProjectForAction={handleSelectProjectForAction}
              notify={notify}
            />
          )}
          {activePage === 'analytics' && <AnalyticsPage notify={notify} />}
          {activePage === 'settings' && (
            <SettingsPage
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onSettingsUpdated={(updated) => {
                setAvatarUrl(updated.avatar_url);
                setUserName(updated.user_name);
                setAvatarFailed(false);
              }}
              notify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 shadow-lg flex items-start gap-2.5 text-xs ${
            toast.type === 'success'
              ? 'bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-800 text-slate-900 dark:text-slate-100'
              : 'bg-white dark:bg-slate-900 border-rose-300 dark:border-rose-800 text-slate-900 dark:text-slate-100'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
