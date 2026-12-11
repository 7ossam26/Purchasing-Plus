import { createExpenseType } from '@purchasing-plus/shared';
import { admin, costUi as copy } from '@purchasing-plus/shared/i18n/ar';

import {
  MasterRecords,
  NameField,
  RecordForm,
  recordName,
} from '../../features/catalog/MasterRecords.js';
import { expenseTypesApi } from '../../lib/api/site-costs.js';

export function ExpenseTypesPage() {
  return (
    <MasterRecords
      area="expenseTypes"
      title={copy.expenseTypes}
      add={copy.addType}
      edit={copy.editType}
      empty={copy.emptyTypes}
      columns={[recordName]}
      list={expenseTypesApi.list}
      activate={({ id }) => expenseTypesApi.edit(id, { isActive: true })}
      deactivate={({ id }) => expenseTypesApi.deactivate(id)}
      remove={({ id }) => expenseTypesApi.remove(id)}
      form={(props) => (
        <RecordForm<ReturnType<typeof createExpenseType.parse>>
          {...props}
          read={(fields) => {
            const result = createExpenseType.safeParse({
              name: fields.get('name'),
            });
            return result.success
              ? { data: result.data }
              : { errors: { name: admin.validName } };
          }}
          save={(data) =>
            props.row
              ? expenseTypesApi.edit(props.row.id, data)
              : expenseTypesApi.create(data)
          }
        >
          {(errors) => <NameField row={props.row} error={errors.name} />}
        </RecordForm>
      )}
    />
  );
}
