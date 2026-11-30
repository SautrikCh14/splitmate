import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle, Users } from 'lucide-react';
import { toast } from 'sonner';
import PageHeader from '../components/layout/PageHeader';
import Panel from '../components/ui/Panel';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Textarea from '../components/ui/Textarea';
import Button from '../components/ui/Button';
import { buttonClasses } from '../components/ui/buttonClasses';
import EmptyState from '../components/ui/EmptyState';
import Skeleton from '../components/ui/Skeleton';
import SplitMethodPicker from '../components/expenses/SplitMethodPicker';
import ParticipantList from '../components/expenses/ParticipantList';
import SplitPreview from '../components/expenses/SplitPreview';
import { useAuth } from '../hooks/useAuth';
import { useFetch } from '../hooks/useFetch';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { getGroup, listGroups } from '../services/groupService';
import { createExpense, previewExpense } from '../services/expenseService';
import { applyGroupDefaults, buildExpensePayload, CATEGORY_OPTIONS, emptyForm } from '../utils/expenseForm';
import { getErrorMessage, getFieldErrors } from '../utils/apiError';

const PREVIEW_DELAY = 400; // milliseconds to wait after typing stops before asking the server

const GENERAL_PREVIEW_KEYS = ['split', 'participants', 'amount', 'paidById', 'date', 'category', 'splitType', 'groupId'];

function ErrorBanner({ children }) {
  return (
    <p role="alert" className="rounded-control border border-negative px-4 py-3 text-sm text-negative">
      {children}
    </p>
  );
}

