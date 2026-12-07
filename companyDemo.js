export function companyDemo(role, scenario) {
  const team = "demo-team";
  const project = { id: "demo-project", name: "Cocina de ensayo", author_id: "demo", revision: 1 };
  const sample = {
    members: [{ company_id: team, role, imperio_v2_companies: { name: "Empresa de ensayo" } }],
    projects: [project],
    stock_items: [{ id: "board", name: "Melamina", unit: "u", minimum: 8 }],
    stock_moves: [
      { id: "buy", item_id: "board", project_id: project.id, quantity: 10, created_at: "2026-11-12T12:00:00Z" },
      { id: "use", item_id: "board", project_id: project.id, quantity: -3, created_at: "2026-11-13T12:00:00Z" }
    ],
    finance_entries: [
      { id: "sale", project_id: project.id, kind: "income", amount: 200, entry_date: "2026-11-13", description: "Cobro" },
      { id: "cost", project_id: project.id, kind: "expense", amount: 100, entry_date: "2026-11-12", description: "Compra" }
    ]
  };
  const result = name => ({
    data: scenario === "empty" && !["members", "projects"].includes(name) ? [] : sample[name] || [],
    error: scenario === "error" && !["members", "projects"].includes(name) ? { message: "Error simulado de conexion" } : null
  });
  return {
    rpc: () => ({ data: [{ user_id: "demo", display_name: "Usuario de ensayo" }], error: null }),
    from: table => ({
      select: () => ({ eq: () => Promise.resolve(result(table.replace("imperio_v2_", ""))) })
    })
  };
}
