import { addDays } from '../utils/recurrence.js';

export const DEMO_PASSWORD = 'Demo@1234';

const USERS = [
  { key: 'eren', name: 'Eren Yeager', email: 'eren@example.com' },
  { key: 'mikasa', name: 'Mikasa Ackerman', email: 'mikasa@example.com' },
  { key: 'armin', name: 'Armin Arlert', email: 'armin@example.com' },
  { key: 'levi', name: 'Levi Ackerman', email: 'levi@example.com' },
];

const everyone = (keys) => keys.map((user) => ({ user }));
const withValues = (pairs) => pairs.map(([user, value]) => ({ user, value }));

export function buildDemoPlan(today) {
  const day = (daysAgo) => addDays(today, -daysAgo);

  const goa = {
    key: 'goa',
    name: 'Goa Trip',
    currency: 'INR',
    owner: 'eren',
    members: [{ user: 'mikasa', role: 'ADMIN' }, { user: 'armin' }, { user: 'levi' }],
    expenses: [
      { key: 'goa-cabs', date: day(82), paidBy: 'eren', description: 'Airport cabs', amount: 215000, category: 'TRAVEL', splitType: 'PERCENTAGE', participants: withValues([['eren', 4000], ['mikasa', 2000], ['armin', 2000], ['levi', 2000]]) },
      { key: 'goa-hotel', date: day(82), paidBy: 'eren', description: 'Beach hotel, 6 nights', amount: 2400000, category: 'ACCOMMODATION', splitType: 'EQUAL', participants: everyone(['eren', 'mikasa', 'armin', 'levi']) },
      { key: 'goa-scooters', date: day(81), paidBy: 'armin', description: 'Scooter rental', amount: 480000, category: 'TRAVEL', splitType: 'SHARES', participants: withValues([['eren', 1], ['mikasa', 1], ['armin', 2], ['levi', 2]]), notes: 'Armin and Levi each took a scooter' },
      { key: 'goa-shack', date: day(80), paidBy: 'mikasa', description: 'Beach shack dinner', amount: 364000, category: 'FOOD', splitType: 'EQUAL', participants: everyone(['eren', 'mikasa', 'armin', 'levi']) },
      { key: 'goa-spa', date: day(79), paidBy: 'levi', description: 'Spa day', amount: 600000, category: 'ENTERTAINMENT', splitType: 'EXACT', participants: withValues([['mikasa', 250000], ['levi', 350000]]) },
      { key: 'goa-snacks', date: day(78), paidBy: 'armin', description: 'Groceries and snacks', amount: 127550, category: 'GROCERIES', splitType: 'EQUAL', participants: everyone(['eren', 'armin', 'levi']) },
      { key: 'goa-farewell', date: day(77), paidBy: 'eren', description: 'Farewell dinner', amount: 520000, category: 'FOOD', splitType: 'EQUAL', participants: everyone(['eren', 'mikasa', 'armin', 'levi']) },
    ],
    recurring: [],
    settlements: [
      { date: day(60), from: 'mikasa', to: 'eren', amount: 500000, method: 'UPI' },
      { date: day(55), from: 'armin', to: 'eren', amount: 250000, method: 'CASH' },
      { date: day(50), from: 'levi', to: 'eren', amount: 300000, method: 'BANK_TRANSFER', voided: true },
      { date: day(40), from: 'levi', to: 'eren', amount: 400000, method: 'UPI' },
    ],
    comments: [
      { on: 'goa-hotel', by: 'mikasa', text: 'Booked! I will send everyone the receipt.' },
      { on: 'goa-scooters', by: 'armin', text: 'Worth every rupee.' },
      { on: 'goa-spa', by: 'eren', text: 'Next time I am joining.' },
    ],
  };

  const flat = {
    key: 'flat',
    name: 'Flat 4B',
    currency: 'INR',
    owner: 'mikasa',
    members: [{ user: 'eren' }, { user: 'levi' }],
    expenses: [
      { key: 'flat-power-1', date: day(95), paidBy: 'eren', description: 'Electricity bill', amount: 186000, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']) },
      { key: 'flat-power-2', date: day(65), paidBy: 'eren', description: 'Electricity bill', amount: 214500, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']) },
      { key: 'flat-power-3', date: day(35), paidBy: 'eren', description: 'Electricity bill', amount: 198000, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']) },
      { key: 'flat-groceries-1', date: day(50), paidBy: 'levi', description: 'Weekly groceries', amount: 243000, category: 'GROCERIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']) },
      { key: 'flat-groceries-2', date: day(28), paidBy: 'mikasa', description: 'Weekly groceries', amount: 189000, category: 'GROCERIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']) },
      { key: 'flat-gas', date: day(12), paidBy: 'mikasa', description: 'Gas cylinder', amount: 115000, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']) },
    ],
    recurring: [
      { by: 'mikasa', description: 'Rent', amount: 3000000, paidBy: 'mikasa', category: 'ACCOMMODATION', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']), frequency: 'MONTHLY', startDate: day(20) },
      { by: 'eren', description: 'WiFi', amount: 79900, paidBy: 'eren', category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']), frequency: 'MONTHLY', startDate: day(5) },
      { by: 'levi', description: 'Netflix', amount: 64900, paidBy: 'levi', category: 'ENTERTAINMENT', splitType: 'EQUAL', participants: everyone(['mikasa', 'eren', 'levi']), frequency: 'MONTHLY', startDate: day(10), paused: true },
    ],
    settlements: [
      { date: day(14), from: 'eren', to: 'mikasa', amount: 500000, method: 'UPI' },
      { date: day(9), from: 'levi', to: 'mikasa', amount: 600000, method: 'UPI' },
    ],
    comments: [{ on: 'flat-gas', by: 'eren', text: 'I will pick up the next cylinder.' }],
  };

  const europe = {
    key: 'europe',
    name: 'Lisbon Weekend',
    currency: 'EUR',
    owner: 'eren',
    members: [{ user: 'mikasa' }],
    expenses: [
      { key: 'eu-hotel', date: day(40), paidBy: 'mikasa', description: 'Hotel in Alfama', amount: 42000, category: 'ACCOMMODATION', splitType: 'EQUAL', participants: everyone(['eren', 'mikasa']) },
      { key: 'eu-tram', date: day(40), paidBy: 'eren', description: 'Tram passes', amount: 3650, category: 'TRAVEL', splitType: 'EQUAL', participants: everyone(['eren', 'mikasa']) },
      { key: 'eu-dinner', date: day(39), paidBy: 'eren', description: 'Seafood dinner', amount: 8840, category: 'FOOD', splitType: 'EQUAL', participants: everyone(['eren', 'mikasa']) },
    ],
    recurring: [],
    settlements: [{ date: day(30), from: 'eren', to: 'mikasa', amount: 10000, method: 'BANK_TRANSFER' }],
    comments: [{ on: 'eu-hotel', by: 'eren', text: 'Lovely place, thanks for booking it.' }],
  };

  return { password: DEMO_PASSWORD, users: USERS, groups: [goa, flat, europe] };
}

export function countPlan(plan) {
  const sum = (pick) => plan.groups.reduce((total, group) => total + pick(group), 0);
  return {
    users: plan.users.length,
    groups: plan.groups.length,
    expenses: sum((group) => group.expenses.length),
    recurring: sum((group) => group.recurring.length),
    settlements: sum((group) => group.settlements.length),
    comments: sum((group) => group.comments.length),
  };
}