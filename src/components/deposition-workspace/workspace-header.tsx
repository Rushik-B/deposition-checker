import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { TYPE_ENTRIES } from '@/components/deposition-workspace/config';
import { cn } from '@/lib/utils';

export function WorkspaceHeader() {
  return (
    <header className="border-b border-border/70 pb-6">
      <div className="flex min-w-0 flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Deposition Review
          </p>
          <Link
            href="/methodology"
            className="inline-flex items-center gap-2 rounded-md border border-border/80 bg-background/90 px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted"
          >
            View methodology
            <ArrowRight className="size-4" />
          </Link>
        </div>

        <div className="flex max-w-5xl flex-col gap-3">
          <h1 className="max-w-4xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Compare two deposition transcripts and surface contradictions clearly.
          </h1>
          <p className="max-w-3xl text-base leading-7 text-muted-foreground sm:text-lg">
            Paste directly, import a .txt transcript, or transcribe supported audio before
            running the comparison and reviewing each surfaced conflict.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {TYPE_ENTRIES.map(([type, appearance]) => (
            <Badge
              key={type}
              className={cn(
                'border px-3 py-1 text-[0.72rem] font-medium shadow-[0_4px_10px_rgba(63,46,29,0.04)]',
                appearance.badgeClassName,
              )}
            >
              <span className={cn('size-2 rounded-full', appearance.dotClassName)} />
              {appearance.label}
            </Badge>
          ))}
        </div>
      </div>
    </header>
  );
}