export default function AddExpense() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { data: groups, error: groupsError, loading: groupsLoading, reload: reloadGroups } = useFetch(listGroups);

  const [form, setForm] = useState(() => emptyForm(searchParams.get('group') ?? ''));
  const [groupState, setGroupState] = useState({ id: '', group: null, error: null });
  const [previewResult, setPreviewResult] = useState(null);
  const [serverErrors, setServerErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Load the chosen group's members. When they arrive, everyone is ticked and I am the payer.
  const groupId = form.groupId;
  useEffect(() => {
    if (!groupId) return undefined;
    let cancelled = false;

    getGroup(groupId)
      .then((group) => {
        if (cancelled) return;
        setGroupState({ id: groupId, group, error: null });
        setForm((current) =>
          current.groupId === groupId ? applyGroupDefaults(current, group.members, user.id) : current
        );
      })
      .catch((error) => {
        if (!cancelled) setGroupState({ id: groupId, group: null, error });
      });

    return () => {
      cancelled = true;
    };
  }, [groupId, user.id]);

  const group = groupState.id === groupId ? groupState.group : null;
  const groupLoadError = groupState.id === groupId ? groupState.error : null;
  const membersLoading = Boolean(groupId) && groupState.id !== groupId;
  const members = useMemo(() => group?.members ?? [], [group]);
  const currency = group?.currency ?? 'INR';

  // The strict version is what gets saved. The preview one tolerates a missing description.
  const strict = useMemo(() => buildExpensePayload(form, members), [form, members]);
  const lenient = useMemo(() => buildExpensePayload(form, members, { forPreview: true }), [form, members]);

  // Ask the server for the split a moment after typing stops. A reply is only shown if it
  // answers the form as it is now, so a slow reply can never overwrite a newer one.
  const previewJson = lenient.ok ? JSON.stringify(lenient.payload) : null;
  const debouncedJson = useDebouncedValue(previewJson, PREVIEW_DELAY);

  useEffect(() => {
    if (!debouncedJson) return undefined;
    let cancelled = false;

    previewExpense(JSON.parse(debouncedJson))
      .then((preview) => {
        if (!cancelled) setPreviewResult({ key: debouncedJson, preview });
      })
      .catch((error) => {
        if (!cancelled) setPreviewResult({ key: debouncedJson, error });
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedJson]);

  const currentPreview = previewJson && previewResult?.key === previewJson ? previewResult : null;
  const previewFieldErrors = currentPreview?.error ? getFieldErrors(currentPreview.error) : {};

  let previewStatus = 'ready';
  if (!lenient.ok) previewStatus = 'idle';
  else if (!currentPreview) previewStatus = 'loading';
  else if (currentPreview.error) previewStatus = 'error';

  let previewMessage = '';
  if (previewStatus === 'error') {
    const generalKey = GENERAL_PREVIEW_KEYS.find((key) => previewFieldErrors[key]);
    if (generalKey) previewMessage = previewFieldErrors[generalKey];
    else if (Object.keys(previewFieldErrors).length > 0) previewMessage = 'Some values need fixing.';
    else previewMessage = getErrorMessage(currentPreview.error, 'We couldn’t update the preview.');
  }

  const amounts = Object.fromEntries((currentPreview?.preview?.splits ?? []).map((split) => [split.userId, split.amount]));

  // Mistakes the person can fix: shown straight away for a value they have typed that is not
  // valid, and for everything else once they have pressed "Add expense".
  const visibleClientErrors = {};
  if (!strict.ok) {
    for (const [key, message] of Object.entries(strict.errors)) {
      const typedValue = members.some((member) => member.userId === key)
        ? (form.values[form.splitType][key] ?? '') !== ''
        : key === 'amount' && form.amount !== '';
      if (submitted || typedValue) visibleClientErrors[key] = message;
    }
  }
  const errors = { ...previewFieldErrors, ...visibleClientErrors, ...serverErrors };
  const splitProblem = visibleClientErrors.participants ?? serverErrors.participants ?? serverErrors.split;
  const banner = formError || serverErrors._form || serverErrors.splitType;

  function update(changes) {
    setForm((current) => ({ ...current, ...changes }));
    setServerErrors({});
  }

  function updateValue(userId, text) {
    setForm((current) => ({
      ...current,
      values: { ...current.values, [current.splitType]: { ...current.values[current.splitType], [userId]: text } },
    }));
    setServerErrors({});
  }

  function toggleParticipant(userId) {
    setForm((current) => {
      const nowSelected = !current.selected[userId];
      const needsShare = nowSelected && !current.values.SHARES[userId];
      return {
        ...current,
        selected: { ...current.selected, [userId]: nowSelected },
        values: needsShare
          ? { ...current.values, SHARES: { ...current.values.SHARES, [userId]: '1' } }
          : current.values,
      };
    });
    setServerErrors({});
  }

  function setEveryone(on) {
    setForm((current) => ({
      ...current,
      selected: Object.fromEntries(members.map((member) => [member.userId, on])),
    }));
  }

  function changeGroup(id) {
    // Keep what was typed, but the people belong to the old group, so they are reset.
    setForm((current) => ({
      ...emptyForm(id),
      description: current.description,
      amount: current.amount,
      date: current.date,
      category: current.category,
      notes: current.notes,
    }));
    setServerErrors({});
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return; // a second submit while the first is still running does nothing
    setSubmitted(true);
    setFormError('');
    if (!strict.ok) return;

    setSubmitting(true);
    try {
      const expense = await createExpense(strict.payload);
      toast.success(`Added “${expense.description}”`);
      navigate(`/groups/${expense.groupId}`);
    } catch (error) {
      const fieldErrors = getFieldErrors(error);
      if (Object.keys(fieldErrors).length > 0) setServerErrors(fieldErrors);
      else setFormError(getErrorMessage(error));
      setSubmitting(false);
    }
  }

  const header = (
    <PageHeader
      eyebrow="New expense"
      title="Add an expense"
      description="Record who paid and how it is split. You will see the exact split before you save."
    />
  );

  if (groupsLoading) {
    return (
      <div className="space-y-8">
        {header}
        <div aria-busy="true" role="status">
          <p className="sr-only">Loading your groups…</p>
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    );
  }

  if (groupsError) {
    return (
      <div className="space-y-8">
        {header}
        <Panel>
          <div role="alert">
            <EmptyState icon={AlertCircle} title="We couldn’t load your groups" description={getErrorMessage(groupsError)}>
              <Button variant="secondary" onClick={reloadGroups}>
                Try again
              </Button>
            </EmptyState>
          </div>
        </Panel>
      </div>
    );
  }

  if (groups.length === 0) {
    return (
      <div className="space-y-8">
        {header}
        <Panel>
          <EmptyState
            icon={Users}
            title="Create a group first"
            description="Expenses are shared inside a group. Create one, or join a friend’s with an invite code."
          >
            <Link to="/groups/new" className={buttonClasses()}>
              Create a group
            </Link>
          </EmptyState>
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {header}

      <form onSubmit={handleSubmit} noValidate className="grid gap-5 lg:grid-cols-12">
        <Panel className="space-y-5 lg:col-span-5">
          <h2 className="font-display text-xl font-semibold">Details</h2>
          {banner && <ErrorBanner>{banner}</ErrorBanner>}

          <Select label="Group" value={form.groupId} onChange={(event) => changeGroup(event.target.value)} error={errors.groupId}>
            <option value="">Choose a group</option>
            {groups.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>

          <Input
            label="Description"
            name="description"
            placeholder="Beach shack dinner"
            maxLength={120}
            value={form.description}
            onChange={(event) => update({ description: event.target.value })}
            error={errors.description}
          />

          <Input
            label={`Amount${group ? ` (${group.currency})` : ''}`}
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            value={form.amount}
            onChange={(event) => update({ amount: event.target.value })}
            error={errors.amount}
          />

          <Select
            label="Paid by"
            value={form.paidById}
            onChange={(event) => update({ paidById: event.target.value })}
            error={errors.paidById}
          >
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
                {member.userId === user.id ? ' (you)' : ''}
              </option>
            ))}
          </Select>

          <Input
            label="Date"
            name="date"
            type="date"
            value={form.date}
            onChange={(event) => update({ date: event.target.value })}
            error={errors.date}
          />

          <Select
            label="Category"
            value={form.category}
            onChange={(event) => update({ category: event.target.value })}
            error={errors.category}
          >
            {CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>

          <Textarea
            label="Notes (optional)"
            name="notes"
            value={form.notes}
            onChange={(event) => update({ notes: event.target.value })}
            error={errors.notes}
          />
        </Panel>

        <Panel className="space-y-6 lg:col-span-7">
          <h2 className="font-display text-xl font-semibold">Split</h2>

          {!groupId && <p className="text-sm text-muted">Choose a group to pick who shares this expense.</p>}
          {membersLoading && (
            <div aria-busy="true" role="status">
              <p className="sr-only">Loading group members…</p>
              <Skeleton className="h-48 w-full" />
            </div>
          )}
          {groupLoadError && (
            <ErrorBanner>
              {groupLoadError.response?.status === 404
                ? 'We couldn’t find that group. Choose another one.'
                : getErrorMessage(groupLoadError)}
            </ErrorBanner>
          )}

          {group && (
            <>
              <SplitMethodPicker value={form.splitType} onChange={(splitType) => update({ splitType })} />

              {splitProblem && <ErrorBanner>{splitProblem}</ErrorBanner>}

              <ParticipantList
                members={members}
                myUserId={user.id}
                splitType={form.splitType}
                selected={form.selected}
                values={form.values[form.splitType]}
                amounts={amounts}
                currency={currency}
                errors={errors}
                onToggle={toggleParticipant}
                onValueChange={updateValue}
                onSelectAll={() => setEveryone(true)}
                onClear={() => setEveryone(false)}
              />

              <SplitPreview
                status={previewStatus}
                preview={currentPreview?.preview}
                message={previewMessage}
                currency={currency}
                splitType={form.splitType}
              />
            </>
          )}
        </Panel>

        <div className="flex flex-wrap gap-3 lg:col-span-12">
          <Button type="submit" size="lg" loading={submitting}>
            Add expense
          </Button>
          <Link
            to={groupId ? `/groups/${groupId}` : '/groups'}
            className={buttonClasses({ variant: 'secondary', size: 'lg' })}
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}