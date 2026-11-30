'use client';

import Image from 'next/image';
import Link from 'next/link';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right';
import ArrowUpRight from 'lucide-react/dist/esm/icons/arrow-up-right';
import { useTranslations } from '@/lib/i18n';
import { ThemeToggle } from '@/components/ui/theme-toggle';

const externalLinkClass =
  'inline-flex min-h-12 items-center gap-2 border-l border-border px-4 py-3 font-mono text-xs font-bold uppercase tracking-wider hover:bg-ink hover:text-background focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-6';

export default function Hero() {
  const { t } = useTranslations();
  const brand = `${t('home.brandLine1')}${t('home.brandLine2')}`;
  const steps = [
    {
      number: '01',
      title: t('home.step1Title'),
      description: t('home.step1Description'),
    },
    {
      number: '02',
      title: t('home.step2Title'),
      description: t('home.step2Description'),
    },
    {
      number: '03',
      title: t('home.step3Title'),
      description: t('home.step3Description'),
    },
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-background text-ink lg:h-dvh lg:overflow-hidden">
      <header className="flex shrink-0 items-stretch justify-between border-b border-border">
        <Link
          href="/"
          aria-label={brand}
          className="flex items-center gap-3 px-4 py-4 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-6 md:px-8"
        >
          <Image src="/logo.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
          <span className="font-mono text-xs font-bold uppercase tracking-wider sm:text-sm">
            {brand}
          </span>
        </Link>

        <nav aria-label={t('home.navigation')} className="flex items-stretch">
          <ThemeToggle />
          <a
            href="https://github.com/houfw-dev/Resume-Matcher"
            target="_blank"
            rel="noopener noreferrer"
            className={externalLinkClass}
          >
            GitHub
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </a>
          <a
            href="https://resumematcher.fyi"
            target="_blank"
            rel="noopener noreferrer"
            className={externalLinkClass}
          >
            {t('home.docs')}
            <ArrowUpRight aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          </a>
        </nav>
      </header>

      <main className="flex min-h-0 flex-1 flex-col">
        <section
          aria-labelledby="home-title"
          className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12"
        >
          <div
            role="region"
            aria-label={brand}
            tabIndex={0}
            className="flex min-h-0 flex-col px-5 pb-10 pt-8 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-8 md:px-12 md:pb-12 md:pt-12 lg:col-span-8 lg:overflow-y-auto lg:px-12 lg:pb-8 lg:pt-10 xl:px-16"
          >
            <div className="flex items-center gap-3 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
              <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
              <span>{t('home.workflowEyebrow')}</span>
              <span aria-hidden="true">/</span>
              <span>01</span>
            </div>

            <h1
              id="home-title"
              className="mt-8 font-serif text-[clamp(4rem,8.5vw,8.5rem)] font-bold leading-[0.94] tracking-[-0.055em] text-ink lg:mt-6"
            >
              <span className="block">{t('home.brandLine1')}</span>
              <span className="mt-2 block">{t('home.brandLine2')}</span>
            </h1>

            <div className="mt-8 grid gap-8 border-t border-border pt-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end lg:mt-6">
              <p className="max-w-xl font-sans text-lg leading-8 text-ink-soft md:text-xl md:leading-9">
                {t('home.tagline')}
              </p>
              <p
                aria-hidden="true"
                className="font-mono text-xs uppercase tracking-wider text-steel-grey md:pb-1"
              >
                CV / JD / PDF
              </p>
            </div>

            <div className="mt-10 lg:mt-auto lg:pt-8">
              <Link
                href="/dashboard"
                className="inline-flex w-full items-center justify-between gap-10 border border-border bg-primary px-6 py-4 font-mono text-sm font-bold uppercase tracking-wider text-white shadow-sw-default transition-[transform,box-shadow,background-color] duration-150 hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary sm:w-auto sm:min-w-72 sm:px-8"
              >
                <span>{t('home.launchApp')}</span>
                <ArrowRight aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />
              </Link>
            </div>
          </div>

          <div
            role="region"
            aria-label={t('home.workflowEyebrow')}
            tabIndex={0}
            className="flex min-h-0 flex-col border-t border-border bg-secondary px-5 pb-8 pt-8 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-8 md:px-12 lg:col-span-4 lg:overflow-y-auto lg:border-l lg:border-t-0 lg:px-8 lg:pb-8 lg:pt-10 xl:px-10"
          >
            <div className="flex items-center justify-between gap-4 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
              <span>{t('home.workflowEyebrow')}</span>
              <span aria-hidden="true">02 — 04</span>
            </div>

            <h2 className="mt-8 max-w-md font-serif text-4xl font-bold leading-[1.08] tracking-[-0.03em] md:text-5xl lg:mt-6 lg:text-4xl xl:text-5xl">
              <span className="block">{t('home.workflowTitleLine1')}</span>
              <span className="block">{t('home.workflowTitleLine2')}</span>
            </h2>
            <p className="mt-5 max-w-md font-sans text-base leading-7 text-ink-soft">
              {t('home.workflowDescription')}
            </p>

            <ol className="mt-8 border-t border-border">
              {steps.map((step) => (
                <li
                  key={step.number}
                  className="grid grid-cols-[3rem_1fr] gap-4 border-b border-border py-4"
                >
                  <span className="pt-1 font-mono text-xs font-bold tabular-nums text-primary-strong">
                    {step.number}
                  </span>
                  <div>
                    <h3 className="font-serif text-2xl font-bold leading-tight">{step.title}</h3>
                    <p className="mt-1 font-sans text-sm leading-6 text-ink-soft">
                      {step.description}
                    </p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-auto flex items-center justify-between gap-4 pt-6 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft">
              <span>{brand}</span>
              <ArrowRight
                aria-hidden="true"
                className="h-5 w-5 text-primary-strong"
                strokeWidth={1.5}
              />
            </div>
          </div>
        </section>
      </main>

      <footer className="grid shrink-0 grid-cols-1 gap-2 border-t border-border px-4 py-4 font-mono text-xs font-bold uppercase tracking-wider text-ink-soft sm:px-6 md:grid-cols-3 md:items-center md:px-8">
        <span>{brand}</span>
        <span className="md:text-center">{t('home.footerNote')}</span>
        <span aria-hidden="true" className="md:text-right">
          CV — JD — PDF
        </span>
      </footer>
    </div>
  );
}
