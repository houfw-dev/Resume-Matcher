'use client';

import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import LayoutGrid from 'lucide-react/dist/esm/icons/layout-grid';
import { useTranslations } from '@/lib/i18n';

export const SwissGrid = ({
  children,
  footerActions,
}: {
  children: React.ReactNode;
  /** Optional actions rendered in the footer bar, next to tracker/settings. */
  footerActions?: React.ReactNode;
}) => {
  const { t } = useTranslations();

  const footerActionClass =
    'inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-none border border-black bg-background px-4 py-2 text-center font-mono text-xs font-bold uppercase tracking-wide text-black shadow-sw-sm transition-none hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 sm:w-auto';

  return (
    <div className="min-h-screen w-full bg-background px-4 py-8 md:px-8 md:py-12">
      <div className="flex w-full max-w-[86rem] flex-col border border-black bg-background shadow-sw-lg">
        <header className="grid grid-cols-1 gap-6 border-b border-black px-6 pb-8 pt-6 md:grid-cols-12 md:items-end md:pb-12 md:pl-12 md:pr-16 md:pt-8">
          <h1
            id="dashboard-title"
            className="font-serif text-5xl uppercase leading-[0.95] tracking-tight text-black md:col-span-8 md:text-7xl"
          >
            {t('nav.dashboard')}
          </h1>
          <p className="max-w-md font-mono text-sm font-bold uppercase tracking-wide text-primary md:col-span-4 md:pb-2">
            {'// '}
            {t('dashboard.selectModule')}
          </p>
        </header>

        <section aria-labelledby="dashboard-title" className="@container flex-1">
          <div
            data-testid="dashboard-card-grid"
            className="grid grid-cols-1 gap-4 p-4 @3xl:grid-cols-3 @5xl:grid-cols-5 md:p-6"
          >
            {children}
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-4 border-t border-black p-4 font-mono text-xs text-primary">
          <div className="flex items-center gap-2">
            <Image src="/logo.svg" alt="" width={20} height={20} className="h-5 w-5" />
            <span className="font-bold uppercase">Resume Matcher</span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-3 md:gap-4">
            {footerActions}
            <Link href="/tracker" className={footerActionClass}>
              <LayoutGrid aria-hidden="true" className="h-4 w-4" />
              {t('nav.applicationTracker')}
            </Link>
            <Link href="/settings" className={footerActionClass}>
              {t('nav.settings')}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
};
