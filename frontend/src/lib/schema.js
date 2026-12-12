// Normalises the /api/v1/analytics/schema payload so the UI works whatever the exact field names are.
export function normalizeTables(data) {
  const list = Array.isArray(data?.tables) ? data.tables : [];
  return list
    .map((t) => {
      const name = String(t?.name ?? t?.tableName ?? '');
      const columns = (Array.isArray(t?.columns) ? t.columns : []).map((c) => {
        const ref = c?.references ?? c?.foreignKey ?? c?.fk ?? c?.foreignKeyRef ?? null;
        return {
          name: String(c?.name ?? c?.columnName ?? ''),
          type: String(c?.type ?? c?.dataType ?? ''),
          nullable: c?.nullable !== false,
          primaryKey: Boolean(c?.primaryKey ?? c?.pk ?? c?.isPrimaryKey),
          references: typeof ref === 'string' && ref ? ref : null,
        };
      });
      return { name, columns, uploaded: name.startsWith('csv_') };
    })
    .filter((t) => t.name);
}
