export function projectEntries(entries, scope) {
  if (scope === "all") return entries;
  return entries.filter(entry => (entry.project_id || "") === scope);
}

export function financeTotals(entries) {
  let income = 0;
  let expenses = 0;
  for (const entry of entries) {
    const cents = Math.round(Number(entry.amount) * 100);
    if (entry.kind === "income") income += cents;
    if (entry.kind === "expense") expenses += cents;
  }
  return { income: income / 100, expenses: expenses / 100, balance: (income - expenses) / 100 };
}
