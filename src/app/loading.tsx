import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export default function Loading() {
  return (
    <main className="min-h-screen px-4 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
      <div className="mx-auto max-w-7xl overflow-hidden rounded-[2rem] border border-border/70 bg-background/82 p-4 shadow-[var(--panel-shadow)] backdrop-blur-xl sm:p-6 lg:p-8">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.25fr)_22rem]">
          <div className="space-y-4">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-14 w-4/5" />
            <Skeleton className="h-6 w-3/4" />
          </div>
          <Card className="border border-border/70 bg-card/92 shadow-sm">
            <CardHeader className="gap-3">
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-5/6" />
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <Skeleton className="h-24 rounded-[1.25rem]" />
              <Skeleton className="h-24 rounded-[1.25rem]" />
              <Skeleton className="h-24 rounded-[1.25rem]" />
            </CardContent>
          </Card>
        </div>

        <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1.65fr)_22rem]">
          <div className="grid gap-6 lg:grid-cols-2">
            {Array.from({ length: 2 }).map((_, index) => (
              <Card key={index} className="border border-border/70 bg-card/92 shadow-sm">
                <CardHeader className="gap-4">
                  <Skeleton className="h-6 w-32 rounded-full" />
                  <Skeleton className="h-8 w-2/3" />
                  <Skeleton className="h-5 w-full" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-[28rem] rounded-[1.35rem]" />
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="space-y-5">
            <Card className="border border-border/70 bg-card/92 shadow-sm">
              <CardHeader className="gap-3">
                <Skeleton className="h-8 w-36" />
                <Skeleton className="h-5 w-full" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-24 rounded-[1.25rem]" />
                <Skeleton className="h-24 rounded-[1.25rem]" />
                <Skeleton className="h-24 rounded-[1.25rem]" />
              </CardContent>
            </Card>
            <Card className="border border-border/70 bg-card/92 shadow-sm">
              <CardContent className="p-4">
                <Skeleton className="h-80 rounded-[1.35rem]" />
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </main>
  );
}
