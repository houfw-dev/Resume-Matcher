import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GeneratePrompt } from '@/components/builder/generate-prompt';
import { MAX_JOB_DESCRIPTION_LENGTH } from '@/lib/constants/limits';

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params?.title ? `${key} ${params.title}` : key,
  }),
}));

describe('GeneratePrompt', () => {
  it('renders only the resume-only generate action when JD input is disabled', () => {
    const onGenerate = vi.fn();
    render(<GeneratePrompt type="cover-letter" isGenerating={false} onGenerate={onGenerate} />);

    expect(screen.queryByLabelText('cover-letter-job-description')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generateWithJd/ })).not.toBeInTheDocument();
    // Tailored resumes get an explicit note about the linked JD instead.
    expect(screen.getByText('builder.generatePrompt.tailoredJdNote')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /builder\.generatePrompt\.generateButton/ })
    );
    expect(onGenerate).toHaveBeenCalledTimes(1);
  });

  it('keeps a single enabled primary action while the JD box is empty', () => {
    const onGenerate = vi.fn();
    const onGenerateWithJobDescription = vi.fn();
    render(
      <GeneratePrompt
        type="cover-letter"
        isGenerating={false}
        onGenerate={onGenerate}
        showJobDescription
        jobDescription=""
        onJobDescriptionChange={vi.fn()}
        onGenerateWithJobDescription={onGenerateWithJobDescription}
      />
    );

    // With no JD pasted, the resume-only action IS the primary; the JD
    // variants do not render, so the user never faces a disabled blue button.
    const primary = screen.getByRole('button', {
      name: /builder\.generatePrompt\.generateButton/,
    });
    expect(primary).toBeEnabled();
    expect(screen.queryByRole('button', { name: /generateWithJd/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generateWithoutJd/ })).not.toBeInTheDocument();

    fireEvent.click(primary);
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(onGenerateWithJobDescription).not.toHaveBeenCalled();
  });

  it('promotes the JD-targeted action once a JD is pasted and keeps resume-only reachable', () => {
    const onGenerate = vi.fn();
    const onGenerateWithJobDescription = vi.fn();
    const onJobDescriptionChange = vi.fn();
    const props = {
      type: 'outreach' as const,
      isGenerating: false,
      onGenerate,
      showJobDescription: true,
      jobDescription: '',
      onJobDescriptionChange,
      onGenerateWithJobDescription,
    };
    const { rerender } = render(<GeneratePrompt {...props} />);

    const textarea = screen.getByLabelText('builder.generatePrompt.jobDescriptionLabel');
    expect(textarea).toHaveAttribute('maxlength', String(MAX_JOB_DESCRIPTION_LENGTH));
    fireEvent.change(textarea, { target: { value: 'Need Kubernetes' } });
    expect(onJobDescriptionChange).toHaveBeenCalledWith('Need Kubernetes');

    // Rerender with the new value, mirroring controlled state in the builder.
    rerender(<GeneratePrompt {...props} jobDescription="Need Kubernetes" />);

    const withJdButton = screen.getByRole('button', { name: /generateWithJd/ });
    expect(withJdButton).toBeEnabled();
    fireEvent.click(withJdButton);
    expect(onGenerateWithJobDescription).toHaveBeenCalledTimes(1);

    // Resume-only generation survives as a quiet text link next to the
    // promoted primary.
    fireEvent.click(screen.getByRole('button', { name: /generateWithoutJd/ }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('button', { name: /builder\.generatePrompt\.generateButton/ })
    ).not.toBeInTheDocument();
  });

  it('disables every action and shows the generating label while running', () => {
    render(
      <GeneratePrompt
        type="cover-letter"
        isGenerating
        onGenerate={vi.fn()}
        showJobDescription
        jobDescription="Need FastAPI"
        onJobDescriptionChange={vi.fn()}
        onGenerateWithJobDescription={vi.fn()}
      />
    );

    // While running, both actions swap their label for the generating text.
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => expect(button).toBeDisabled());
    expect(screen.getByText('common.generating')).toBeInTheDocument();
  });

  it('stops Enter key propagation from the JD textarea', () => {
    const parentKeyDown = vi.fn();
    render(
      <div onKeyDown={parentKeyDown}>
        <GeneratePrompt
          type="interview-prep"
          isGenerating={false}
          onGenerate={vi.fn()}
          showJobDescription
          jobDescription="Need FastAPI"
          onJobDescriptionChange={vi.fn()}
          onGenerateWithJobDescription={vi.fn()}
        />
      </div>
    );

    fireEvent.keyDown(screen.getByLabelText('builder.generatePrompt.jobDescriptionLabel'), {
      key: 'Enter',
    });
    expect(parentKeyDown).not.toHaveBeenCalled();
  });
});
