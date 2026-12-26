import { Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'sonner';
import AppShell from './components/layout/AppShell';
import ProtectedRoute from './components/auth/ProtectedRoute';
import PublicOnlyRoute from './components/auth/PublicOnlyRoute';
import PagePlaceholder from './pages/PagePlaceholder';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Groups from './pages/Groups';
import CreateGroup from './pages/CreateGroup';
import JoinGroup from './pages/JoinGroup';
import GroupDetails from './pages/GroupDetails';
import AddExpense from './pages/AddExpense';
import AllExpenses from './pages/AllExpenses';
import ExpenseDetails from './pages/ExpenseDetails';
import EditExpense from './pages/EditExpense';
import Settlements from './pages/Settlements';
import Analytics from './pages/Analytics';
import Activity from './pages/Activity';
import Settings from './pages/Settings';
import Recurring from './pages/Recurring';
import RecurringEditor from './pages/RecurringEditor';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import Balances from './pages/Balances';

export default function App() {
  return (
    <>
      <Routes>
        {/* Public pages */}
        <Route path="/" element={<Landing />} />
        
        <Route path="/contact" element={<PagePlaceholder title="Contact" />} />
        <Route path="/privacy" element={<PagePlaceholder title="Privacy Policy" />} />
        <Route path="/terms" element={<PagePlaceholder title="Terms" />} />

        {/* Only for people who are NOT logged in */}
        <Route element={<PublicOnlyRoute />}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
  <Route path="/reset-password" element={<ResetPassword />} />
        </Route>

        {/* Only for logged-in users, inside the app shell */}
        <Route element={<ProtectedRoute />}>
          <Route element={<AppShell />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/groups" element={<Groups />} />
            <Route path="/groups/new" element={<CreateGroup />} />
            <Route path="/groups/join" element={<JoinGroup />} />
            <Route path="/groups/:id" element={<GroupDetails />} />
            <Route path="/expenses" element={<AllExpenses />} />
<Route path="/expenses/new" element={<AddExpense />} />
<Route path="/expenses/:id" element={<ExpenseDetails />} />
<Route path="/expenses/:id/edit" element={<EditExpense />} />
            <Route path="/balances" element={<PagePlaceholder title="Balances" />} />
            <Route path="/settlements" element={<Settlements />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/profile" element={<Settings />} />
            <Route path="/recurring" element={<Recurring />} />
<Route path="/recurring/new" element={<RecurringEditor />} />
<Route path="/recurring/:id/edit" element={<RecurringEditor />} />
<Route path="/balances" element={<Balances />} />
            
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Toaster position="top-right" />
    </>
  );
}