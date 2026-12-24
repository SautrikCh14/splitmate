import { addDays } from '../utils/recurrence.js';

export const DEMO_PASSWORD = 'Demo@1234';

const USERS = [
  { key: 'aarav', name: 'Aarav Mehta', email: 'aarav@example.com' },
  { key: 'diya', name: 'Diya Kapoor', email: 'diya@example.com' },
  { key: 'kabir', name: 'Kabir Rao', email: 'kabir@example.com' },
  { key: 'meera', name: 'Meera Nair', email: 'meera@example.com' },
];

const everyone = (keys) => keys.map((user) => ({ user }));
const withValues = (pairs) => pairs.map(([user, value]) => ({ user, value }));

export function buildDemoPlan(today) {
  const day = (daysAgo) => addDays(today, -daysAgo);

  const goa = {
    key: 'goa',
    name: 'Goa Trip',
    currency: 'INR',
    owner: 'aarav',
    members: [{ user: 'diya', role: 'ADMIN' }, { user: 'kabir' }, { user: 'meera' }],
    expenses: [
      { key: 'goa-cabs', date: day(82), paidBy: 'aarav', description: 'Airport cabs', amount: 215000, category: 'TRAVEL', splitType: 'PERCENTAGE', participants: withValues([['aarav', 4000], ['diya', 2000], ['kabir', 2000], ['meera', 2000]]) },
      { key: 'goa-hotel', date: day(82), paidBy: 'aarav', description: 'Beach hotel, 6 nights', amount: 2400000, category: 'ACCOMMODATION', splitType: 'EQUAL', participants: everyone(['aarav', 'diya', 'kabir', 'meera']) },
      { key: 'goa-scooters', date: day(81), paidBy: 'kabir', description: 'Scooter rental', amount: 480000, category: 'TRAVEL', splitType: 'SHARES', participants: withValues([['aarav', 1], ['diya', 1], ['kabir', 2], ['meera', 2]]), notes: 'Kabir and Meera each took a scooter' },
      { key: 'goa-shack', date: day(80), paidBy: 'diya', description: 'Beach shack dinner', amount: 364000, category: 'FOOD', splitType: 'EQUAL', participants: everyone(['aarav', 'diya', 'kabir', 'meera']) },
      { key: 'goa-spa', date: day(79), paidBy: 'meera', description: 'Spa day', amount: 600000, category: 'ENTERTAINMENT', splitType: 'EXACT', participants: withValues([['diya', 250000], ['meera', 350000]]) },
      { key: 'goa-snacks', date: day(78), paidBy: 'kabir', description: 'Groceries and snacks', amount: 127550, category: 'GROCERIES', splitType: 'EQUAL', participants: everyone(['aarav', 'kabir', 'meera']) },
      { key: 'goa-farewell', date: day(77), paidBy: 'aarav', description: 'Farewell dinner', amount: 520000, category: 'FOOD', splitType: 'EQUAL', participants: everyone(['aarav', 'diya', 'kabir', 'meera']) },
    ],
    recurring: [],
    settlements: [
      { date: day(60), from: 'diya', to: 'aarav', amount: 500000, method: 'UPI' },
      { date: day(55), from: 'kabir', to: 'aarav', amount: 250000, method: 'CASH' },
      { date: day(50), from: 'meera', to: 'aarav', amount: 300000, method: 'BANK_TRANSFER', voided: true },
      { date: day(40), from: 'meera', to: 'aarav', amount: 400000, method: 'UPI' },
    ],
    comments: [
      { on: 'goa-hotel', by: 'diya', text: 'Booked! I will send everyone the receipt.' },
      { on: 'goa-scooters', by: 'kabir', text: 'Worth every rupee.' },
      { on: 'goa-spa', by: 'aarav', text: 'Next time I am joining.' },
    ],
  };

  const flat = {
    key: 'flat',
    name: 'Flat 4B',
    currency: 'INR',
    owner: 'diya',
    members: [{ user: 'aarav' }, { user: 'meera' }],
    expenses: [
      { key: 'flat-power-1', date: day(95), paidBy: 'aarav', description: 'Electricity bill', amount: 186000, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']) },
      { key: 'flat-power-2', date: day(65), paidBy: 'aarav', description: 'Electricity bill', amount: 214500, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']) },
      { key: 'flat-power-3', date: day(35), paidBy: 'aarav', description: 'Electricity bill', amount: 198000, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']) },
      { key: 'flat-groceries-1', date: day(50), paidBy: 'meera', description: 'Weekly groceries', amount: 243000, category: 'GROCERIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']) },
      { key: 'flat-groceries-2', date: day(28), paidBy: 'diya', description: 'Weekly groceries', amount: 189000, category: 'GROCERIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']) },
      { key: 'flat-gas', date: day(12), paidBy: 'diya', description: 'Gas cylinder', amount: 115000, category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']) },
    ],
    recurring: [
      { by: 'diya', description: 'Rent', amount: 3000000, paidBy: 'diya', category: 'ACCOMMODATION', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']), frequency: 'MONTHLY', startDate: day(20) },
      { by: 'aarav', description: 'WiFi', amount: 79900, paidBy: 'aarav', category: 'UTILITIES', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']), frequency: 'MONTHLY', startDate: day(5) },
      { by: 'meera', description: 'Netflix', amount: 64900, paidBy: 'meera', category: 'ENTERTAINMENT', splitType: 'EQUAL', participants: everyone(['diya', 'aarav', 'meera']), frequency: 'MONTHLY', startDate: day(10), paused: true },
    ],
    settlements: [
      { date: day(14), from: 'aarav', to: 'diya', amount: 500000, method: 'UPI' },
      { date: day(9), from: 'meera', to: 'diya', amount: 600000, method: 'UPI' },
    ],
    comments: [{ on: 'flat-gas', by: 'aarav', text: 'I will pick up the next cylinder.' }],
  };

  const europe = {
    key: 'europe',
    name: 'Lisbon Weekend',
    currency: 'EUR',
    owner: 'aarav',
    members: [{ user: 'diya' }],
    expenses: [
      { key: 'eu-hotel', date: day(40), paidBy: 'diya', description: 'Hotel in Alfama', amount: 42000, category: 'ACCOMMODATION', splitType: 'EQUAL', participants: everyone(['aarav', 'diya']) },
      { key: 'eu-tram', date: day(40), paidBy: 'aarav', description: 'Tram passes', amount: 3650, category: 'TRAVEL', splitType: 'EQUAL', participants: everyone(['aarav', 'diya']) },
      { key: 'eu-dinner', date: day(39), paidBy: 'aarav', description: 'Seafood dinner', amount: 8840, category: 'FOOD', splitType: 'EQUAL', participants: everyone(['aarav', 'diya']) },
    ],
    recurring: [],
    settlements: [{ date: day(30), from: 'aarav', to: 'diya', amount: 10000, method: 'BANK_TRANSFER' }],
    comments: [{ on: 'eu-hotel', by: 'aarav', text: 'Lovely place, thanks for booking it.' }],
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