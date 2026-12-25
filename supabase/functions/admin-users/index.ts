// Supabase Edge Function: admin-users
// Lets the Administrator create, edit, deactivate and delete STAFF accounts.
// (Creating a login for someone else needs the service key, which must never be in the browser.)
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } })

const ROLES = ["Administrator", "Manager", "Inventory Staff", "Sales / Cashier", "Procurement Officer"]

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors })
  try {
    const url = Deno.env.get("SUPABASE_URL")!
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    })
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!)

    const { data: { user } } = await caller.auth.getUser()
    if (!user) return json({ error: "Please sign in." }, 401)
    const { data: me } = await admin.from("profiles").select("name,role,active").eq("id", user.id).single()
    if (!me || me.role !== "Administrator" || !me.active) {
      return json({ error: "Only the Administrator can manage staff accounts." }, 403)
    }

    const body = await req.json()
    const email = String(body.email ?? "").trim().toLowerCase()
    const log = (action: string, entityId: string, detail: string, changes: unknown = null) =>
      admin.from("audit_logs").insert({
        actor_id: user.id, actor_name: me.name ?? "", actor_role: me.role, action,
        entity: "users", entity_id: entityId, detail, changes,
      })

    if (body.action === "create") {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Enter a valid email address." }, 400)
      if (String(body.password ?? "").length < 6) return json({ error: "The password needs at least 6 characters." }, 400)
      if (!ROLES.includes(body.role)) return json({ error: "Choose a staff role." }, 400)
      const { data, error } = await admin.auth.admin.createUser({
        email, password: body.password, email_confirm: true, user_metadata: { name: body.name },
      })
      if (error) return json({ error: error.message }, 400)
      await admin.from("profiles").update({ role: body.role, name: body.name, phone: body.phone ?? "", active: true }).eq("id", data.user.id)
      await log("Created", data.user.id, `${body.name ?? ""} (${email}) as ${body.role}`, { name: body.name, email, role: body.role })
      return json({ id: data.user.id })
    }

    if (body.action === "update") {
      const patch: Record<string, unknown> = {}
      if (email) patch.email = email
      if (body.password) {
        if (String(body.password).length < 6) return json({ error: "The password needs at least 6 characters." }, 400)
        patch.password = body.password
      }
      if (typeof body.active === "boolean") patch.ban_duration = body.active ? "none" : "876000h"
      if (Object.keys(patch).length) {
        const { error } = await admin.auth.admin.updateUserById(body.id, patch)
        if (error) return json({ error: error.message }, 400)
      }
      const profile: Record<string, unknown> = {}
      if (body.name) profile.name = body.name
      if (email) profile.email = email
      if (ROLES.includes(body.role)) profile.role = body.role
      if (typeof body.active === "boolean") profile.active = body.active
      if (Object.keys(profile).length) await admin.from("profiles").update(profile).eq("id", body.id)
      const { data: target } = await admin.from("profiles").select("name,email").eq("id", body.id).maybeSingle()
      await log("Updated", String(body.id), `${target?.name ?? ""} (${target?.email ?? ""})`, {
        ...profile, ...(body.password ? { password: "changed by administrator" } : {}),
      })
      return json({ ok: true })
    }

    if (body.action === "delete") {
      if (body.id === user.id) return json({ error: "You cannot delete your own account." }, 400)
      const { data: target } = await admin.from("profiles").select("name,email,role").eq("id", body.id).maybeSingle()
      const { error } = await admin.auth.admin.deleteUser(body.id)
      if (error) return json({ error: error.message }, 400)
      await log("Deleted", String(body.id), `${target?.name ?? ""} (${target?.email ?? ""})`, target ?? null)
      return json({ ok: true })
    }

    return json({ error: "Unknown action." }, 400)
  } catch (e) {
    return json({ error: String(e?.message ?? e) }, 500)
  }
})
