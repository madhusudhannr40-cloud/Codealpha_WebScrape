import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Database, Moon, RotateCcw, Save, Sun, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import type { AppSettings } from '../types';

const DEFAULT_AVATAR_URL = '/src/assets/images/avatar_data_engineer_1794756261519.jpg';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'WS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function resizeImageToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image format.'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        resolve(canvas.toDataURL(mime, 0.88));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function SettingsPage({
  theme,
  onToggleTheme,
  onSettingsUpdated,
  notify,
}: {
  theme: 'light' | 'dark';
  onToggleTheme: (next: 'light' | 'dark') => void;
  onSettingsUpdated?: (updated: AppSettings) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [photoUrlInput, setPhotoUrlInput] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setImgFailed(false);
      })
      .catch((err) =>
        notify('error', err instanceof Error ? err.message : 'Failed to load settings')
      );
  }, []);

  const persistAvatar = async (nextAvatarUrl: string, successMsg: string) => {
    if (!settings) return;
    try {
      setUploadingPhoto(true);
      const updated = await api.updateSettings({ avatar_url: nextAvatarUrl });
      setSettings(updated);
      setImgFailed(false);
      onSettingsUpdated?.(updated);
      notify('success', successMsg);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update profile photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      notify('error', 'Please select a valid image file (PNG, JPG, WebP, or GIF).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      notify('error', 'Image must be smaller than 8 MB.');
      return;
    }
    try {
      setUploadingPhoto(true);
      const resizedDataUrl = await resizeImageToDataUrl(file, 256);
      await persistAvatar(resizedDataUrl, 'Profile photo updated.');
    } catch (err) {
      setUploadingPhoto(false);
      notify('error', err instanceof Error ? err.message : 'Failed to process image');
    }
  };

  const handleApplyPhotoUrl = async () => {
    const trimmed = photoUrlInput.trim();
    if (!trimmed) {
      notify('error', 'Enter a valid image URL.');
      return;
    }
    if (!/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
      notify('error', 'Image URL must start with http://, https://, or /.');
      return;
    }
    await persistAvatar(trimmed, 'Profile photo URL updated.');
    setPhotoUrlInput('');
    setShowUrlInput(false);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    try {
      setSaving(true);
      const updated = await api.updateSettings({ ...settings, theme });
      setSettings(updated);
      onSettingsUpdated?.(updated);
      notify('success', 'Settings & profile updated.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (!settings) {
    return <div className="p-8 text-sm text-slate-500">Loading settings...</div>;
  }

  const hasCustomOrDefaultAvatar = Boolean(settings.avatar_url) && !imgFailed;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Settings &amp; Profile
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your engineering profile, ethical scraper defaults, appearance, and database backend.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800"
      >
        {/* Profile */}
        <div className="p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="relative group shrink-0">
                {hasCustomOrDefaultAvatar ? (
                  <img
                    src={settings.avatar_url}
                    alt={settings.user_name}
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-16 h-16 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center text-lg">
                    {getInitials(settings.user_name)}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingPhoto}
                  title="Upload new profile photo"
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 flex items-center justify-center shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>

              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {settings.user_name}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {settings.role} · {settings.organization}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {uploadingPhoto ? 'Updating...' : 'Change Photo'}
              </button>
              <button
                type="button"
                onClick={() => setShowUrlInput((prev) => !prev)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Use Image URL
              </button>
              {settings.avatar_url !== DEFAULT_AVATAR_URL && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => persistAvatar(DEFAULT_AVATAR_URL, 'Restored default profile photo.')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  title="Restore default avatar"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </button>
              )}
              {settings.avatar_url && (
                <button
                  type="button"
                  disabled={uploadingPhoto}
                  onClick={() => persistAvatar('', 'Profile photo removed.')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors whitespace-nowrap"
                  title="Remove photo and show initials"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>

          {showUrlInput && (
            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                type="url"
                value={photoUrlInput}
                onChange={(e) => setPhotoUrlInput(e.target.value)}
                placeholder="https://example.com/avatar.jpg"
                className="flex-1 px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                disabled={uploadingPhoto}
                onClick={handleApplyPhotoUrl}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap"
              >
                Apply URL
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                value={settings.user_name}
                onChange={(e) => setSettings({ ...settings, user_name: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                value={settings.user_email}
                onChange={(e) => setSettings({ ...settings, user_email: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Organization
              </label>
              <input
                type="text"
                value={settings.organization}
                onChange={(e) => setSettings({ ...settings, organization: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Role
              </label>
              <input
                type="text"
                value={settings.role}
                onChange={(e) => setSettings({ ...settings, role: e.target.value })}
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>

        {/* Scraper Compliance Defaults */}
        <div className="p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Ethical Scraping Defaults
          </h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Default User-Agent Header
            </label>
            <input
              type="text"
              value={settings.default_user_agent}
              onChange={(e) => setSettings({ ...settings, default_user_agent: e.target.value })}
              className="w-full px-3.5 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Request Timeout (ms)
              </label>
              <input
                type="number"
                min={2000}
                max={30000}
                value={settings.default_timeout_ms}
                onChange={(e) =>
                  setSettings({ ...settings, default_timeout_ms: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Default Rate Limit Delay (ms)
              </label>
              <input
                type="number"
                min={200}
                max={10000}
                value={settings.default_rate_limit_ms}
                onChange={(e) =>
                  setSettings({ ...settings, default_rate_limit_ms: Number(e.target.value) })
                }
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.respect_robots_default}
              onChange={(e) =>
                setSettings({ ...settings, respect_robots_default: e.target.checked })
              }
              className="rounded border-slate-300 text-blue-600"
            />
            Respect <code className="font-mono">robots.txt</code> by default for all new projects
          </label>
        </div>

        {/* Appearance & Database */}
        <div className="p-6 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Appearance &amp; Storage Architecture
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onToggleTheme('light')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors ${
                theme === 'light'
                  ? 'border-blue-600 bg-blue-50/50 text-blue-700'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light Mode
            </button>
            <button
              type="button"
              onClick={() => onToggleTheme('dark')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors ${
                theme === 'dark'
                  ? 'border-blue-500 bg-blue-950/40 text-blue-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark Mode
            </button>
          </div>

          <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Database className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              Active Engine: SQLite (data/webscrape.db) · PostgreSQL Ready
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              For production deployments using the Python FastAPI backend (`python_backend/database.py`), set `DATABASE_URL` to switch seamlessly to PostgreSQL:
            </p>
            <input
              type="text"
              value={settings.postgres_dsn_template}
              onChange={(e) =>
                setSettings({ ...settings, postgres_dsn_template: e.target.value })
              }
              className="w-full px-3 py-1.5 text-xs font-mono rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200"
            />
          </div>
        </div>

        <div className="px-6 py-4 flex justify-end bg-slate-50/70 dark:bg-slate-800/30 rounded-b-xl">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </form>
    </div>
  );
}
