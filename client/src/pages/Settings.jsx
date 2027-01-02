import PageHeader from '../components/layout/PageHeader';
import ProfileForm from '../components/settings/ProfileForm';
import PasswordForm from '../components/settings/PasswordForm';
import SignOutEverywhere from '../components/settings/SignOutEverywhere';
import DeleteAccount from '../components/settings/DeleteAccount';

export default function Settings() {
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Your account" title="Settings" description="Your profile, your password, and your account." />
      <ProfileForm />
      <PasswordForm />
      <p className="text-sm text-muted">
        Signed up with Google? To set a password, which is also needed to delete your account, log out and use “Forgot your
        password?”.
      </p>
      <SignOutEverywhere />
      <DeleteAccount />
    </div>
  );
}