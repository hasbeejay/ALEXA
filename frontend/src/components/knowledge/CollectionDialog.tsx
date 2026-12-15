import { BookOpen, Building2, GraduationCap, Info, Library, MapPin, Scale, Wallet, Award, ClipboardCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../../services/api';
import type { KnowledgeCollection } from '../../types';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { useUIStore } from '../../store/uiStore';

const ICONS = [
  { value: 'library', label: 'Library', icon: Library },
  { value: 'graduation-cap', label: 'Admissions', icon: GraduationCap },
  { value: 'book-open', label: 'Academics', icon: BookOpen },
  { value: 'clipboard-check', label: 'Exams', icon: ClipboardCheck },
  { value: 'wallet', label: 'Fees', icon: Wallet },
  { value: 'building-2', label: 'Departments', icon: Building2 },
  { value: 'award', label: 'Scholarships', icon: Award },
  { value: 'scale', label: 'Policies', icon: Scale },
  { value: 'map-pin', label: 'Campus', icon: MapPin },
  { value: 'info', label: 'General', icon: Info },
];

export function CollectionDialog({
  open,
  collection,
  onClose,
  onSaved,
}: {
  open: boolean;
  collection: KnowledgeCollection | null;
  onClose: () => void;
  onSaved: (collection: KnowledgeCollection) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState('library');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pushToast = useUIStore((state) => state.pushToast);

  useEffect(() => {
    if (open) {
      setName(collection?.name ?? '');
      setDescription(collection?.description ?? '');
      setIcon(collection?.icon ?? 'library');
      setError(null);
      setSaving(false);
    }
  }, [open, collection]);

  const submit = async () => {
    if (!name.trim() || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = collection
        ? await api.updateCollection(collection.id, {
            name: name.trim(),
            description: description.trim(),
            icon,
          })
        : await api.createCollection({
            name: name.trim(),
            description: description.trim(),
            icon,
          });
      pushToast({
        type: 'success',
        title: collection ? 'Collection updated' : 'Collection created',
      });
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save this collection.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={collection ? 'Edit collection' : 'New knowledge collection'}
      description="Collections group related source material so retrieval can be scoped to the right area."
      icon={<Library className="h-5 w-5" />}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={saving} disabled={!name.trim()}>
            {collection ? 'Save changes' : 'Create collection'}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Collection name
          </span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="field"
            placeholder="e.g. Faculty of Computing"
            maxLength={80}
            autoFocus
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">
            Description
          </span>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className="field min-h-24"
            placeholder="What belongs in this collection?"
            maxLength={500}
          />
        </label>
        <div>
          <span className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-ink-faint">Icon</span>
          <div className="grid grid-cols-5 gap-2">
            {ICONS.map((option) => {
              const Icon = option.icon;
              const active = icon === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setIcon(option.value)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl border px-1 py-2 text-[9px] font-medium transition-colors',
                    active
                      ? 'border-denim/50 bg-denim/10 text-denim dark:border-glacier/40 dark:bg-glacier/10 dark:text-glacier'
                      : 'border-[color:var(--glass-line)] text-ink-faint hover:bg-denim/5 dark:hover:bg-white/5',
                  )}
                  title={option.label}
                  aria-pressed={active}
                >
                  <Icon className="h-4 w-4" />
                  <span className="truncate">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
        {error ? (
          <p className="rounded-xl border border-[#b93a3a]/20 bg-[#b93a3a]/[0.06] px-3 py-2 text-xs leading-relaxed text-[#8f3a3a] dark:text-[#ffb1b1]">
            {error}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
