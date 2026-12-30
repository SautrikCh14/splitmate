import StaticPage, { Section } from './StaticPage';

export default function Terms() {
  return (
    <StaticPage title="Terms of Use" updated="December 2026">
      <Section title="What SplitMate is">
        <p>
          SplitMate helps friends keep track of shared expenses and who owes whom. It records what you tell it. No money is ever
          moved or processed by the app, and a recorded payment is only a note that a payment happened.
        </p>
      </Section>
      <Section title="Using it">
        <p>
          You are responsible for the accuracy of what you enter and for keeping your password to yourself. Please be considerate
          of the people you share groups with, and do not use SplitMate to harass anyone or to break the law.
        </p>
      </Section>
      <Section title="Demo accounts and data">
        <p>
          Any demo accounts are public and shared. Demo data, and any other data, may be reset or removed at any time without
          notice.
        </p>
      </Section>
      <Section title="No guarantees">
        <p>
          This is a portfolio project provided as it is, without any warranty. It may contain mistakes or be unavailable at times.
          Do not rely on it as the only record of money that matters to you.
        </p>
      </Section>
      <Section title="Changes">
        <p>These terms may change as the project changes. The date at the top shows when they were last updated.</p>
      </Section>
    </StaticPage>
  );
}