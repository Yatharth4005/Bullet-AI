import { LogOut, WifiOff } from 'lucide-react'
import { DropdownMenu } from 'radix-ui'
import { useStore } from '../store.ts'
import { GitHubMark, GoogleMark } from './BrandMarks.tsx'

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const letters = parts.length > 1 ? parts[0]![0]! + parts[parts.length - 1]![0]! : (parts[0] ?? '?').slice(0, 2)
  return letters.toUpperCase()
}

/** The signed-in account, top right of the title bar. */
export function AccountMenu() {
  const session = useStore((s) => s.session)
  const signOut = useStore((s) => s.signOut)
  const user = session?.user
  if (!user) return null

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="no-drag relative flex size-7 items-center justify-center rounded-full border border-input bg-secondary text-[11px] font-semibold text-foreground hover:border-muted-foreground"
          aria-label={`Account: ${user.name}`}
        >
          {initials(user.name)}
          {session.offline && <span className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full border border-sidebar bg-warn" />}
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-[248px] origin-[var(--radix-dropdown-menu-content-transform-origin)] animate-pop rounded-[6px] border border-input bg-popover p-1 text-[13px] shadow-[0_12px_32px_rgb(0_0_0/0.45)]"
        >
          <div className="flex items-start gap-2.5 px-2 py-2">
            {user.provider === 'github' ? <GitHubMark className="mt-0.5 size-4 flex-none" /> : <GoogleMark className="mt-0.5 size-4 flex-none" />}
            <div className="min-w-0">
              <div className="truncate font-medium">{user.name}</div>
              <div className="truncate text-[12px] text-muted-foreground">{user.email ?? (user.login ? `@${user.login}` : 'No email shared')}</div>
            </div>
          </div>
          {session.offline && (
            <div className="mx-2 mb-1 flex items-center gap-2 text-[12px] text-warn">
              <WifiOff className="size-3.5" /> Offline: using the account saved on this PC
            </div>
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-border" />
          <DropdownMenu.Item
            onSelect={() => void signOut()}
            className="flex h-8 cursor-default items-center gap-2 rounded-[4px] px-2 outline-none data-[highlighted]:bg-accent"
          >
            <LogOut className="size-3.5 text-muted-foreground" />
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
