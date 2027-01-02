import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { getErrorMessage } from '../../utils/apiError';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export default function GoogleButton() {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const { loginWithGoogle } = useAuth();
  const container = useRef(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!clientId) return undefined;

    function draw() {
      if (!window.google || !container.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          setError('');
          try {
            await loginWithGoogle(credential);
          } catch (failure) {
            setError(getErrorMessage(failure));
          }
        },
      });
      const width = Math.min(container.current.offsetWidth || 320, 400);
      window.google.accounts.id.renderButton(container.current, { theme: 'outline', size: 'large', width, text: 'continue_with' });
    }

    if (window.google) {
      draw();
      return undefined;
    }
    let script = document.querySelector(`script[src="${SCRIPT_URL}"]`);
    if (!script) {
      script = document.createElement('script');
      script.src = SCRIPT_URL;
      script.async = true;
      document.head.appendChild(script);
    }
    script.addEventListener('load', draw);
    return () => script.removeEventListener('load', draw);
  }, [clientId, loginWithGoogle]);

  if (!clientId) return null;

  return (
    <div className="mt-6 space-y-3">
      <p className="text-center text-sm text-muted">or</p>
      <div ref={container} className="flex justify-center" />
      {error && (
        <p role="alert" className="text-sm text-negative">
          {error}
        </p>
      )}
    </div>
  );
}
