import React, { useEffect, useMemo, useRef, useState } from "react";
import { companyApi } from "./state/company.js";

export default function CompanyChat({ client, user }) {
  const api = useMemo(() => companyApi(client), [client]);
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [teams, setTeams] = useState([]);
  const [team, setTeam] = useState("");
  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [recipient, setRecipient] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const thread = useRef(null);
  const role = teams.find(item => item.company_id === team)?.role;
  const canSend = role === "owner" || role === "editor";

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoadingMembers(true);
    setError("");
    api.memberships(user.id).then(data => {
      if (!active) return;
      setTeams(data);
      setTeam(current => data.some(item => item.company_id === current) ? current : data[0]?.company_id || "");
      if (!data.length) setLoadingMembers(false);
    }).catch(err => { if (active) { setError(err.message); setLoadingMembers(false); } });
    return () => { active = false; };
  }, [api, open, user.id]);

  useEffect(() => {
    if (!open || !team) return;
    let active = true;
    setLoadingMembers(true);
    api.members(team).then(data => { if (active) setMembers(data.filter(item => item.user_id !== user.id)); })
      .catch(err => { if (active) setError(err.message); })
      .finally(() => { if (active) setLoadingMembers(false); });
    return () => { active = false; };
  }, [api, open, team, user.id]);

  useEffect(() => {
    if (!open || !team || !recipient) return;
    let active = true;
    async function load() {
      try {
        const data = await api.conversation(team, user.id, recipient.user_id);
        if (active) setMessages(current => {
          const byId = new Map(current.map(item => [item.id, item]));
          data.forEach(item => byId.set(item.id, item));
          return [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)).slice(-100);
        });
      } catch (err) {
        if (active) setError(err.message);
      }
    }
    load();
    const timer = setInterval(load, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [api, open, team, recipient, user.id]);

  useEffect(() => {
    if (thread.current) thread.current.scrollTop = thread.current.scrollHeight;
  }, [messages.length, minimized]);

  function selectRecipient(member) {
    setMessages([]);
    setRecipient(member);
    setDraft("");
    setError("");
  }

  async function send(event) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !recipient || !canSend || sending) return;
    setSending(true);
    setError("");
    try {
      const row = await api.insert("messages", team, { body, recipient_id: recipient.user_id });
      setMessages(current => current.some(item => item.id === row.id) ? current : [...current, row]);
      setDraft("");
    } catch (err) { setError(err.message); }
    finally { setSending(false); }
  }

  if (!open) return <button type="button" className="company-chat-launch" onClick={() => { setOpen(true); setMinimized(false); }}>Chat</button>;
  return <section className="company-chat" aria-label="Chat de empresa">
    <div className="company-chat-header">
      <strong>{recipient?.display_name || "Chat de empresa"}</strong>
      <button type="button" className="secondary" aria-label={minimized ? "Restaurar chat" : "Minimizar chat"} onClick={() => setMinimized(value => !value)}>{minimized ? "+" : "−"}</button>
      <button type="button" className="secondary" aria-label="Cerrar chat" disabled={sending} onClick={() => { selectRecipient(null); setOpen(false); }}>×</button>
    </div>
    {!minimized && <div className="company-chat-content">
      {error && <p role="alert">{error}</p>}
      {recipient ? <>
        <button type="button" className="secondary" disabled={sending} onClick={() => selectRecipient(null)}>‹ Integrantes</button>
        <ol ref={thread} className="company-chat-thread" aria-label="Conversacion" aria-live="polite">
          {messages.map(message => <li key={message.id} className={message.author_id === user.id ? "own" : ""}>
            <span>{message.body}</span>
            <time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</time>
          </li>)}
        </ol>
        {canSend ? <form onSubmit={send} className="company-chat-composer">
          <input aria-label="Mensaje privado" maxLength={8000} value={draft} disabled={sending} onChange={event => setDraft(event.target.value)} />
          <button disabled={sending || !draft.trim()}>Enviar</button>
        </form> : <small>Solo lectura</small>}
      </> : <>
        {teams.length > 1 && <label>Empresa<select value={team} onChange={event => { setMembers([]); setTeam(event.target.value); }}>{teams.map(item => <option key={item.company_id} value={item.company_id}>{item.imperio_v2_companies?.name}</option>)}</select></label>}
        <ul className="company-chat-members">{members.map(member => <li key={member.user_id}><button type="button" className="secondary" onClick={() => selectRecipient(member)}>{member.display_name}</button></li>)}</ul>
        {loadingMembers && <p role="status">Cargando integrantes...</p>}
        {!loadingMembers && !members.length && !error && <p>{team ? "No hay otros integrantes en esta empresa." : "Tu cuenta no pertenece a una empresa."}</p>}
      </>}
    </div>}
  </section>;
}
