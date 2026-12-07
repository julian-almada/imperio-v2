import { createClient } from "@supabase/supabase-js";
import { authStorage } from "./authStorage.js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const cloud = url && key ? createClient(url, key, {
  auth: { storage: authStorage(localStorage, sessionStorage, new URLSearchParams(location.hash.slice(1)).get("type") === "recovery") }
}) : null;

export function cloudUser(session) {
  const user = session?.user;
  if (!user) return null;
  const meta = user.user_metadata || {};
  return {
    id: user.id,
    email: user.email,
    firstName: meta.firstName || meta.nombre || "",
    lastName: meta.lastName || meta.apellido || "",
    phone: meta.phone || meta.telefono || ""
  };
}
