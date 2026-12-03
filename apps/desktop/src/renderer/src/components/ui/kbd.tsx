import { cn } from '../../lib/utils.ts'

/** Keyboard shortcut hint, e.g. <Kbd keys={['Ctrl', 'K']} />. */
export function Kbd({ keys, className }: { keys: string[]; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-0.5', className)}>
      {keys.map((k) => (
        <kbd
          key={k}
          className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[3px] border border-input px-1 font-mono text-[10.5px] font-medium text-muted-foreground"
        >
          {k}
        </kbd>
      ))}
    </span>
  )
}
