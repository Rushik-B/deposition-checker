import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

type MetricTileProps = {
  className?: string;
  compact?: boolean;
  helper?: string;
  label: string;
  value: ReactNode;
};

export function MetricTile({
  className,
  compact = false,
  helper,
  label,
  value,
}: MetricTileProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-2 rounded-lg border border-border/80 bg-background p-4 shadow-[0_8px_18px_rgba(63,46,29,0.06)]',
        compact && 'h-full min-h-[6.75rem] justify-between rounded-xl px-4 py-3.5',
        className,
      )}
    >
      <p className="text-[0.7rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <div
        className={cn(
          'min-w-0 text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl',
          compact && 'text-lg leading-none sm:text-xl',
        )}
      >
        {value}
      </div>
      {helper ? <p className="text-sm leading-6 text-muted-foreground">{helper}</p> : null}
    </div>
  );
}
