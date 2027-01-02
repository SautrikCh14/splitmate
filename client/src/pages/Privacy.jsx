import StaticPage, { Section } from './StaticPage';

export default function Privacy() {
  return (
    <StaticPage title="Privacy Policy" updated="December 2026">
      <Section title="A portfolio project">
        <p>
          SplitMate is a portfolio project, not a commercial service. Please do not store anything sensitive in it, and expect that
          its data may be reset or removed at any time.
        </p>
      </Section>
      <Section title="What we store">
        <p>
          Your name, your email address, a securely hashed version of your password (never the password itself), your preferred
          currency, and everything you add to your groups: expenses, payments, comments and recurring expenses.
        </p>
      </Section>
      <Section title="What we do not do">
        <p>There are no ads, no tracking and no analytics, and your data is never sold. To send verification and password reset
          emails, your email address is passed to our email provider, Resend. If you sign in with Google, Google gives us your name
          and email address.</p>
      </Section>
      <Section title="Who can see your data">
        <p>
          Members of a group can see what is in that group, including names, expenses, payments and comments. People who are not in
          the group cannot see it.
        </p>
      </Section>
      <Section title="Cookies">
        <p>
          SplitMate uses one cookie, which keeps you logged in. It cannot be read by scripts on the page, and it is not used for
          tracking.
        </p>
      </Section>
      <Section title="Deleting your account">
        <p>
          You can delete your account in Settings. Your name and email are removed and you can no longer log in. The expenses and
          payments you shared stay in your groups, shown as “Deleted user”, so that everyone else’s balances remain correct.
        </p>
      </Section>
      <Section title="Security">
        <p>
          Passwords are hashed, logins can be ended on every device, and errors are logged without passwords or other secrets. No
          system is perfectly secure, so please keep that in mind.
        </p>
      </Section>
    </StaticPage>
  );
}