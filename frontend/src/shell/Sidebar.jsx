import { useEffect } from 'react';
import { ChevronsLeft, ChevronsRight, Menu, Sparkles, X } from 'lucide-react';
import { Link, useRouter } from './router.jsx';
import { NAV_GROUPS } from './nav.js';
import { BTN } from './ui.jsx';

const HEALTH = {
  checking: { dot: 'bg-amber-400', ring: 'bg-amber-400/40', text: 'text-amber-200', label: 'Connecting...' },
  online: { dot: 'bg-emerald-400', ring: 'bg-emerald-400/40', text: 'text-emerald-200', label: 'API online' },
  offline: { dot: 'bg-rose-400', ring: 'bg-rose-400/40', text: 'text-rose-200', label: 'API offline' },
};

export function HealthPill({ health, compact = false }) {
  const h = HEALTH[health.status] ?? HEALTH.checking;
  return (
    <div
      className={`flex items-center gap-2 rounded-full border border-slate-700/80 bg-slate-900/80 px-3 py-1.5 text-xs font-medium ${h.text}`}
      role="status"
      aria-live="polite"
      title={h.label}
    >
      <span className="relative flex h-2 w-2 shrink-0">
        {health.status !== 'offline' && (
          <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${h.ring}`} />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${h.dot}`} />
      </span>
      {!compact && <span className="truncate">{h.label}</span>}
      {!compact && health.status === 'online' && health.latencyMs != null && (
        <span className="ml-auto font-mono text-slate-400">{health.latencyMs} ms</span>
      )}
    </div>
  );
}

function BrandMark({ showText = true }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-500 shadow-lg shadow-emerald-500/25">
        <Sparkles className="h-[18px] w-[18px] text-slate-950" strokeWidth={2.5} />
      </div>
      {showText && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-[15px] font-semibold tracking-tight text-white">QueryForge</div>
          <div className="truncate font-mono text-[11px] text-slate-400">natural-language BI</div>
        </div>
      )}
    </div>
  );
}

function SidebarBody({ health, counts, collapsed, mobile, onToggleCollapsed, onNavigate }) {
  const { path } = useRouter();

  return (
    <>
      <div className={`flex items-center gap-3 px-4 py-4 ${collapsed ? 'justify-center px-2' : ''}`}>
        <BrandMark showText={!collapsed} />
        {mobile && (
          <button type="button" className={`${BTN} ml-auto !px-2 !py-2`} onClick={onNavigate} aria-label="Close navigation">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4" aria-label="Sections">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <div className="mb-2 px-3 font-mono text-[10px] font-semibold tracking-[0.14em] text-slate-500">
                {group.label}
              </div>
            )}
            {collapsed && <div className="mx-3 mb-2 border-t border-slate-800/80" />}
            <ul className="space-y-1">
              {group.items.map((item) => {
                const active = path === item.path;
                const Icon = item.icon;
                const count = item.badgeKey ? counts[item.badgeKey] ?? 0 : 0;
                return (
                  <li key={item.path}>
                    <Link
                      to={item.path}
                      onClick={onNavigate}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative flex items-center gap-3 rounded-xl border px-3 py-2 text-sm font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 ${
                        active
                          ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                          : 'border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                      } ${collapsed ? 'justify-center px-2' : ''}`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                      {!collapsed && count > 0 && (
                        <span
                          className={`ml-auto grid h-5 min-w-[20px] place-items-center rounded-full px-1.5 font-mono text-[11px] ${
                            active ? 'bg-emerald-400/20 text-emerald-200' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                      {collapsed && count > 0 && (
                        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-400" />
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="space-y-3 border-t border-slate-800/80 p-3">
        {collapsed ? (
          <div className="flex justify-center">
            <HealthPill health={health} compact />
          </div>
        ) : (
          <HealthPill health={health} />
        )}
        {!mobile && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            className={`${BTN} w-full`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        )}
      </div>
    </>
  );
}

export function MobileBar({ health, onOpen }) {
  return (
    <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-800/80 bg-slate-950/85 px-4 py-3 backdrop-blur-xl lg:hidden">
      <button type="button" className={`${BTN} !px-2 !py-2`} onClick={onOpen} aria-label="Open navigation">
        <Menu className="h-4 w-4" />
      </button>
      <BrandMark />
      <div className="ml-auto">
        <HealthPill health={health} compact />
      </div>
    </div>
  );
}

export default function Sidebar({ health, counts, collapsed, onToggleCollapsed, mobileOpen, onCloseMobile }) {
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => e.key === 'Escape' && onCloseMobile();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileOpen, onCloseMobile]);

  return (
    <>
      <aside
        aria-label="Primary navigation"
        className={`hidden shrink-0 flex-col border-r border-slate-800/80 bg-slate-950/80 backdrop-blur-xl transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <SidebarBody
          health={health}
          counts={counts}
          collapsed={collapsed}
          mobile={false}
          onToggleCollapsed={onToggleCollapsed}
          onNavigate={undefined}
        />
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 animate-fade-in bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <aside className="absolute left-0 top-0 flex h-full w-72 max-w-[85vw] flex-col border-r border-slate-800 bg-slate-950 shadow-2xl">
            <SidebarBody
              health={health}
              counts={counts}
              collapsed={false}
              mobile
              onToggleCollapsed={undefined}
              onNavigate={onCloseMobile}
            />
          </aside>
        </div>
      )}
    </>
  );
}
