import { PasswordForm, SignInChoice } from './authForms';
import { Authenticator } from './authenticator';
import { lazily } from './lazily';

const Passkeys = lazily(() => import('./passkeys'), 'Passkeys');

export function SignIn() {
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <SignInChoice />
      <Passkeys />
      <Authenticator headed />
      <PasswordForm />
    </div>
  );
}
