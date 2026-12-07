import Panel from '../ui/Panel';
import PanelHeader from './PanelHeader';
import PeopleList from '../balances/PeopleList';

const SHOWN = 3;

export default function OutstandingBalances({ owedToYou, youOwe }) {
  return (
    <Panel className="lg:col-span-5">
      <PanelHeader title="Outstanding balances" to="/balances" />
      <div className="mt-4 space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">Owed to you</p>
          <PeopleList people={owedToYou} direction="receive" emptyText="Nobody owes you anything." limit={SHOWN} />
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-muted">You owe</p>
          <PeopleList people={youOwe} direction="pay" emptyText="You don’t owe anyone." limit={SHOWN} />
        </div>
      </div>
    </Panel>
  );
}