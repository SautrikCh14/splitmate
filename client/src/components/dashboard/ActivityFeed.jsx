import Panel from '../ui/Panel';
import PanelHeader from './PanelHeader';
import ActivityList from '../activity/ActivityList';

export default function ActivityFeed({ activities }) {
  return (
    <Panel className="lg:col-span-7">
      <PanelHeader title="Recent activity" to="/activity" />
      {activities.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Nothing has happened yet. Add an expense to get things going.</p>
      ) : (
        <div className="mt-4">
          <ActivityList activities={activities} />
        </div>
      )}
    </Panel>
  );
}