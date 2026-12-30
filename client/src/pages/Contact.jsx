import StaticPage, { Section } from './StaticPage';

const REPO = 'https://github.com/SautrikCh14/splitmate';

function External({ href, children }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-strong underline">
      {children}
    </a>
  );
}

export default function Contact() {
  return (
    <StaticPage title="Contact">
      <Section title="Found a bug, or have an idea?">
        <p>
          The best way to reach me is to <External href={`${REPO}/issues`}>open an issue on GitHub</External>. Please say what you were
          doing, what you expected, and what happened instead.
        </p>
      </Section>
      <Section title="About this project">
        <p>
          SplitMate is a portfolio project: a full-stack group expense manager built to show careful handling of money, fair
          splitting and clean, tested code. The source code is on <External href={REPO}>GitHub</External>.
        </p>
      </Section>
      <Section title="Help with your account">
        <p>
          You can change your name, currency and password, log out of every device, or delete your account from the Settings page
          once you are logged in.
        </p>
      </Section>
    </StaticPage>
  );
}