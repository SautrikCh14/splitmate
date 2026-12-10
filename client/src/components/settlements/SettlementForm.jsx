import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Users } from 'lucide-react';
import { toast } from 'sonner';
import Panel from '../ui/Panel';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Textarea from '../ui/Textarea';
import Button from '../ui/Button';
import { buttonClasses } from '../ui/buttonClasses';
import EmptyState from '../ui/EmptyState';
import Skeleton from '../ui/Skeleton';
import { useAuth } from '../../hooks/useAuth';
import { useQuery } from '../../hooks/useQuery';
import { getGroupBalances } from '../../services/balanceService';
import { listGroups } from '../../services/groupService';
import { createSettlement } from '../../services/settlementService';
import { buildSettlementPayload, emptySettlementForm, maxPayment, PAYMENT_METHOD_OPTIONS } from '../../utils/settlements';
import { formatMoney } from '../../utils/formatMoney';
import { toInputText } from '../../utils/money';
import { getErrorMessage, getFieldErrors } from '../../utils/apiError';

// Records a payment from one member to another. `prefill` comes from a "Settle up" link.
export default function SettlementForm({ prefill, onRecorded }) {
  const { user } = useAuth();
  const { data: groups, error: groupsError, loading: groupsLoading, reload: reloadGroups } = useQuery(listGroups);

  const [form, setForm] = useState(() => emptySettlementForm(prefill));
  const [serverErrors, setServerErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const groupId = form.groupId;
  const fetchBalances = useCallback(() => (groupId ? getGroupBalances(groupId) : Promise.resolve(null)), [groupId]);
  const { data: balances, error: balancesError, loading: balancesLoading } = useQuery(fetchBalances);
  const members = balances?.members ?? [];
  const currency = balances?.currency ?? 'INR';

  // Until someone else is chosen, the person recording the payment is the one who paid.
  const paidById = form.paidById || (members.some((member) => member.userId === user.id) ? user.id : '');
  const max = paidById && form.paidToId && members.length > 0 ? maxPayment(members, paidById, form.paidToId) : null;

  const built = buildSettlementPayload({ ...form, paidById }, max);
  const clientErrors = built.ok ? {} : built.errors;
  const amountTyped = form.amount !== '';
  const visibleClient = submitted ? clientErrors : amountTyped && clientErrors.amount ? { amount: clientErrors.amount } : {};
  const errors = { ...visibleClient, ...serverErrors };

  function update(changes) {
    setForm((current) => ({ ...current, ...changes }));
    setServerErrors({});
  }

  function changeGroup(id) {
    update({ groupId: id, paidById: '', paidToId: '' });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setSubmitted(true);
    setFormError('');
    if (!built.ok) return;

    setSubmitting(true);
    try {
      const settlement = await createSettlement(built.payload);
      toast.success(
        `Recorded ${formatMoney(settlement.amount, { currency: settlement.currency })} from ${settlement.paidBy.name} to ${settlement.paidTo.name}`
      );
      onRecorded(settlement);
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length > 0) setServerErrors(fieldErrors);
      else setFormError(getErrorMessage(error));
      setSubmitting(false);
    }
  }

  if (groupsLoading) {
    return (
      <Panel>
        <div aria-busy="true" role="status">
          <p className="sr-only">Loading your groups…</p>
          <Skeleton className="h-64 w-full" />
        </div>
      </Panel>
    );
  }

  if (groupsError) {
    return (
      <Panel>
        <div role="alert">
          <EmptyState icon={AlertCircle} title="We couldn’t load your groups" description={getErrorMessage(groupsError)}>
            <Button variant="secondary" onClick={reloadGroups}>
              Try again
            </Button>
          </EmptyState>
        </div>
      </Panel>
    );
  }

  if (groups.length === 0) {
    return (
      <Panel>
        <EmptyState icon={Users} title="No groups yet" description="Payments are recorded inside a group. Create one first.">
          <Link to="/groups/new" className={buttonClasses()}>
            Create a group
          </Link>
        </EmptyState>
      </Panel>
    );
  }

  const personOptions = members.map((member) => (
    <option key={member.userId} value={member.userId}>
      {member.name}
      {member.userId === user.id ? ' (you)' : ''}
    </option>
  ));

  let hint = null;
  if (max !== null) {
    hint =
      max > 0
        ? `Up to ${formatMoney(max, { currency })} can be recorded between them.`
        : 'There is nothing to settle between these two people.';
  }

  return (
    <Panel>
      <h2 className="font-display text-xl font-semibold">Record a payment</h2>
      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
        {formError && (
          <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
            {formError}
          </p>
        )}

        <Select label="Group" value={form.groupId} onChange={(event) => changeGroup(event.target.value)} error={errors.groupId}>
          <option value="">Choose a group</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </Select>

        {groupId && balancesLoading && (
          <div aria-busy="true" role="status">
            <p className="sr-only">Loading group members…</p>
            <Skeleton className="h-20 w-full" />
          </div>
        )}
        {groupId && balancesError && (
          <p role="alert" className="text-sm text-negative">
            {getErrorMessage(balancesError)}
          </p>
        )}

        {balances && (
          <>
            <div className="grid gap-5 sm:grid-cols-2">
              <Select label="Paid by" value={paidById} onChange={(event) => update({ paidById: event.target.value })} error={errors.paidById}>
                <option value="">Choose a person</option>
                {personOptions}
              </Select>
              <Select label="Paid to" value={form.paidToId} onChange={(event) => update({ paidToId: event.target.value })} error={errors.paidToId}>
                <option value="">Choose a person</option>
                {personOptions}
              </Select>
            </div>

            <div>
              <Input
                label={`Amount (${currency})`}
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                value={form.amount}
                onChange={(event) => update({ amount: event.target.value })}
                error={errors.amount}
                hint={!errors.amount && hint ? hint : undefined}
              />
              {max > 0 && (
                <Button variant="ghost" size="sm" className="mt-1" onClick={() => update({ amount: toInputText(max) })}>
                  Use the full amount
                </Button>
              )}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <Input label="Date" name="date" type="date" value={form.date} onChange={(event) => update({ date: event.target.value })} error={errors.date} />
              <Select label="Payment method" value={form.paymentMethod} onChange={(event) => update({ paymentMethod: event.target.value })} error={errors.paymentMethod}>
                {PAYMENT_METHOD_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </div>

            <Textarea label="Notes (optional)" name="notes" value={form.notes} onChange={(event) => update({ notes: event.target.value })} error={errors.notes} />

            <Button type="submit" size="lg" loading={submitting}>
              Record payment
            </Button>
          </>
        )}
      </form>
    </Panel>
  );
}