import { Bookmark, Database, History, LayoutDashboard, Network, Settings, ShieldCheck, Terminal } from 'lucide-react';

export const NAV_GROUPS = [
  {
    label: 'WORKSPACE',
    items: [
      { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, badgeKey: null },
      { path: '/query', label: 'Query Analyzer', icon: Terminal, badgeKey: null },
      { path: '/data-sources', label: 'Data Sources', icon: Database, badgeKey: 'datasets' },
      { path: '/schema', label: 'Schema Explorer', icon: Network, badgeKey: null },
    ],
  },
  {
    label: 'LIBRARY & GOVERNANCE',
    items: [
      { path: '/history', label: 'Query History', icon: History, badgeKey: 'history' },
      { path: '/saved', label: 'Saved Queries', icon: Bookmark, badgeKey: 'saved' },
      { path: '/security', label: 'Security Center', icon: ShieldCheck, badgeKey: null },
      { path: '/settings', label: 'Settings', icon: Settings, badgeKey: null },
    ],
  },
];

export const ROUTE_LABELS = Object.fromEntries(NAV_GROUPS.flatMap((g) => g.items).map((i) => [i.path, i.label]));
