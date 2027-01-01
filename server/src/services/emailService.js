// Sends account emails through Resend's HTTP API.
export function isEmailConfigured(env = process.env) {
  return Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
}

async function send({ to, subject, text, devLabel, link }) {
  // Nothing is sent during tests, or before a key is set up
  if (process.env.NODE_ENV === 'test' || !isEmailConfigured()) {
    if (process.env.NODE_ENV !== 'production') console.log(`[dev] ${devLabel} for ${to}: ${link}`);
    else console.error('Email not sent: RESEND_API_KEY or EMAIL_FROM is missing');
    return;
  }

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Email service returned ${response.status}`);
}

// Callers do not await this: a slow or failed email must not change the response.
function deliver(message) {
  send(message).catch((error) => console.error('Email failed:', error.message));
}

export function sendResetEmail(to, link) {
  deliver({
    to,
    link,
    devLabel: 'Password reset link',
    subject: 'Reset your SplitMate password',
    text: `Open this link to set a new password. It works once and expires after 30 minutes.\n\n${link}\n\nIf you did not ask for this, ignore this email.`,
  });
}

export function sendVerificationEmail(to, link) {
  deliver({
    to,
    link,
    devLabel: 'Email verification link',
    subject: 'Verify your SplitMate email',
    text: `Open this link to verify your email. It expires after 24 hours.\n\n${link}\n\nIf you did not create a SplitMate account, ignore this email.`,
  });
}
