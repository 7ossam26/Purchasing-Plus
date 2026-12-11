import { sectionsUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Chip } from '../ui/chip.js';

/** One destination in a hub. `compact` stacks the tile on phones so two fit in a row. */
export function HubTile({
  to,
  state,
  icon,
  title,
  description,
  planned = false,
  compact = false,
}: {
  to: string;
  state?: unknown;
  icon: ReactNode;
  title: string;
  description: string;
  planned?: boolean;
  compact?: boolean;
}) {
  return (
    <li>
      <Link
        to={to}
        state={state}
        className={
          'flex h-full gap-3 rounded-panel border border-seam bg-paper p-4 transition-colors hover:border-concrete hover:bg-plaster ' +
          (compact
            ? 'flex-col items-start sm:flex-row sm:items-center'
            : 'items-center')
        }
      >
        <span className="grid size-target shrink-0 place-items-center rounded-control bg-plaster">
          {icon}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-subtitle wrap-anywhere">{title}</span>
            {planned && <Chip>{copy.soon}</Chip>}
          </span>
          <span
            className={
              'block text-small text-concrete ' +
              (compact ? 'max-sm:hidden' : '')
            }
          >
            {description}
          </span>
        </span>
        <ChevronRight
          className={
            'rtl-mirror shrink-0 text-concrete ' +
            (compact ? 'max-sm:hidden' : '')
          }
          size={20}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </Link>
    </li>
  );
}
