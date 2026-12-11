import { costUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';

import { SectionTrail } from '../../app/section-trail.js';
import { useCan } from '../../app/session.js';
import { LoadRecord } from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { CustodyBalance } from '../../features/cash/balance.js';
import { SiteCostDialog } from '../../features/costs/form.js';
import { CostLog } from '../../features/costs/log.js';
import { cashApi, cashKey } from '../../lib/api/cash.js';
import { costsApi, costsKey } from '../../lib/api/site-costs.js';

function MyBalance() {
  const query = useQuery({
    queryKey: [...cashKey, 'custody', 'me'],
    queryFn: ({ signal }) => cashApi.custody('me', signal),
  });
  return (
    <div className="rounded-panel border border-seam bg-paper p-4">
      <p className="text-small text-concrete">{copy.myBalance}</p>
      <LoadRecord query={query}>
        {({ balance }) => (
          <p className="text-section">
            <CustodyBalance balance={balance} own />
          </p>
        )}
      </LoadRecord>
    </div>
  );
}

export function DirectPurchasesPage() {
  const seesCustody = useCan('custodies.view');
  const [page, setPage] = useState(1);
  const [recording, setRecording] = useState(false);
  const query = useQuery({
    queryKey: [...costsKey, 'own', page],
    queryFn: ({ signal }) => costsApi.own(page, signal),
  });
  return (
    <div className="mx-auto grid max-w-5xl gap-4">
      <SectionTrail path="/procurement/materials/direct" />
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-title sm:text-title-wide">{copy.direct}</h1>
        <Button onClick={() => setRecording(true)}>
          <Plus size={20} strokeWidth={1.75} aria-hidden="true" />
          {copy.record}
        </Button>
      </header>
      {seesCustody && <MyBalance />}
      <section aria-labelledby="own-costs" className="grid gap-3">
        <h2 id="own-costs" className="text-section">
          {copy.history}
        </h2>
        <LoadRecord query={query}>
          {(result) => (
            <CostLog page={result} scope="own" onPageChange={setPage} />
          )}
        </LoadRecord>
      </section>
      {recording && (
        <SiteCostDialog scope="own" onClose={() => setRecording(false)} />
      )}
    </div>
  );
}
