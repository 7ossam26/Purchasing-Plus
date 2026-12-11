import { sectionsUi as copy } from '@purchasing-plus/shared/i18n/ar';
import type { Module } from '@purchasing-plus/shared/permissions';

import { ModuleIcon } from '../app/module-icon.js';
import { SectionTrail } from '../app/section-trail.js';
import { Chip } from '../components/ui/chip.js';

/** A screen whose place in the structure is settled but whose work has not been built yet. */
export function PlannedPage({ module }: { module: Module }) {
  const details = copy.planned[module.id as keyof typeof copy.planned];
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={module.path} />
      <section className="grid gap-4 rounded-panel border border-seam bg-paper p-4 sm:p-6">
        <header className="flex items-start gap-3">
          <span className="grid size-target shrink-0 place-items-center rounded-control bg-plaster">
            <ModuleIcon name={module.icon} />
          </span>
          <div className="grid min-w-0 gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-title sm:text-title-wide">{module.label}</h1>
              <Chip>{copy.soon}</Chip>
            </div>
            <p className="text-concrete">{module.description}</p>
          </div>
        </header>
        <p>{copy.notReady}</p>
        <div className="grid gap-2">
          <h2 className="text-subtitle">{copy.willHold}</h2>
          <ul className="grid list-disc gap-1 ps-5">
            {details.contents.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
