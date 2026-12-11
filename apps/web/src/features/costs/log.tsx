import { formatDate, formatNumber } from '@purchasing-plus/shared';
import { cashUi, costUi as copy } from '@purchasing-plus/shared/i18n/ar';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, Images } from 'lucide-react';
import { useRef, useState } from 'react';

import { Pagination } from '../../components/shared/pagination.js';
import { errorDetails } from '../../components/shared/record-feedback.js';
import { Button } from '../../components/ui/button.js';
import { Chip } from '../../components/ui/chip.js';
import { Modal } from '../../components/ui/modal.js';
import { EmptyState } from '../../components/ui/states.js';
import { toast, toastError } from '../../components/ui/toast.js';
import { invalidateCash } from '../../lib/api/cash.js';
import type { RecordPage } from '../../lib/api/records.js';
import {
  costsApi,
  type CostScope,
  type SiteCost,
} from '../../lib/api/site-costs.js';
import { Money } from '../cash/balance.js';
import { ReverseDialog } from '../cash/forms.js';
import { Carousel } from '../catalog/Carousel.js';

function AddPhoto({ cost, scope }: { cost: SiteCost; scope: CostScope }) {
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const upload = useMutation({
    mutationFn: (file: File) => costsApi.addPhoto(scope, cost.id, file),
    onSuccess: () => {
      toast.success(copy.photoSaved);
      return invalidateCash(client);
    },
    onError: (error) => toastError(errorDetails(error)),
  });
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        aria-label={copy.addPhoto}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          if (file) upload.mutate(file);
          event.currentTarget.value = '';
        }}
      />
      <Button
        variant="ghost"
        className="text-small text-concrete"
        loading={upload.isPending}
        onClick={() => input.current?.click()}
      >
        <Camera size={18} strokeWidth={1.75} aria-hidden="true" />
        {copy.addPhoto}
      </Button>
    </>
  );
}

/** The history of costs. Reversed ones stay visible, marked, and outside every total. */
export function CostLog({
  page,
  scope,
  filtered,
  onPageChange,
}: {
  page: RecordPage<SiteCost>;
  scope: CostScope;
  filtered?: boolean;
  onPageChange: (page: number) => void;
}) {
  const [reversing, setReversing] = useState<number>();
  const [photos, setPhotos] = useState<SiteCost>();
  if (!page.items.length)
    return (
      <div className="rounded-panel border border-seam bg-paper">
        <EmptyState title={filtered ? copy.noMatches : copy.noHistory} />
      </div>
    );
  return (
    <>
      <ul className="divide-y divide-seam rounded-panel border border-seam bg-paper">
        {page.items.map((cost) => (
          <li key={cost.id} className="grid gap-2 p-3 sm:p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="grid min-w-0 gap-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {cost.type?.name ?? copy.materials}
                  {scope === 'own' && <bdi>– {cost.site.name}</bdi>}
                  {cost.reversedById !== null && <Chip>{copy.reversed}</Chip>}
                </p>
                <p className="whitespace-pre-line wrap-anywhere">
                  {cost.description}
                </p>
                {cost.items.length > 0 && (
                  <ul className="text-small">
                    {cost.items.map((item) => (
                      <li key={item.lineNo}>
                        {copy.itemLine(
                          item.name,
                          formatNumber(item.quantity),
                          item.unitName,
                        )}{' '}
                        (<Money value={item.lineTotal} />)
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-small text-concrete">
                  {formatDate(cost.spentOn)}
                  {scope === 'site' && (
                    <>
                      {' · '}
                      {cost.payer.kind === 'custody'
                        ? copy.fromCustody(cost.payer.name)
                        : copy.fromTreasury(cost.payer.name)}
                    </>
                  )}
                  {' · '}
                  {copy.by(cost.recordedBy)}
                </p>
              </div>
              <p
                className={
                  'shrink-0 font-bold ' +
                  (cost.reversedById === null
                    ? ''
                    : 'text-concrete line-through')
                }
              >
                <Money value={cost.amount} />
              </p>
            </div>
            <div className="-ms-4 flex flex-wrap empty:hidden">
              {cost.images.length > 0 && (
                <Button
                  variant="ghost"
                  className="text-small text-concrete"
                  onClick={() => setPhotos(cost)}
                >
                  <Images size={18} strokeWidth={1.75} aria-hidden="true" />
                  {copy.openPhotos(formatNumber(cost.images.length))}
                </Button>
              )}
              {cost.canAddImage && <AddPhoto cost={cost} scope={scope} />}
              {cost.canReverse && (
                <Button
                  variant="ghost"
                  className="text-small text-concrete"
                  onClick={() => setReversing(cost.movementId)}
                >
                  {cashUi.reverse}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Pagination {...page} onPageChange={onPageChange} />
      {reversing !== undefined && (
        <ReverseDialog
          movementId={reversing}
          onClose={() => setReversing(undefined)}
        />
      )}
      {photos && (
        <Modal open title={copy.photo} onClose={() => setPhotos(undefined)}>
          <Carousel
            name={copy.photo}
            images={photos.images.map((image, order) => ({
              ...image,
              order,
              isCover: false,
              crop: null,
            }))}
          />
        </Modal>
      )}
    </>
  );
}
