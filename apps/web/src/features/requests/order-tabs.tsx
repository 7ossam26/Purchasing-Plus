import {
  purchasingUi,
  requestUi,
  sectionsUi as copy,
} from '@purchasing-plus/shared/i18n/ar';
import { purchasingKeys } from '@purchasing-plus/shared/permissions';

import { SectionTrail } from '../../app/section-trail.js';
import { useCanAny } from '../../app/session.js';
import { Tabs } from '../../components/ui/tabs.js';

/** Place in the tree plus, for purchasing staff, the switch between the two order screens. */
export function OrderNavigation() {
  const purchasing = useCanAny(purchasingKeys);
  return (
    <div className="grid min-w-0 gap-2">
      <SectionTrail path="/requests" />
      {purchasing && (
        <Tabs
          variant="route"
          label={copy.orderViews}
          tabs={[
            { to: '/requests', label: requestUi.title },
            { to: '/purchasing', label: purchasingUi.modes },
          ]}
        />
      )}
    </div>
  );
}
