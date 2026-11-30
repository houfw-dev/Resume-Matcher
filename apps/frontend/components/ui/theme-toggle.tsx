'use client';

import Moon from 'lucide-react/dist/esm/icons/moon';
import Sun from 'lucide-react/dist/esm/icons/sun';
import { useTheme } from '@/lib/context/theme-context';
import { useTranslations } from '@/lib/i18n';
import { cn } from '@/lib/utils';

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslations();
  const isDark = theme === 'dark';
  const label = isDark ? t('common.switchToLight') : t('common.switchToDark');
  const Icon = isDark ? Sun : Moon;

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={isDark}
      title={label}
      className={cn(
        'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 border-l border-border bg-background px-4 font-mono text-xs font-semibold text-foreground transition-colors hover:bg-secondary focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-primary',
        className
      )}
    >
      <Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.75} />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
