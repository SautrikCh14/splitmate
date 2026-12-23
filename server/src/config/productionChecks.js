const PLACEHOLDER_WORDS = ['changeme', 'change-me', 'change_me', 'secret', 'password', 'example', 'replace', 'your-', 'your_', 'placeholder', 'default'];

export function findProductionProblems(env) {
  if (env.NODE_ENV !== 'production') return [];

  const problems = [];
  const secret = env.JWT_SECRET ?? '';

  if (new Set(secret).size < 12) {
    problems.push('JWT_SECRET is not random enough. Use 64 random characters.');
  }
  const lowered = secret.toLowerCase();
  if (PLACEHOLDER_WORDS.some((word) => lowered.includes(word))) {
    problems.push('JWT_SECRET looks like a placeholder. Generate a real one.');
  }

  let client = null;
  try {
    client = new URL(env.CLIENT_URL);
  } catch {
    problems.push('CLIENT_URL is not a valid address.');
  }
  if (client) {
    if (client.protocol !== 'https:') problems.push('CLIENT_URL must start with https:// in production.');
    if (['localhost', '127.0.0.1', '[::1]'].includes(client.hostname)) problems.push('CLIENT_URL points at this computer, not at your site.');
  }

  return problems;
}

export function trustProxySetting(env) {
  const hops = env.TRUST_PROXY ?? (env.NODE_ENV === 'production' ? 1 : 0);
  return hops > 0 ? hops : false;
}