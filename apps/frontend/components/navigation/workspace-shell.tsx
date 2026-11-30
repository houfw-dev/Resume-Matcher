'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useTranslations } from '@/lib/i18n';
import { ThemeToggle } from '@/components/ui/theme-toggle';

const NAV_ITEMS = [
  { href: '/dashboard', labelKey: 'nav.dashboard' },
  { href: '/tailor', labelKey: 'nav.tailor' },
  { href: '/tracker', labelKey: 'nav.applicationTracker' },
  { href: '/settings', labelKey: 'nav.settings' },
] as const;

function isCurrentRoute(pathname: string, href: string): boolean {
  if (href === '/dashboard') {
    return (
      pathname === '/dashboard' ||
      pathname.startsWith('/resumes/') ||
      pathname === '/builder' ||
      pathname === '/resume-wizard'
    );
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Shared product chrome. The editorial landing page intentionally keeps its own header. */
export function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '';
  const { t } = useTranslations();

  if (pathname === '/') return children;

  const focusedLabel = pathname.startsWith('/builder')
    ? t('nav.builder')
    : pathname.startsWith('/resume-wizard')
      ? t('resumeWizard.title')
      : pathname.includes('/cover-letter')
        ? t('coverLetter.title')
        : null;
  const brandContent = (
    <>
      <Image src="/logo.svg" alt="" width={32} height={32} className="h-8 w-8 shrink-0" />
      <span className="font-mono text-xs font-bold uppercase tracking-wider">
        {t('home.brandLine1')} · {t('home.brandLine2')}
      </span>
    </>
  );

  return (
    <div className="min-h-dvh bg-background text-ink">
      <header className="sticky top-0 z-40 border-b border-border bg-background no-print lg:h-[72px]">
        <div className="flex h-full flex-col lg:flex-row lg:items-stretch">
          {focusedLabel ? (
            <div className="flex min-h-16 shrink-0 items-center gap-3 border-b border-border px-4 sm:px-6 lg:min-h-0 lg:w-72 lg:border-b-0 lg:border-r">
              {brandContent}
            </div>
          ) : (
            <Link
              href="/"
              className="flex min-h-16 shrink-0 items-center gap-3 border-b border-border px-4 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-6 lg:min-h-0 lg:w-72 lg:border-b-0 lg:border-r"
            >
              {brandContent}
            </Link>
          )}

          {focusedLabel ? (
            <div className="flex min-h-12 flex-1 items-center gap-3 px-4 font-mono text-xs font-bold uppercase tracking-wider sm:px-6 lg:min-h-0">
              <span aria-hidden="true" className="h-3 w-3 bg-primary" />
              <span>{focusedLabel}</span>
              <ThemeToggle className="ml-auto" />
            </div>
          ) : (
            <nav
              aria-label={t('home.navigation')}
              className="flex min-w-0 flex-1 items-stretch overflow-x-auto"
            >
              {NAV_ITEMS.map((item, index) => {
                const current = isCurrentRoute(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'group flex min-h-12 min-w-max flex-1 items-center justify-center gap-2 border-r border-border px-4 font-mono text-xs font-bold uppercase tracking-wider focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary lg:min-h-0 lg:flex-none lg:px-6',
                      current ? 'bg-ink text-background' : 'bg-background hover:bg-secondary'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'font-normal tabular-nums',
                        current
                          ? 'text-background'
                          : 'text-steel-grey group-hover:text-primary-strong'
                      )}
                    >
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    {t(item.labelKey)}
                  </Link>
                );
              })}
              <div
                aria-hidden="true"
                className="hidden min-w-8 flex-1 items-center justify-end px-6 font-mono text-xs uppercase tracking-wider text-steel-grey xl:flex"
              >
                CV — JD — PDF
              </div>
              <ThemeToggle className="ml-auto" />
            </nav>
          )}
        </div>
      </header>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
