import React, { useEffect, useMemo, useState } from "react";
import { companyApi } from "./state/company.js";
import { financeTotals, projectEntries } from "./state/companyLedger.js";
import { exportSurveyPhotos, withPhotoAlignments } from "./engine/surveyPhotos.js";
import { suggestManufacturingStock } from "./engine/manufacturingStock.js";

export default function CompanyView({ client, user, section, form, project, onOpen, onSaved }) {
  const api = useMemo(() => client && companyApi(client), [client]);
  const [memberships, setMemberships] = useState([]);
  const [companyId, setCompanyId] = useState("");
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [projectFilter, setProjectFilter] = useState("all");
  const [manufacturingProject, setManufacturingProject] = useState("");
  const [readAt, setReadAt] = useState("");
  const membership = memberships.find(item => item.company_id === companyId);
  const canWrite = ["owner", "editor"].includes(membership?.role);
  const owner = membership?.role === "owner";
  const readKey = `imperio-v2-company-read:${user?.id}:${companyId}`;

  useEffect(() => {
    setReadAt(localStorage.getItem(readKey) || "");
  }, [readKey]);

  useEffect(() => {
    if (!companyId || section !== "messages") return;
    const timer = setInterval(() => setRefresh(value => value + 1), 30000);
    return () => clearInterval(timer);
  }, [companyId, section]);

  useEffect(() => {
    if (!api || !user?.id) return;
    let active = true;
    api.memberships(user.id).then(data => {
      if (!active) return;
      setMemberships(data);
      setCompanyId(previous => data.some(item => item.company_id === previous) ? previous : data[0]?.company_id || "");
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [api, user?.id]);

  useEffect(() => {
    if (!api || !membership) return;
    let active = true;
    setError("");
    const tables = ["projects", ...(section === "messages" ? ["messages"] :
      section === "inventory" ? ["stock_items", "stock_moves"] :
      section === "finance" && owner ? ["finance_entries"] : [])];
    if (owner && ["inventory", "finance"].includes(section)) tables.push("manufacturing");
    Promise.all([section === "projects" ? api.members(companyId).catch(() => []) : api.members(companyId),
      ...tables.map(name => api.list(name, companyId))])
      .then(([members, ...lists]) => {
        if (active) setRows({ companyId, section, members, ...Object.fromEntries(tables.map((name, index) => [name, lists[index]])) });
      })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [api, companyId, membership, owner, section, refresh]);

  async function action(callback) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await callback();
      setRefresh(value => value + 1);
      setNotice("Cambios guardados.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function submit(event, callback) {
    event.preventDefault();
    const target = event.currentTarget;
    const values = new FormData(target);
    return action(async () => { await callback(values); target.reset(); });
  }

  if (!api || !user?.id) return <section className="card empty-panel"><h2>Empresa</h2><p>La conexion con Supabase no esta configurada. La biblioteca local sigue disponible.</p></section>;
  const data = rows?.companyId === companyId && rows?.section === section ? rows : null;
  const label = id => data?.members.find(member => member.user_id === id)?.display_name || "Integrante";
  const linked = project?.company_id === companyId ? project : null;
  const projects = data?.projects || [];
  const manufacturingForm = projects.find(item => item.id === manufacturingProject)?.data?.form;
  const stockProposal = section === "inventory" && manufacturingForm
    ? suggestManufacturingStock(manufacturingForm, data.stock_items) : null;
  const projectName = id => projects.find(item => item.id === id)?.name || "Sin proyecto";
  const scope = projects.some(item => item.id === projectFilter) || projectFilter === "" ? projectFilter : "all";
  const movements = projectEntries(data?.stock_moves || [], scope);
  const entries = projectEntries(data?.finance_entries || [], scope);
  const totals = financeTotals(entries);
  const formatAmount = value => value.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const unread = (data?.messages || []).filter(message => message.author_id !== user.id
    && Date.parse(message.created_at) > (Date.parse(readAt) || 0));
  const projectField = () => <label>Proyecto<select name="project"><option value="">Sin proyecto</option>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
  const title = { projects: "Proyectos compartidos", messages: "Comunicaciones", inventory: "Inventario", finance: "Finanzas" }[section];
  return <section>
    <div className="page-head"><h2>{title}</h2><div className="page-head-actions">
      <label>Empresa<select value={companyId} onChange={event => setCompanyId(event.target.value)}>
        {!companyId && <option value="">Sin empresa</option>}
        {memberships.map(item => <option key={item.company_id} value={item.company_id}>{item.imperio_v2_companies?.name}</option>)}
      </select></label>
      <button type="button" className="secondary" disabled={!companyId || busy} onClick={() => setRefresh(value => value + 1)}>Actualizar</button>
    </div></div>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!companyId && !error && <p>Esta cuenta no tiene una empresa asignada.</p>}
    {membership && <p>Rol: {({ owner: "Propietario", editor: "Editor", viewer: "Lector" })[membership.role]}</p>}
    {section === "finance" && membership && !owner && <p>Finanzas esta disponible solo para propietarios.</p>}
    {data && section === "projects" && <>
      {canWrite && <button type="button" disabled={busy || !form.selectedFurnitureType} onClick={() => action(async () => {
        const current = { ...form, environments: withPhotoAlignments(form.environments) };
        delete current.companyProject;
        const surveyPhotos = await exportSurveyPhotos(current.environments);
        const saved = await api.saveProject(companyId, linked, form.projectName || `Proyecto ${form.projectNumber || "sin numero"}`, { form: current, surveyPhotos });
        onSaved(saved);
      })}>{linked ? "Guardar cambios compartidos" : "Compartir proyecto actual"}</button>}
      <ul>{projects.filter(item => !item.archived_at).map(item => <li key={item.id}>
        <button type="button" className="secondary" disabled={busy} onClick={() => action(() => onOpen(item))}>{item.name}</button>
        {" "}{label(item.author_id)} · Revision {item.revision}
      </li>)}</ul>
    </>}
    {data && section === "messages" && <>
      {unread.length > 0 && <p role="status">{unread.length} mensajes nuevos{" "}
        <button type="button" className="secondary" onClick={() => {
          const latest = unread.reduce((max, item) => Math.max(max, Date.parse(item.created_at)), 0);
          const seen = new Date(latest).toISOString();
          localStorage.setItem(readKey, seen);
          setReadAt(seen);
        }}>Marcar como leidos</button>
      </p>}
      {canWrite && <form className="form-grid" onSubmit={event => submit(event, values => api.insert("messages", companyId, {
        body: String(values.get("body")).trim(), recipient_id: values.get("recipient") || null, project_id: values.get("project") || null
      }))}>
        <label>Para<select name="recipient"><option value="">Todos</option>{data.members.filter(item => item.user_id !== user.id).map(item => <option key={item.user_id} value={item.user_id}>{item.display_name}</option>)}</select></label>
        {projectField()}<label>Mensaje<textarea name="body" required maxLength={8000} /></label>
        <button className="company-send" disabled={busy}>Enviar</button>
      </form>}
      <ul>{[...data.messages].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(item => <li key={item.id}><strong>{label(item.author_id)} · {item.recipient_id ? `Privado para ${label(item.recipient_id)}` : "Todos"}</strong><p>{item.body}</p></li>)}</ul>
    </>}
    {data && (section === "inventory" || (section === "finance" && owner)) && (
      <label>Filtrar movimientos por proyecto<select value={scope} onChange={event => setProjectFilter(event.target.value)}>
        <option value="all">Todos</option><option value="">Sin proyecto</option>
        {projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    )}
    {data && section === "inventory" && <>
      {owner && <details>
        <summary>Confirmar fabricación y registrar cobro</summary>
        <form className="form-grid" onSubmit={event => submit(event, async values => {
          const { error: failure } = await client.rpc("imperio_v2_confirm_manufacturing", {
            p_company: companyId, p_project: values.get("manufacturingProject"),
            p_cost: values.get("materialCost"), p_sale: values.get("saleAmount"),
            p_received: values.get("receivedAmount"),
            p_materials: data.stock_items.flatMap(item => {
              const quantity = values.get(`consume-${item.id}`);
              return Number(quantity) > 0 ? [{ item_id: item.id, quantity }] : [];
            })
          });
          if (failure) throw failure;
          setManufacturingProject("");
        })}>
          <label>Proyecto<select name="manufacturingProject" value={manufacturingProject} onChange={event => setManufacturingProject(event.target.value)} required>
            <option value="">Seleccionar</option>
            {projects.filter(item => !data.manufacturing.some(row => row.project_id === item.id))
              .map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <label>Costo de materiales<input name="materialCost" type="number" min="0" step=".01" required /></label>
          <label>Importe de venta<input name="saleAmount" type="number" min="0" step=".01" required /></label>
          <label>Cobro recibido hoy<input name="receivedAmount" type="number" min="0" step=".01" defaultValue="0" required /></label>
          <fieldset className="form-wide" key={manufacturingProject}>
            <legend>Cantidades a descontar</legend>
            {stockProposal?.unmatched.length > 0 && <div role="status">
              <p>Sin coincidencia única en inventario. Revisá estas cantidades:</p>
              <ul>{stockProposal.unmatched.map((row, index) => <li key={index}>{row.name}: {row.quantity} {row.unit}</li>)}</ul>
            </div>}
            {stockProposal?.oversized.length > 0 && <p role="alert">Hay piezas que no entran en las placas. Revisá la optimización antes de confirmar.</p>}
            {data.stock_items.map(item => <label key={item.id}>{item.name} ({item.unit})
              <input name={`consume-${item.id}`} type="number" min="0" step=".001" defaultValue={stockProposal?.quantities[item.id] ?? ""} />
            </label>)}
          </fieldset>
          <button type="submit" disabled={busy || !manufacturingProject || Boolean(stockProposal?.oversized.length)}>Confirmar fabricación</button>
        </form>
      </details>}
      {canWrite && <>
        <form className="form-grid" onSubmit={event => submit(event, values => api.insert("stock_items", companyId, {
          name: String(values.get("name")).trim(), unit: String(values.get("unit")).trim(), minimum: Number(values.get("minimum"))
        }))}>
          <label>Material<input name="name" required /></label><label>Unidad<input name="unit" required defaultValue="u" /></label>
          <label>Minimo<input type="number" name="minimum" min="0" step=".001" defaultValue="0" required /></label><button disabled={busy}>Agregar material</button>
        </form>
        <form className="form-grid" onSubmit={event => submit(event, values => api.insert("stock_moves", companyId, {
          item_id: values.get("item"), project_id: values.get("project") || null,
          quantity: Number(values.get("quantity")) * (values.get("kind") === "out" ? -1 : 1), note: values.get("note")
        }))}>
          <label>Material<select name="item" required><option value="">Seleccionar</option>{data.stock_items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          {projectField()}<label>Movimiento<select name="kind"><option value="in">Compra / ingreso</option><option value="out">Consumo</option></select></label>
          <label>Cantidad<input type="number" name="quantity" min=".001" step=".001" required /></label>
          <label>Nota<input name="note" /></label><button disabled={busy}>Registrar movimiento</button>
        </form>
      </>}
      <ul>{data.stock_items.map(item => {
        const stock = data.stock_moves.filter(move => move.item_id === item.id).reduce((sum, move) => sum + Number(move.quantity), 0);
        return <li key={item.id}>{item.name}: {Number(stock.toFixed(3))} {item.unit}{stock <= Number(item.minimum) ? " · Stock bajo" : ""}</li>;
      })}</ul>
      <h3>Historial de inventario</h3>
      {!movements.length && <p>No hay movimientos para este filtro.</p>}
      <ul>{[...movements].sort((a, b) => b.created_at.localeCompare(a.created_at)).map(move => {
        const item = data.stock_items.find(row => row.id === move.item_id);
        return <li key={move.id}><time dateTime={move.created_at}>{new Date(move.created_at).toLocaleDateString("es-AR")}</time>
          {" · "}{Number(move.quantity) < 0 ? "Consumo" : "Ingreso"} · {item?.name || "Material"} · {Math.abs(Number(move.quantity))} {item?.unit}
          {" · "}{projectName(move.project_id)}{move.note ? ` · ${move.note}` : ""}</li>;
      })}</ul>
    </>}
    {data && section === "finance" && owner && <>
      <h3>Fabricaciones confirmadas</h3>
      <ul>{projectEntries(data.manufacturing, scope).map(item => <li key={item.project_id}>
        {projectName(item.project_id)} · Materiales: {formatAmount(Number(item.material_cost))}
        {" · "}Venta: {formatAmount(Number(item.sale_amount))}
        {" · "}Cobro al confirmar: {formatAmount(Number(item.received_amount))}
      </li>)}</ul>
      <form className="form-grid" onSubmit={event => submit(event, values => api.insert("finance_entries", companyId, {
        kind: values.get("kind"), amount: Number(values.get("amount")), description: String(values.get("description")).trim(),
        project_id: values.get("project") || null
      }))}>
        {projectField()}<label>Tipo<select name="kind"><option value="income">Ingreso</option><option value="expense">Gasto</option></select></label>
        <label>Importe<input type="number" name="amount" min=".01" step=".01" required /></label>
        <label>Descripcion<input name="description" required /></label><button disabled={busy}>Registrar</button>
      </form>
      <dl>
        <dt>Ingresos</dt><dd>{formatAmount(totals.income)}</dd>
        <dt>Gastos</dt><dd>{formatAmount(totals.expenses)}</dd>
        <dt>Saldo</dt><dd>{formatAmount(totals.balance)}</dd>
      </dl>
      {!entries.length && <p>No hay movimientos para este filtro.</p>}
      <ul>{[...entries].sort((a, b) => b.entry_date.localeCompare(a.entry_date)).map(item => <li key={item.id}>{item.entry_date} · {item.kind === "income" ? "+" : "−"}{formatAmount(Number(item.amount))} · {item.description} · {projectName(item.project_id)}</li>)}</ul>
    </>}
  </section>;
}
