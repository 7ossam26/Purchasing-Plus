import {
  isPlanned,
  sectionKeys,
  type Section,
} from '@purchasing-plus/shared/permissions';

import { ModuleIcon } from '../app/module-icon.js';
import { SectionTrail } from '../app/section-trail.js';
import { can, useSession } from '../app/session.js';
import { HubTile } from '../components/shared/hub-tile.js';

export function SectionHub({ section }: { section: Section }) {
  const { profile } = useSession();
  // The route guard already requires one of these keys, so at least one tile remains.
  const available = section.items.filter((node) =>
    sectionKeys(node).some((key) => can(profile, key)),
  );
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path={section.path} />
      <header className="pb-2 text-center">
        <h1 className="text-title sm:text-title-wide">{section.label}</h1>
        <p className="mt-1 text-concrete">{section.description}</p>
      </header>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {available.map((node) => (
          <HubTile
            key={node.id}
            to={node.path}
            // Lets a screen that sits in two hubs close back to this one.
            state={{ hub: section.path }}
            icon={<ModuleIcon name={node.icon} />}
            title={node.label}
            description={node.description}
            planned={isPlanned(node)}
          />
        ))}
      </ul>
    </div>
  );
}
