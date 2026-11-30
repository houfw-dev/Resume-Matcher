import { ResumePreviewProvider } from '@/components/common/resume_previewer_context';
import { WorkspaceShell } from '@/components/navigation/workspace-shell';
import { StatusCacheProvider } from '@/lib/context/status-cache';
import { LanguageProvider } from '@/lib/context/language-context';
import { LocalizedErrorBoundary } from '@/components/common/error-boundary';
import { ToastProvider } from '@/components/ui/toast';
import { ThemeProvider } from '@/lib/context/theme-context';

export default function DefaultLayout({ children }: { children: React.ReactNode }) {
  return (
    <StatusCacheProvider>
      <LanguageProvider>
        <ResumePreviewProvider>
          <LocalizedErrorBoundary>
            <ToastProvider>
              <ThemeProvider>
                <WorkspaceShell>{children}</WorkspaceShell>
              </ThemeProvider>
            </ToastProvider>
          </LocalizedErrorBoundary>
        </ResumePreviewProvider>
      </LanguageProvider>
    </StatusCacheProvider>
  );
}
