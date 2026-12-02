import { useSearchParams } from 'react-router-dom';
import ExpenseForm from '../components/expenses/ExpenseForm';

export default function AddExpense() {
  const [searchParams] = useSearchParams();
  return <ExpenseForm initialGroupId={searchParams.get('group') ?? ''} />;
}