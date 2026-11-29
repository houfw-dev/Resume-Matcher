'use client';

import Image from 'next/image';
import Link from 'next/link';
import ArrowRight from 'lucide-react/dist/esm/icons/arrow-right';
import ArrowUpRight from 'lucide-react/dist/esm/icons/arrow-up-right';
import { useTranslations } from '@/lib/i18n';

const externalLinkClass =
  'inline-flex min-h-12 items-center gap-2 border-l border-black px-4 py-3 font-mono text-xs font-bold uppercase tracking-wider hover:bg-primary hover:text-background focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-6';

export default function Hero() {
  const { t } = useTranslations();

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
      <header className="flex shrink-0 items-stretch justify-between border-b border-black">
        <Link
          href="/"
          className="flex items-center gap-3 px-4 py-4 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-6 md:px-8"
        >
          <Image src="/logo.svg" alt="" width={36} height={36} className="h-9 w-9 shrink-0" />
          <span className="font-mono text-xs font-bold uppercase leading-4 tracking-wider sm:text-sm">
            Resume
            <br />
            Matcher
          </span>
        </Link>

        <nav aria-label={t('home.navigation')} className="flex items-stretch">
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

      <section
        aria-labelledby="home-title"
        className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12"
      >
        <div
          role="region"
          aria-label={t('home.brandLine1')}
          tabIndex={0}
          className="flex min-h-0 flex-col px-6 pb-12 pt-10 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-8 md:px-12 md:pb-16 md:pt-14 lg:col-span-7 lg:overflow-y-auto lg:px-12 lg:pb-8 lg:pt-12 xl:px-16"
        >
          <div className="flex items-center gap-3 font-mono text-xs font-bold uppercase tracking-wider text-ink">
            <span aria-hidden="true" className="h-3 w-3 shrink-0 bg-primary" />
            <span>{t('home.brandLine1')}</span>
            <span aria-hidden="true">/</span>
            <span>01</span>
          </div>

          <h1
            id="home-title"
            className="mt-10 font-serif text-[clamp(4rem,9vw,9.5rem)] font-bold leading-[0.98] tracking-[-0.045em] text-ink md:mt-10"
          >
            <span className="block">{t('home.brandLine1')}</span>
            <span className="mt-2 block">{t('home.brandLine2')}</span>
          </h1>

          <p className="mt-8 max-w-xl font-sans text-lg leading-8 text-ink-soft md:mt-8 md:text-xl md:leading-9">
            {t('home.tagline')}
          </p>

          <div className="mt-12 lg:mt-auto lg:pt-10">
            <Link
              href="/dashboard"
              className="inline-flex w-full items-center justify-between gap-10 border-2 border-black bg-primary px-6 py-4 font-mono text-sm font-bold uppercase tracking-wider text-background shadow-sw-default hover:translate-x-[1px] hover:translate-y-[1px] hover:shadow-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary sm:w-auto sm:min-w-64 sm:px-8"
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
          className="flex min-h-0 flex-col border-t border-black bg-ink px-6 pb-8 pt-8 text-background focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-primary sm:px-8 md:px-12 md:pb-10 md:pt-10 lg:col-span-5 lg:overflow-y-auto lg:border-l lg:border-t-0 lg:px-10 lg:pb-8 lg:pt-8 xl:px-12"
        >
          <div className="flex items-center justify-between gap-4 font-mono text-xs font-bold uppercase tracking-wider">
            <span>{t('home.workflowEyebrow')}</span>
            <span aria-hidden="true">02 — 04</span>
          </div>

          <h2 className="mt-8 max-w-md font-serif text-4xl font-bold leading-tight md:text-5xl">
            <span className="block">{t('home.workflowTitleLine1')}</span>
            <span className="block">{t('home.workflowTitleLine2')}</span>
          </h2>
          <p className="mt-6 max-w-md font-sans text-base leading-7">
            {t('home.workflowDescription')}
          </p>

          <ol className="mt-8 border-t border-background">
            {steps.map((step) => (
              <li
                key={step.number}
                className="grid grid-cols-[2.5rem_1fr] gap-4 border-b border-background py-4"
              >
                <span className="pt-1 font-mono text-xs font-bold tracking-wider">
                  {step.number}
                </span>
                <div>
                  <h3 className="font-serif text-2xl font-bold">{step.title}</h3>
                  <p className="mt-1 font-sans text-sm leading-6">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>

          <div
            aria-hidden="true"
            className="mt-auto flex items-center justify-between gap-6 border-b border-background pb-4 pt-8 font-mono text-2xl font-bold uppercase tracking-wider"
          >
            <span>CV</span>
            <ArrowRight className="h-8 w-8" strokeWidth={1.25} />
            <span>JD</span>
          </div>
        </div>
      </section>

      <footer className="grid shrink-0 grid-cols-1 gap-2 border-t border-black px-4 py-4 font-mono text-[11px] font-bold uppercase tracking-wider sm:px-6 md:grid-cols-3 md:items-center md:px-8">
        <span>Resume Matcher</span>
        <span className="md:text-center">{t('home.footerNote')}</span>
        <span aria-hidden="true" className="md:text-right">
          CV — JD — PDF
        </span>
      </footer>
    </div>
  );
}
