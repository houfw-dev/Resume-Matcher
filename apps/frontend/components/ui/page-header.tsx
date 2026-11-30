import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface PageHeaderProps {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  index?: string;
  className?: string;
}

/** Editorial page title with a dedicated, wrapping action rail. */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  index = '01',
  className,
}: PageHeaderProps) {
  return (
    <header className={cn('grid border-b border-border lg:grid-cols-12', className)}>
      <div className="px-5 py-8 sm:px-8 lg:col-span-8 lg:py-10 xl:px-12">
        <div className="flex items-center gap-3 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
          <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
          <span>{eyebrow}</span>
          <span aria-hidden="true" className="ml-auto tabular-nums text-steel-grey lg:ml-2">
            {index}
          </span>
        </div>
        <h1 className="mt-5 max-w-5xl text-balance font-serif text-4xl font-bold leading-[1.05] tracking-[-0.035em] text-ink sm:text-5xl xl:text-6xl">
          {title}
        </h1>
        {description && (
          <p className="mt-4 max-w-2xl font-sans text-base leading-7 text-ink-soft">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap content-center items-center gap-3 border-t border-border bg-secondary px-5 py-5 sm:px-8 lg:col-span-4 lg:justify-end lg:border-l lg:border-t-0 xl:px-8">
          {actions}
        </div>
      )}
    </header>
  );
}
