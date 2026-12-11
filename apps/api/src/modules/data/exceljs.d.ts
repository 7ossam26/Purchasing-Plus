import type { DataValidation } from 'exceljs';

// ExcelJS 4.4 has the range API on every worksheet but leaves it out of its types.
declare module 'exceljs' {
  interface Worksheet {
    dataValidations: {
      add(range: string, validation: DataValidation): void;
    };
  }
}
