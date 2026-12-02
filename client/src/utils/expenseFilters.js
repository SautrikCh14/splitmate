import { CATEGORY_OPTIONS } from './expenseForm';

export const PAGE_SIZE = 20;

export const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first', sortBy: 'date', order: 'desc' },
  { value: 'oldest', label: 'Oldest first', sortBy: 'date', order: 'asc' },
  { value: 'highest', label: 'Highest amount', sortBy: 'amount', order: 'desc' },
  { value: 'lowest', label: 'Lowest amount', sortBy: 'amount', order: 'asc' },
  { value: 'az', label: 'Description A–Z', sortBy: 'description', order: 'asc' },
  { value: 'za', label: 'Description Z–A', sortBy: 'description', order: 'desc' },
];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// A real calendar day between the years 2000 and 2100: the range the server accepts.
export function isUsableDate(value) {
  if (!DATE_PATTERN.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return false;
  return value >= '2000-01-01' && value <= '2100-12-31';
}

// A message for a date box whose value cannot be used, or '' when it is fine (or empty).
export function dateProblem(value) {
  return value && !isUsableDate(value) ? 'Choose a date between 2000 and 2100' : '';
}

// Reads the filters from the address bar. Anything unrecognised is ignored rather than
// sent to the server, so a mangled link can never cause an error page.
export function readFilters(searchParams) {
  const get = (key) => searchParams.get(key) ?? '';
  const page = Number.parseInt(get('page'), 10);
  const sort = get('sort');

  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    search: get('search').trim(),
    group: get('group'),
    category: CATEGORY_OPTIONS.some((option) => option.value === get('category')) ? get('category') : '',
    paidBy: get('paidBy'),
    from: DATE_PATTERN.test(get('from')) ? get('from') : '',
    to: DATE_PATTERN.test(get('to')) ? get('to') : '',
    sort: SORT_OPTIONS.some((option) => option.value === sort) ? sort : 'newest',
  };
}

// The address-bar form: only filters that differ from the defaults are written.
export function writeFilters(filters) {
  const params = new URLSearchParams();
  for (const key of ['search', 'group', 'category', 'paidBy', 'from', 'to']) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (filters.sort !== 'newest') params.set('sort', filters.sort);
  if (filters.page > 1) params.set('page', String(filters.page));
  return params;
}

export function hasActiveFilters(filters) {
  return Boolean(filters.search || filters.group || filters.category || filters.paidBy || filters.from || filters.to);
}

export function hasInvalidRange(filters) {
  return Boolean(isUsableDate(filters.from) && isUsableDate(filters.to) && filters.from > filters.to);
}

// True when the list should wait: a date that cannot be used, or an end before the start.
export function hasFilterProblem(filters) {
  return Boolean(dateProblem(filters.from) || dateProblem(filters.to) || hasInvalidRange(filters));
}

// The query string the server expects (blank filters are left out).
export function toApiQuery(filters) {
  const { sortBy, order } = SORT_OPTIONS.find((option) => option.value === filters.sort);
  return {
    page: filters.page,
    pageSize: PAGE_SIZE,
    ...(filters.search && { search: filters.search }),
    ...(filters.group && { groupId: filters.group }),
    ...(filters.category && { category: filters.category }),
    ...(filters.paidBy && { paidById: filters.paidBy }),
    ...(isUsableDate(filters.from) && { from: filters.from }),
    ...(isUsableDate(filters.to) && { to: filters.to }),
    sortBy,
    order,
  };
}