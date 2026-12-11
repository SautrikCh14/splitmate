import { Link } from 'react-router-dom';
import Panel from '../ui/Panel';
import MonthlyChart from '../analytics/MonthlyChart';
import CategoryBreakdown from '../analytics/CategoryBreakdown';
import PanelHeader from './PanelHeader';

// The dashboard's two charts, from real spending over the last six months.
export default function SpendingCharts({ analytics }) {
  const { monthly, categories, currency, totals } = analytics;

  if (totals.expenseCount === 0) {
    return (
      <Panel>
        <PanelHeader title="Spending" to="/analytics" linkLabel="Analytics" />
        <p className="mt-4 text-sm text-muted">
          Nothing spent in the last six months yet.{' '}
          <Link to="/expenses/new" className="font-medium text-accent-strong underline">
            Add an expense
          </Link>{' '}
          to see your spending here.
        </p>
      </Panel>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      <Panel className="lg:col-span-7">
        <PanelHeader title="Spending by month" to="/analytics" linkLabel="Analytics" />
        <div className="mt-4">
          <MonthlyChart monthly={monthly} currency={currency} />
        </div>
      </Panel>
      <Panel className="lg:col-span-5">
        <PanelHeader title="By category" to="/analytics" linkLabel="Analytics" />
        <div className="mt-4">
          <CategoryBreakdown categories={categories} currency={currency} />
        </div>
      </Panel>
    </div>
  );
}