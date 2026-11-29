import { useState } from 'react';
import { ArrowLeft, Mail, ShieldCheck } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { BrandMark } from '../components/BrandMark';
import { usePlatform } from '../context/PlatformContext';

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthPage() {
  const {
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    navigate,
  } = usePlatform();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'signin') {
        await signInWithEmail(email, password);
      } else if (mode === 'signup') {
        if (displayName.trim().length < 2) {
          throw new Error('Please enter your display name (at least 2 characters).');
        }
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        await signUpWithEmail(displayName, email, password);
      } else {
        await sendPasswordReset(email);
        setInfo('If an account exists for that email, a password reset link has been sent.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-md mx-auto py-6 sm:py-10">
        <button
          type="button"
          onClick={() => navigate('discover')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-secondary hover:text-ink mb-6 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Discover</span>
        </button>

        <div className="p-6 sm:p-8 rounded-xl bg-card border border-hairline space-y-6">
          <div>
            <BrandMark />
            <h1 className="mt-5 font-serif text-2xl sm:text-3xl font-semibold text-ink tracking-tight">
              {mode === 'signin'
                ? 'Welcome back'
                : mode === 'signup'
                  ? 'Join as reader & writer'
                  : 'Recover your password'}
            </h1>
            <p className="mt-1.5 text-sm text-secondary leading-relaxed">
              One account lets you read, save your library, follow writers, and publish essays,
              books, and poetry.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-light-apricot/60 dark:bg-[#4A321F] border border-border-strong text-xs text-ink leading-relaxed"
            >
              {error}
            </div>
          )}

          {info && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-highlight border border-border-strong text-xs text-ink leading-relaxed"
            >
              {info}
            </div>
          )}

          {/* Primary Google Sign-In */}
          <button
            type="button"
            disabled={busy}
            onClick={handleGoogle}
            className="w-full min-h-[44px] px-4 rounded-lg bg-cta text-cta-fg text-sm font-semibold inline-flex items-center justify-center gap-2.5 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{busy ? 'Connecting...' : 'Continue with Google'}</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-hairline" />
            <span className="px-3 text-xs text-muted">or use email</span>
            <div className="flex-grow border-t border-hairline" />
          </div>

          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-elevated border border-hairline">
            <button
              type="button"
              onClick={() => {
                setMode('signin');
                setError(null);
                setInfo(null);
              }}
              className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'signin' ? 'bg-card text-ink shadow-xs' : 'text-secondary hover:text-ink'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError(null);
                setInfo(null);
              }}
              className={`py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                mode === 'signup' ? 'bg-card text-ink shadow-xs' : 'text-secondary hover:text-ink'
              }`}
            >
              Create account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-name" className="block text-xs font-medium text-secondary mb-1">
                  Display name or pen name
                </label>
                <input
                  id="auth-name"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Chisom Okafor"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-medium text-secondary mb-1">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
              />
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="auth-password" className="text-xs font-medium text-secondary">
                    Password
                  </label>
                  {mode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError(null);
                        setInfo(null);
                      }}
                      className="text-xs text-secondary hover:text-ink underline underline-offset-2 cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-ink"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[42px] px-4 rounded-lg border border-border-strong bg-elevated text-ink text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-subtle disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Mail className="w-4 h-4" />
              <span>
                {mode === 'signin'
                  ? 'Sign in with email'
                  : mode === 'signup'
                    ? 'Create account with email'
                    : 'Send recovery email'}
              </span>
            </button>
          </form>

          {mode === 'reset' && (
            <button
              type="button"
              onClick={() => setMode('signin')}
              className="w-full text-center text-xs font-medium text-secondary hover:text-ink cursor-pointer"
            >
              Return to sign in
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
