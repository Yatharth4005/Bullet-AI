import { LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import type { AuthProvider } from '../../../shared/types.ts'
import { GitHubMark } from '../components/BrandMarks.tsx'
import { Logo } from '../components/Logo.tsx'
import { cn } from '../lib/utils.ts'
import { useStore } from '../store.ts'

function ProviderButton({ provider, icon, label }: { provider: AuthProvider; icon: ReactNode; label: string }) {
  const signingIn = useStore((s) => s.signingIn)
  const signIn = useStore((s) => s.signIn)
  const waiting = signingIn === provider
  return (
    <button
      type="button"
      disabled={signingIn !== null}
      onClick={() => void signIn(provider)}
      className={cn(
        'flex h-10 w-full items-center gap-3 rounded-[5px] border border-input bg-secondary px-3.5 text-[14px] font-medium text-foreground',
        'transition-colors hover:bg-[#2a2f35] focus-visible:outline-2 disabled:cursor-default',
        signingIn !== null && !waiting && 'opacity-45',
      )}
    >
      <span className="flex size-[18px] items-center justify-center">{waiting ? <LoaderCircle className="size-4 animate-spin text-muted-foreground" /> : icon}</span>
      <span className="flex-1 text-left">{waiting ? 'Waiting for your browser' : label}</span>
    </button>
  )
}

/** Shown until someone signs in. Each account gets its own projects on this PC. */
export function SignIn() {
  const session = useStore((s) => s.session)
  const signingIn = useStore((s) => s.signingIn)
  const error = useStore((s) => s.authError)
  const cancel = useStore((s) => s.cancelSignIn)
  const server = session?.server ?? ''

  return (
    <main className="flex min-h-0 flex-1 bg-background">
      <section className="m-auto w-[360px] pb-[8vh]">
        <Logo size={28} />
        <h1 className="mt-6 text-[22px] leading-tight font-semibold tracking-[-0.01em]">Sign in to Bullet AI</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
          Your projects are kept in a workspace for your account, so anyone else using this computer has their own.
        </p>

        <div className="mt-7 flex flex-col gap-2.5">
          <ProviderButton provider="github" icon={<GitHubMark className="size-[18px]" />} label="Continue with GitHub" />
        </div>

        {signingIn && (
          <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
            Finish signing in in the browser tab that just opened. This window continues on its own.{' '}
            <button type="button" className="text-foreground underline underline-offset-4 hover:text-primary" onClick={() => void cancel()}>
              Cancel
            </button>
          </p>
        )}

        {error && !signingIn && (
          <p className="mt-4 rounded-[5px] border border-destructive/35 bg-destructive/10 px-3 py-2 text-[13px]" role="alert">
            {error}
          </p>
        )}

        {!server && (
          <p className="mt-4 text-[13px] text-warn">This build has no sign-in server configured.</p>
        )}

        <p className="mt-10 border-t border-border pt-4 font-mono text-[11.5px] text-muted-foreground">
          {server ? `Signing in through ${server.replace(/^https?:\/\//, '')}` : 'No sign-in server'}
        </p>
      </section>
    </main>
  )
}
