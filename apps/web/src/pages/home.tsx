import { ar } from '@purchasing-plus/shared/i18n/ar';
import {
  homeSections,
  isPlanned,
  sectionKeys,
} from '@purchasing-plus/shared/permissions';
import { FolderOpen } from 'lucide-react';

import { ModuleIcon } from '../app/module-icon.js';
import { can, useSession } from '../app/session.js';
import { HubTile } from '../components/shared/hub-tile.js';
import { EmptyState } from '../components/ui/states.js';
import { HomeHeader, HomeInbox } from '../features/inbox/home-inbox.js';

export function HomePage() {
  const { profile } = useSession();
  const available = homeSections.filter((node) =>
    sectionKeys(node).some((key) => can(profile, key)),
  );
  return (
    <div className="mx-auto grid min-w-0 max-w-5xl gap-8">
      <h1 className="sr-only">
        <bdi dir="ltr">{ar.appName}</bdi>
      </h1>
      <div className="grid min-w-0 gap-4">
        <HomeHeader />
        <section aria-labelledby="home-modules" className="grid gap-3">
          <h2 id="home-modules" className="text-section">
            {ar.navigation.modules}
          </h2>
          {available.length === 0 ? (
            <div className="rounded-panel border border-seam bg-paper">
              <EmptyState
                title={ar.navigation.noModules}
                description={ar.navigation.contactAdmin}
                icon={<FolderOpen size={24} strokeWidth={1.75} />}
              />
            </div>
          ) : (
            <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {available.map((node) => (
                <HubTile
                  key={node.id}
                  compact
                  to={node.path}
                  icon={<ModuleIcon name={node.icon} />}
                  title={node.label}
                  description={node.description}
                  planned={isPlanned(node)}
                />
              ))}
            </ul>
          )}
        </section>
      </div>
      <HomeInbox />
    </div>
  );
}
