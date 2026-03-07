import { useEffect, useRef, type ChangeEvent, type RefObject } from 'react';
import { Expand, Rows3, Upload, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Textarea } from '@/components/ui/textarea';
import {
  countWords,
  type TranscriptSlot,
} from '@/components/deposition-workspace/config';
import {
  TRANSCRIPT_UPLOAD_ACCEPT,
  TRANSCRIPT_UPLOAD_FORMATS_LABEL,
} from '@/lib/transcript-upload';

type TranscriptEditorCardProps = {
  description: string;
  disabled: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  isExpanded: boolean;
  isUploading: boolean;
  onChange: (value: string) => void;
  onCollapse: () => void;
  onExpand: () => void;
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onUploadClick: () => void;
  slot: TranscriptSlot;
  title: string;
  value: string;
};

export function TranscriptEditorCard({
  description,
  disabled,
  inputRef,
  isExpanded,
  isUploading,
  onChange,
  onCollapse,
  onExpand,
  onFileChange,
  onUploadClick,
  slot,
  title,
  value,
}: TranscriptEditorCardProps) {
  const label = slot === 'A' ? 'Deposition A' : 'Deposition B';
  const helper =
    slot === 'A'
      ? 'Use the baseline version of the testimony.'
      : 'Use the competing or later testimony.';
  const expandedTextareaRef = useRef<HTMLTextAreaElement>(null);
  const transcriptId = `transcript-${slot.toLowerCase()}`;
  const wordCount = countWords(value);

  useEffect(() => {
    if (!isExpanded) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      expandedTextareaRef.current?.focus();
    });

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCollapse();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(frameId);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isExpanded, onCollapse]);

  return (
    <>
      <Card className="border border-border/80 bg-card shadow-[var(--panel-shadow)]">
        <CardHeader className="gap-4 border-b border-border/60 pb-5">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="px-3 py-1">
                {label}
              </Badge>
              <Badge variant="secondary">{helper}</Badge>
              <Badge variant="outline" className="bg-background/80">
                Supports .txt + audio
              </Badge>
            </div>
            <CardTitle className="text-lg sm:text-xl">{title}</CardTitle>
            <CardDescription className="max-w-2xl leading-6">
              {description}
            </CardDescription>
          </div>

          <CardAction className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || isUploading}
              onClick={onExpand}
              className="w-full sm:w-auto"
            >
              <Expand data-icon="inline-start" />
              Expand editor
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || isUploading}
              onClick={onUploadClick}
              className="w-full sm:w-auto"
            >
              <Upload data-icon="inline-start" />
              {isUploading ? 'Processing file...' : 'Import transcript'}
            </Button>
          </CardAction>

          <input
            ref={inputRef}
            accept={TRANSCRIPT_UPLOAD_ACCEPT}
            className="sr-only"
            type="file"
            onChange={onFileChange}
          />
        </CardHeader>

        <CardContent className="pt-5">
          <FieldGroup>
            <Field className="gap-3">
              <FieldContent className="gap-2">
                <FieldLabel htmlFor={transcriptId}>Transcript body</FieldLabel>
                <FieldDescription>
                  Paste the transcript here, import a .txt file, or transcribe a supported
                  audio upload without leaving the workspace.
                </FieldDescription>
              </FieldContent>

              <div className="rounded-[1.25rem] border border-border/70 bg-muted/[0.14] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="px-3 py-1">
                      Scroll inside editor
                    </Badge>
                    <Badge variant="outline" className="bg-background/85 px-3 py-1">
                      {wordCount} words
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={disabled || isUploading}
                    onClick={onExpand}
                    className="w-full sm:w-auto"
                  >
                    <Rows3 data-icon="inline-start" />
                    Open full-screen editor
                  </Button>
                </div>

                <Textarea
                  id={transcriptId}
                  disabled={disabled}
                  value={value}
                  spellCheck={false}
                  onChange={(event) => onChange(event.target.value)}
                  className="h-[20rem] max-h-[20rem] min-h-[20rem] resize-none overflow-y-auto rounded-[1.1rem] border-border/80 bg-background/95 px-4 py-4 text-sm leading-7 shadow-[inset_0_1px_2px_rgba(63,46,29,0.04)] [field-sizing:fixed] [scrollbar-gutter:stable]"
                />
              </div>
            </Field>
          </FieldGroup>
        </CardContent>

        <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 bg-muted/18">
          <div className="flex flex-wrap gap-2">
            <Badge variant="secondary">{wordCount} words</Badge>
            <Badge variant="outline">
              {value.trim() ? 'Ready to analyze' : 'Waiting for text'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Supports direct paste plus {TRANSCRIPT_UPLOAD_FORMATS_LABEL} uploads.
          </p>
        </CardFooter>
      </Card>

      {isExpanded ? (
        <div
          className="fixed inset-0 z-50 flex items-stretch justify-center bg-background/72 p-3 backdrop-blur-md sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`${transcriptId}-expanded-title`}
        >
          <Card className="flex h-full max-h-[calc(100vh-1.5rem)] w-full max-w-6xl flex-col border border-border/80 bg-card/98 shadow-[0_24px_80px_rgba(37,30,20,0.24)] sm:max-h-[calc(100vh-3rem)]">
            <CardHeader className="gap-4 border-b border-border/60 pb-5">
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="px-3 py-1">
                    {label}
                  </Badge>
                  <Badge variant="secondary">{helper}</Badge>
                  <Badge variant="outline" className="bg-background/85">
                    Full-screen editor
                  </Badge>
                </div>
                <CardTitle id={`${transcriptId}-expanded-title`} className="text-xl sm:text-2xl">
                  {title}
                </CardTitle>
                <CardDescription className="max-w-3xl leading-6">
                  Edit, paste, import .txt files, and transcribe supported audio here without
                  stretching the main workspace.
                </CardDescription>
              </div>

              <CardAction className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled || isUploading}
                  onClick={onUploadClick}
                  className="w-full sm:w-auto"
                >
                  <Upload data-icon="inline-start" />
                  {isUploading ? 'Processing file...' : 'Import transcript'}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={onCollapse}
                  className="w-full sm:w-auto"
                >
                  <X data-icon="inline-start" />
                  Close editor
                </Button>
              </CardAction>
            </CardHeader>

            <CardContent className="flex min-h-0 flex-1 flex-col gap-4 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[1.1rem] border border-border/70 bg-muted/[0.18] px-4 py-3">
                <p className="text-sm text-muted-foreground">
                  Escape closes this editor. Your transcript stays synced with the main card.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="secondary">{wordCount} words</Badge>
                  <Badge variant="outline" className="bg-background/85">
                    Internal scroll enabled
                  </Badge>
                </div>
              </div>

              <Textarea
                ref={expandedTextareaRef}
                id={`${transcriptId}-expanded`}
                disabled={disabled}
                value={value}
                spellCheck={false}
                onChange={(event) => onChange(event.target.value)}
                className="h-full min-h-0 flex-1 resize-none overflow-y-auto rounded-[1.35rem] border-border/80 bg-background/95 px-5 py-5 text-sm leading-7 shadow-[inset_0_1px_2px_rgba(63,46,29,0.04)] [field-sizing:fixed] [scrollbar-gutter:stable] sm:text-[0.95rem]"
              />
            </CardContent>
          </Card>
        </div>
      ) : null}
    </>
  );
}
