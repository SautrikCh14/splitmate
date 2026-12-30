import {
  LayoutDashboard,
  Users,
  Receipt,
  Scale,
  HandCoins,
  Repeat,
  TrendingUp,
  History,
} from 'lucide-react';

export const navItems = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, mobile: true },
  { to: '/groups', label: 'Groups', icon: Users, mobile: true },
  { to: '/expenses', label: 'Expenses', icon: Receipt, mobile: true },
  { to: '/balances', label: 'Balances', icon: Scale, mobile: true },
  { to: '/settlements', label: 'Settlements', icon: HandCoins, mobile: false },
  { to: '/recurring', label: 'Recurring', icon: Repeat, mobile: false },
  { to: '/analytics', label: 'Analytics', icon: TrendingUp, mobile: true },
  { to: '/activity', label: 'Activity', icon: History, mobile: false },
];