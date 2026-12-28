export const OPS_APPROVED_SOURCE_RANGES = {
  sales: ["'Sales'!A1:J992"],
  operationsPassengerList: ["'Ops Passenger'!A1:I992"],
  operationsDepartureControl: ["'Ops Departure'!A1:F997"],
} as const;

/** Exact range and workbook allowlist for the read-only Ops mirror adapter. */
export function isApprovedOpsSourceRange(
  spreadsheetId: string,
  range: string,
  salesSpreadsheetId: string,
  operationsSpreadsheetId: string,
): boolean {
  const salesRange = OPS_APPROVED_SOURCE_RANGES.sales.includes(
    range as (typeof OPS_APPROVED_SOURCE_RANGES.sales)[number],
  );
  const operationsRanges = [
    ...OPS_APPROVED_SOURCE_RANGES.operationsPassengerList,
    ...OPS_APPROVED_SOURCE_RANGES.operationsDepartureControl,
  ];
  const operationsRange = operationsRanges.includes(
    range as (typeof operationsRanges)[number],
  );

  return (
    (salesRange && spreadsheetId === salesSpreadsheetId) ||
    (operationsRange && spreadsheetId === operationsSpreadsheetId)
  );
}
