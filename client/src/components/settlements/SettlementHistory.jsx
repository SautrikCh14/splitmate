import { useCallback, useState } from 'react';
import { AlertCircle, History } from 'lucide-react';
import { toast } from 'sonner';
import Panel from '../ui/Panel';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import EmptyState from '../ui/EmptyState';
import Pagination from '../ui/Pagination';
import Skeleton from '../ui/Skeleton';
import { useQuery } from '../../hooks/useQuery';
import { listSettlements, voidSettlement } from '../../services/settlementService';
import { formatCalendarDate } from '../../utils/formatDate';
import { formatMoney } from '../../utils/formatMoney';
import { methodLabel } from '../../utils/settlements';
import { getErrorMessage } from '../../utils/apiError';
import { cn } from '../../utils/cn';

const PAGE_SIZE = 10;
const headClass = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-widest text-muted';

// Every payment in the person's groups, newest first. A cancelled payment stays in the list.
export default function SettlementHistory({ onChanged }) {
  const [page, setPage] = useState(1);
  const fetchList = useCallback(() => listSettlements({ page, pageSize: PAGE_SIZE }), [page]);
  const { data, error, loading, previousData, reload } = useQuery(fetchList);
  const [target, setTarget] = useState(null);

  const shown = data ?? previousData;

  async function handleCancel() {
    await voidSettlement(target.id);
    toast.success('Payment cancelled');
    setTarget(null);
    onChanged();
  }

  let content;
  if (error) {
    content = (
      <div role="alert">
        <EmptyState icon={AlertCircle} title="We couldn’t load the payments" description={getErrorMessage(error)}>
          <Button variant="secondary" onClick={reload}>
            Try again
          </Button>
        </EmptyState>
      </div>
    );
  } else if (!shown) {
    content = (
      <div aria-busy="true" role="status" className="space-y-3">
        <p className="sr-only">Loading payments…</p>
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  } else if (shown.pagination.total === 0) {
    content = (
      <EmptyState icon={History} title="No payments yet" description="When someone pays someone back, record it here and the balances update." />
    );
  } else {
    content = (
      <div className={cn('overflow-x-auto', loading && 'opacity-60 transition')} aria-busy={loading}>
        <table className="w-full min-w-[44rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line">
              <th scope="col" className={headClass}>Date</th>
              <th scope="col" className={headClass}>Payment</th>
              <th scope="col" className={headClass}>Group</th>
              <th scope="col" className={headClass}>Method</th>
              <th scope="col" className={`${headClass} text-right`}>Amount</th>
              <th scope="col" className={headClass}><span className="sr-only">Status and actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {shown.settlements.map((settlement) => {
              const cancelled = settlement.status === 'VOIDED';
              return (
                <tr key={settlement.id} className={cn(cancelled && 'text-muted')}>
                  <td className="whitespace-nowrap px-3 py-3">{formatCalendarDate(settlement.date)}</td>
                  <td className="px-3 py-3">
                    <span className="font-medium">{settlement.paidBy.name}</span> paid{' '}
                    <span className="font-medium">{settlement.paidTo.name}</span>
                    {settlement.notes && <span className="block text-xs text-muted">{settlement.notes}</span>}
                  </td>
                  <td className="px-3 py-3">{settlement.groupName}</td>
                  <td className="px-3 py-3">{methodLabel(settlement.paymentMethod)}</td>
                  <td className={cn('whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums', cancelled && 'line-through')}>
                    {formatMoney(settlement.amount, { currency: settlement.currency })}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">
                    {cancelled && <Badge tone="negative">Cancelled</Badge>}
                    {settlement.canVoid && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setTarget(settlement)}
                        aria-label={`Cancel the payment from ${settlement.paidBy.name} to ${settlement.paidTo.name}`}
                      >
                        Cancel payment
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <Panel className="space-y-5">
      <h2 className="font-display text-xl font-semibold">Payment history</h2>
      {content}
      {shown && !error && shown.pagination.total > 0 && (
        <Pagination
          page={shown.pagination.page}
          totalPages={shown.pagination.totalPages}
          total={shown.pagination.total}
          onPage={setPage}
          singular="payment"
          plural="payments"
        />
      )}

      <ConfirmDialog
        open={target !== null}
        onClose={() => setTarget(null)}
        onConfirm={handleCancel}
        title="Cancel this payment?"
        description={
          target
            ? `${target.paidBy.name} paid ${target.paidTo.name} ${formatMoney(target.amount, { currency: target.currency })}. Cancelling it brings the debt back. The payment stays in the history, marked as cancelled.`
            : undefined
        }
        confirmLabel="Cancel payment"
      />
    </Panel>
  );
}