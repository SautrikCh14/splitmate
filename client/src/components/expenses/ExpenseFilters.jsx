import Panel from '../ui/Panel';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Button from '../ui/Button';
import { CATEGORY_OPTIONS } from '../../utils/expenseForm';
import { dateProblem, SORT_OPTIONS } from '../../utils/expenseFilters';

export default function ExpenseFilters({
  filters,
  searchValue,
  onSearch,
  groups,
  members,
  onChange,
  onClear,
  active,
  rangeInvalid,
}) {
  return (
    <Panel className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          label="Search"
          type="search"
          name="search"
          autoComplete="off"
          placeholder="Search descriptions"
          value={searchValue}
          onChange={(event) => onSearch(event.target.value)}
          className="sm:col-span-2"
        />

        <Select
          label="Group"
          value={filters.group}
          onChange={(event) => onChange({ group: event.target.value, paidBy: '' })}
        >
          <option value="">All groups</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </Select>

        <Select
          label="Paid by"
          value={filters.paidBy}
          onChange={(event) => onChange({ paidBy: event.target.value })}
          disabled={!filters.group}
        >
          <option value="">{filters.group ? 'Anyone' : 'Choose a group first'}</option>
          {members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </Select>

        <Select label="Category" value={filters.category} onChange={(event) => onChange({ category: event.target.value })}>
          <option value="">All categories</option>
          {CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>

        <Input
          label="From"
          type="date"
          name="from"
          value={filters.from}
          onChange={(event) => onChange({ from: event.target.value })}
          error={dateProblem(filters.from) || undefined}
        />

        <Input
          label="To"
          type="date"
          name="to"
          value={filters.to}
          onChange={(event) => onChange({ to: event.target.value })}
          error={dateProblem(filters.to) || (rangeInvalid ? 'The end date must not be before the start date' : undefined)}
        />

        <Select label="Sort by" value={filters.sort} onChange={(event) => onChange({ sort: event.target.value })}>
          {SORT_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>

      {active && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          Clear filters
        </Button>
      )}
    </Panel>
  );
}