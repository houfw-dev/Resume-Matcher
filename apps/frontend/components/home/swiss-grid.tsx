'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import LayoutGrid from 'lucide-react/dist/esm/icons/layout-grid';
import { useTranslations } from '@/lib/i18n';
import { PageHeader } from '@/components/ui/page-header';

export const SwissGrid = ({
  children,
  footerActions,
  banner,
}: {
  children: React.ReactNode;
  /** Primary resume actions, presented in the page header instead of a distant footer. */
  footerActions?: React.ReactNode;
  banner?: React.ReactNode;
}) => {
  const { t } = useTranslations();
  const actionClass =
    'inline-flex min-h-11 items-center justify-center gap-2 rounded-none border border-black bg-background px-4 py-2 text-center font-mono text-xs font-bold uppercase tracking-wide text-ink shadow-sw-sm transition-[transform,box-shadow,background-color] duration-150 hover:translate-x-[1px] hover:translate-y-[1px] hover:bg-secondary hover:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

  return (
    <main className="min-h-[calc(100dvh-7rem)] w-full bg-background lg:min-h-[calc(100dvh-4.5rem)]">
      <PageHeader
        eyebrow={t('dashboard.selectModule')}
        title={t('nav.dashboard')}
        description={t('dashboard.subtitle')}
        index="01 / CV"
        actions={
          <>
            {footerActions}
            <Link href="/tracker" className={actionClass}>
              <LayoutGrid aria-hidden="true" className="h-4 w-4" />
              {t('nav.applicationTracker')}
            </Link>
            <Link href="/settings" className={actionClass}>
              {t('nav.settings')}
            </Link>
          </>
        }
      />

      {banner}

      <section aria-label={t('dashboard.myResumes')} className="px-5 py-8 sm:px-8 xl:px-12">
        <div className="mb-4 flex items-end justify-between gap-4">
          <h2 className="font-serif text-2xl font-bold tracking-tight">
            {t('dashboard.myResumes')}
          </h2>
          <span className="font-mono text-xs uppercase tracking-wider text-steel-grey">
            INDEX / CV
          </span>
        </div>
        <div data-testid="dashboard-card-grid" className="grid grid-cols-1 border-t-2 border-black">
          {children}
        </div>
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-black px-5 py-4 font-mono text-xs text-ink-soft sm:px-8 xl:px-12">
        <div className="flex items-center gap-2">
          <Image src="/logo.svg" alt="" width={20} height={20} className="h-5 w-5" />
          <span className="font-bold uppercase">
            {t('home.brandLine1')} · {t('home.brandLine2')}
          </span>
        </div>
        <span aria-hidden="true">CV — JD — PDF</span>
      </footer>
    </main>
  );
};
