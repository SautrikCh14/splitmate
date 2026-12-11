import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../components/layout/PageHeader';
import SettlementForm from '../components/settlements/SettlementForm';
import SettlementHistory from '../components/settlements/SettlementHistory';
import { useAuth } from '../hooks/useAuth';
import { readSettleParams } from '../utils/settlements';

export default function Settlements() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [version, setVersion] = useState(0);

  const prefill = useMemo(() => readSettleParams(searchParams, user.id), [searchParams, user.id]);

  function refresh() {
    setSearchParams(new URLSearchParams(), { replace: true });
    setVersion((current) => current + 1);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Settle up"
        title="Payments"
        description="Record when someone pays someone back. Balances update straight away, and mistakes can be cancelled."
      />
      <SettlementForm key={`form-${version}-${searchParams.toString()}`} prefill={prefill} onRecorded={refresh} />
      <SettlementHistory key={`history-${version}`} onChanged={refresh} />
    </div>
  );
}