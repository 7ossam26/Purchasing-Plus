import type { DataDraft, DataDraftPreview, DataEntity, DataPreview } from '@purchasing-plus/shared';

import { api, download } from './client.js';

const excel =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function upload<T>(
  operation: 'preview' | 'commit',
  entity: DataEntity,
  file: File,
  draft: DataDraft,
) {
  const body = new FormData();
  body.append('file', file);
  body.append('draft', JSON.stringify(draft));
  return api<T>(`/data/import/${entity}/${operation}`, {
    method: 'POST',
    body,
  });
}

export const dataApi = {
  template: (entity: DataEntity, blank = false) =>
    download(`/data/templates/${entity}${blank ? '?blank=1' : ''}`, excel),
  export: (entity: DataEntity) => download(`/data/export/${entity}`, excel),
  preview: (entity: DataEntity, file: File, draft: DataDraft) =>
    upload<DataDraftPreview>('preview', entity, file, draft),
  commit: (entity: DataEntity, file: File, draft: DataDraft) =>
    upload<DataPreview>('commit', entity, file, draft),
};
