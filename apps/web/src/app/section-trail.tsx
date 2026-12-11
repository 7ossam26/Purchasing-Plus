import { ar, sectionsUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { sectionTrail } from '@purchasing-plus/shared/permissions';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

/**
 * Where the page at `path` sits in the section tree, with a way back to each parent hub.
 * `leaf` names one record opened below that page, which then becomes a link too.
 */
export function SectionTrail({ path, leaf }: { path: string; leaf?: string }) {
  const nodes = sectionTrail(path);
  if (!nodes.length) return null;
  const trail = leaf ? [...nodes, { path: '', label: leaf }] : nodes;
  const current = trail.at(-1)!;
  return (
    <nav aria-label={copy.trail}>
      <ol className="flex flex-wrap items-center text-small">
        {[{ path: '/', label: ar.common.home }, ...trail.slice(0, -1)].map(
          (parent) => (
            <li key={parent.path} className="flex items-center">
              <Link
                to={parent.path}
                className="inline-flex min-h-target items-center rounded-control px-2 text-concrete hover:bg-plaster hover:text-ink"
              >
                {parent.label}
              </Link>
              <ChevronRight
                className="rtl-mirror shrink-0 text-concrete"
                size={16}
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </li>
          ),
        )}
        <li
          aria-current="page"
          className="inline-flex min-h-target items-center px-2 font-semibold"
        >
          {current.label}
        </li>
      </ol>
    </nav>
  );
}
