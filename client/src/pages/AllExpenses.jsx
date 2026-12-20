import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, Plus, Receipt, Repeat, SearchX } from 'lucide-react';
import PageHeader from '../components/layout/PageHeader';
import Panel from '../components/ui/Panel';
import Button from '../components/ui/Button';
import { buttonClasses } from '../components/ui/buttonClasses';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import Pagination from '../components/ui/Pagination';
import ExpenseFilters from '../components/expenses/ExpenseFilters';
import ExpenseTable from '../components/expenses/ExpenseTable';
import ExportButton from '../components/exports/ExportButton';
import { useQuery } from '../hooks/useQuery';
import { listExpenses } from '../services/expenseService';
import { exportExpenses } from '../services/exportService';
import { getGroup, listGroups } from '../services/groupService';
import {
  hasActiveFilters,
  hasFilterProblem,
  hasInvalidRange,
  isUsableDate,
  readFilters,
  toApiQuery,
  writeFilters,
} from '../utils/expenseFilters';
import { getErrorMessage } from '../utils/apiError';

const SEARCH_DELAY = 400;

function ListSkeleton() {
  return (
    <div aria-busy="true" role="status">
      <p className="sr-only">Loading expenses…</p>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((row) => (
          <Skeleton key={row} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}

export default function AllExpenses() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => readFilters(searchParams), [searchParams]);
  const active = hasActiveFilters(filters);
  const rangeInvalid = hasInvalidRange(filters);
  const blocked = hasFilterProblem(filters);
  const exportParams = {
    groupId: filters.group,
    from: isUsableDate(filters.from) ? filters.from : '',
    to: isUsableDate(filters.to) ? filters.to : '',
  };

  const update = useCallback(
    (changes) => setSearchParams(writeFilters({ ...filters, page: 1, ...changes })),
    [filters, setSearchParams]
  );

  const [searchDraft, setSearchDraft] = useState(null);
  useEffect(() => {
    if (searchDraft === null) return undefined;
    const timer = setTimeout(() => {
      update({ search: searchDraft.trim() });
      setSearchDraft(null);
    }, SEARCH_DELAY);
    return () => clearTimeout(timer);
  }, [searchDraft, update]);

  const apiQuery = useMemo(() => toApiQuery(filters), [filters]);
  const fetchExpenses = useCallback(
    () => (blocked ? Promise.resolve(null) : listExpenses(apiQuery)),
    [apiQuery, blocked]
  );
  const { data, error, loading, previousData, reload } = useQuery(fetchExpenses);

  const { data: groups } = useQuery(listGroups);
  const fetchMembers = useCallback(
    () => (filters.group ? getGroup(filters.group) : Promise.resolve(null)),
    [filters.group]
  );
  const { data: filterGroup } = useQuery(fetchMembers);

  const shown = data ?? previousData;
  const refreshing = loading && Boolean(shown);

  let content;
  if (blocked) {
    content = <p className="py-6 text-center text-sm text-muted">Fix the dates to see expenses.</p>;
  } else if (error) {
    content = (
      <div role="alert">
        <EmptyState icon={AlertCircle} title="We couldn’t load expenses" description={getErrorMessage(error)}>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </EmptyState>
      </div>
    );
  } else if (!shown) {
    content = <ListSkeleton />;
  } else if (shown.expenses.length === 0 && shown.pagination.total === 0 && active) {
    content = (
      <EmptyState icon={SearchX} title="No expenses match these filters" description="Try a different search, or clear the filters.">
        <Button variant="secondary" onClick={() => setSearchParams(new URLSearchParams())}>
          Clear filters
        </Button>
      </EmptyState>
    );
  } else if (shown.expenses.length === 0 && shown.pagination.total === 0) {
    content = (
      <EmptyState icon={Receipt} title="No expenses yet" description="Add the first shared expense to start tracking who owes whom.">
        <Link to="/expenses/new" className={buttonClasses()}>
          Add expense
        </Link>
      </EmptyState>
    );
  } else if (shown.expenses.length === 0) {
    content = (
      <EmptyState icon={SearchX} title="Nothing on this page" description="There are fewer pages than that.">
        <Button variant="secondary" onClick={() => update({ page: 1 })}>
          Go to the first page
        </Button>
      </EmptyState>
    );
  } else {
    content = (
      <div className={refreshing ? 'opacity-60 transition' : 'transition'} aria-busy={refreshing}>
        <ExpenseTable expenses={shown.expenses} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Your expenses"
        title="All expenses"
        description="Every shared expense from every group you are in, with your share of each."
      >
                <Link to="/recurring" className={buttonClasses({ variant: 'secondary' })}>
          <Repeat className="h-4 w-4" aria-hidden="true" />
          Recurring
        </Link>
        <ExportButton
          title="Downloads every expense in the selected group and dates"
          disabled={blocked}
          onExport={() => exportExpenses(exportParams)}
        />
        <Link
          to={filters.group ? `/expenses/new?group=${encodeURIComponent(filters.group)}` : '/expenses/new'}
          className={buttonClasses()}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add expense
        </Link>
      </PageHeader>

      <ExpenseFilters
        filters={filters}
        searchValue={searchDraft ?? filters.search}
        onSearch={setSearchDraft}
        groups={groups ?? []}
        members={filterGroup?.members ?? []}
        onChange={update}
        onClear={() => {
          setSearchDraft(null);
          setSearchParams(new URLSearchParams());
        }}
        active={active}
        rangeInvalid={rangeInvalid}
      />

      <Panel className="space-y-5">
        {content}
        {shown && !error && !blocked && shown.pagination.total > 0 && (
          <Pagination
            page={shown.pagination.page}
            totalPages={shown.pagination.totalPages}
            total={shown.pagination.total}
            onPage={(page) => update({ page })}
          />
        )}
      </Panel>
    </div>
  );
}