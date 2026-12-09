export function companyForProjectSave(memberships, linkedProject) {
  const writable = memberships.filter(({ role }) => role === "owner" || role === "editor");
  if (linkedProject) {
    if (writable.some(({ company_id }) => company_id === linkedProject.company_id)) return linkedProject.company_id;
    throw new Error("No tienes permiso para guardar cambios en la empresa de este proyecto.");
  }
  if (writable.length === 1) return writable[0].company_id;
  if (!writable.length) throw new Error("Necesitas el rol Propietario o Editor de una empresa para guardar en la nube.");
  throw new Error("Perteneces a varias empresas. Elige el destino en Empresa > Proyectos compartidos y comparte el proyecto una vez.");
}

export function companyApi(client) {
  async function run(query) {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
  }
  const table = name => client.from(`imperio_v2_${name}`);
  return {
    memberships: userId => run(table("members").select("company_id,role,imperio_v2_companies(name)").eq("user_id", userId)),
    list: (name, companyId) => run(table(name).select("*").eq("company_id", companyId)),
    async archiveProject(project) {
      const rows = await run(client.rpc("imperio_v2_archive_project", {
        p_company: project.company_id, p_project: project.id, p_revision: project.revision
      }));
      if (!rows?.length) throw new Error("El proyecto cambió o no tienes permiso. Actualiza la biblioteca y vuelve a intentar.");
      return rows[0];
    },
    members: companyId => run(client.rpc("imperio_v2_company_directory", { p_company: companyId })),
    conversation: (companyId, userId, peerId) => run(table("messages").select("*").eq("company_id", companyId)
      .or(`and(author_id.eq.${userId},recipient_id.eq.${peerId}),and(author_id.eq.${peerId},recipient_id.eq.${userId})`)
      .order("created_at", { ascending: false }).limit(100)),
    insert: (name, companyId, values) => run(table(name).insert({ ...values, company_id: companyId }).select().single()),
    async saveProject(companyId, current, name, data) {
      if (!current) return this.insert("projects", companyId, { name, data });
      const rows = await run(client.rpc("imperio_v2_save_project", {
        p_company: companyId, p_project: current.id, p_revision: current.revision, p_name: name, p_data: data
      }));
      if (!rows?.length) throw new Error("No se guardaron los cambios. El proyecto cambio en otro equipo o ya no tienes permiso. Tu copia sigue abierta.");
      return rows[0];
    }
  };
}
