import { useState } from 'react';
import { Button } from '@agentos/ui/components/button';
import { FieldDescription, FieldError } from '@agentos/ui/components/field';
import { resendVerificationEmail } from '@agentos/core/shell/lib';

type ResendStatus = 'idle' | 'sending' | 'sent' | 'failed';

/** Re-sends the verification link for an address that has not confirmed yet. */
export function ResendVerificationButton({ email }: { email: string }) {
  const [status, setStatus] = useState<ResendStatus>('idle');
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="w-full"
        disabled={status === 'sending'}
        onClick={() => {
          setStatus('sending');
          setError(null);
          resendVerificationEmail(email)
            .then(() => setStatus('sent'))
            .catch((err: unknown) => {
              setStatus('failed');
              setError(
                err instanceof Error ? err.message : 'Could not send the email',
              );
            });
        }}
      >
        {status === 'sending' ? 'Sending…' : 'Resend verification email'}
      </Button>
      {status === 'sent' ? (
        <FieldDescription className="text-center">
          If an account exists for {email}, a new link is on its way.
        </FieldDescription>
      ) : null}
      {status === 'failed' && error ? <FieldError>{error}</FieldError> : null}
    </>
  );
}
