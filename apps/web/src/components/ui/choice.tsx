import { Check } from 'lucide-react';
import type { ReactNode } from 'react';

export interface ChoiceOption {
  value: string;
  label: string;
  description?: string;
  icon?: ReactNode;
}
export function ChipSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly ChoiceOption[];
  value: readonly string[];
  onChange: (values: string[]) => void;
}) {
  return (
    <div
      aria-label={label}
      role="group"
      className="chip-strip flex min-w-0 gap-2 overflow-x-auto p-1"
    >
      {options.map((option) => {
        const selected = value.includes(option.value);
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() =>
              onChange(
                selected
                  ? value.filter((v) => v !== option.value)
                  : [...value, option.value],
              )
            }
            className="inline-flex min-h-target min-w-target max-w-full shrink-0 items-center gap-1 rounded-full border border-concrete bg-paper px-3 py-1 text-start text-small font-semibold text-ink hover:bg-plaster aria-pressed:border-ppr aria-pressed:bg-ppr-wash aria-pressed:text-ppr-deep"
          >
            {selected && (
              <Check
                size={16}
                strokeWidth={1.75}
                className="shrink-0"
                aria-hidden="true"
              />
            )}
            {option.icon}
            <span className="min-w-0 wrap-anywhere">{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
export function SelectableCard({
  name,
  option,
  selected,
  onSelect,
}: {
  name: string;
  option: ChoiceOption;
  selected: boolean;
  onSelect: (value: string) => void;
}) {
  return (
    <label className="relative flex min-h-target cursor-pointer items-start gap-3 rounded-panel border border-seam bg-paper p-4 has-checked:border-ppr has-checked:bg-ppr-wash has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ppr">
      <input
        className="mt-1.5 size-4 shrink-0 accent-ppr"
        type="radio"
        name={name}
        value={option.value}
        checked={selected}
        onChange={() => onSelect(option.value)}
      />
      <span>
        <span className="flex items-center gap-2 text-subtitle">
          {option.icon}
          {option.label}
        </span>
        {option.description && (
          <span className="block text-small text-concrete">
            {option.description}
          </span>
        )}
      </span>
    </label>
  );
}
export function ToggleRow({
  label,
  description,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="flex min-h-target cursor-pointer items-center justify-between gap-3 rounded-control border border-seam bg-paper p-3">
      <span>
        <span className="block text-subtitle">{label}</span>
        {description && (
          <span className="block text-small text-concrete">{description}</span>
        )}
      </span>
      <span className="relative shrink-0">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <span
          aria-hidden="true"
          className="flex h-6 w-11 items-center rounded-full bg-neutral-fg p-1 peer-checked:justify-end peer-checked:bg-ppr peer-focus-visible:outline-2 peer-focus-visible:outline-offset-3 peer-focus-visible:outline-ppr"
        >
          <span className="size-4 rounded-full bg-paper" />
        </span>
      </span>
    </label>
  );
}
