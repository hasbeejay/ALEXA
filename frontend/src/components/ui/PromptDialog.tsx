import { useEffect, useRef, useState } from 'react';
import { Button } from './Button';
import { Modal } from './Modal';

interface PromptDialogProps {
  open: boolean;
  title: string;
  description?: string;
  label?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  busy?: boolean;
  maxLength?: number;
  multiline?: boolean;
  onClose: () => void;
  onSubmit: (value: string) => void | Promise<void>;
}

export function PromptDialog({
  open,
  title,
  description,
  label,
  placeholder,
  initialValue = '',
  confirmLabel = 'Save',
  busy = false,
  maxLength = 160,
  multiline = false,
  onClose,
  onSubmit,
}: PromptDialogProps) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (open) {
      setValue(initialValue);
      window.setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open, initialValue]);

  const submit = async () => {
    const clean = value.trim();
    if (!clean) return;
    await onSubmit(clean);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy} disabled={!value.trim()}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <label className="block">
        {label ? <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-ink-faint">{label}</span> : null}
        {multiline ? (
          <textarea
            ref={(node) => {
              inputRef.current = node;
            }}
            className="field min-h-28"
            value={value}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) void submit();
            }}
          />
        ) : (
          <input
            ref={(node) => {
              inputRef.current = node;
            }}
            className="field"
            value={value}
            maxLength={maxLength}
            placeholder={placeholder}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void submit();
            }}
          />
        )}
      </label>
      <p className="mt-2 text-right text-xs text-ink-faint">
        {value.length}/{maxLength}
      </p>
    </Modal>
  );
}
