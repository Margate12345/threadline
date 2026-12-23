import { productArt } from "./art"
import { createClient } from "@supabase/supabase-js"
import { useEffect, useState } from "react"
import type { AppData, Customer, User } from "./data"

/* ---------- Supabase connection ---------- */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
export const configured = Boolean(url && key)
export const googleEnabled = import.meta.env.VITE_GOOGLE_ENABLED === "true"

export const supabase = createClient(url || "http://localhost", key || "missing-key", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
})

export class ApiError extends Error {
  status: number
  data: any
  constructor(message: string, status: number, data?: any) {
    super(message)
    this.status = status
    this.data = data
  }
}

function need() {
  if (!configured) {
    throw new ApiError(
      "Supabase is not connected yet. Create frontend/.env with VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see the README).",
      500,
    )
  }
}

function friendly(error: { message?: string; code?: string }) {
  const m = error.message || "Request failed"
  if (/row-level security|permission denied/i.test(m))
    return "Your role is not allowed to make that change."
  if (/duplicate key/i.test(m)) return "That record already exists (a SKU, email or number is already in use)."
  return m
}

/* ---------- shapes ---------- */
export type Session =
  | { kind: "staff"; user: User }
  | { kind: "customer"; customer: Customer }
  | { kind: null }

export const emptyData: AppData = {
  users: [],
  customers: [],
  categories: [],
  products: [],
  inventory: [],
  suppliers: [],
  transactions: [],
  orders: [],
  alerts: [],
  forecasts: [],
  purchaseOrders: [],
  salesHistory: [],
}

let currentRole: string | null = null

const toUser = (p: any): User =>
  ({
    id: p.id,
    username: p.email,
    password: "",
    name: p.name,
    role: p.role,
    active: p.active,
    phone: p.phone || "",
    avatar: p.avatar,
    email: p.email,
    createdAt: p.created_at,
  }) as User
const toCustomer = (p: any): Customer =>
  ({
    id: p.id,
    name: p.name,
    email: p.email,
    password: "",
    createdAt: p.created_at,
    phone: p.phone || "",
    address: p.address || "",
    avatar: p.avatar,
  }) as Customer

async function sessionFromUser(id: string): Promise<Session> {
  const { data, error } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle()
  if (error || !data) {
    await supabase.auth.signOut()
    currentRole = null
    return { kind: null }
  }
  if (!data.active) {
    await supabase.auth.signOut()
    currentRole = null
    throw new ApiError("This account has been deactivated. Please contact the store.", 403)
  }
  currentRole = data.role
  return data.role === "customer"
    ? { kind: "customer", customer: toCustomer(data) }
    : { kind: "staff", user: toUser(data) }
}

async function selectAll(table: string, select = "*", orderCol = "id", ascending = true) {
  const out: any[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .order(orderCol, { ascending })
      .range(from, from + 999)
    if (error) throw new ApiError(friendly(error), 400)
    out.push(...(data as any[]))
    if (!data || data.length < 1000) break
  }
  return out
}

async function fn<T>(name: string, body: Record<string, unknown>): Promise<T> {
  need()
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (error) {
    let message = error.message
    try {
      const detail = await (error as any).context?.json?.()
      if (detail?.error) message = detail.error
    } catch {
      /* keep the generic message */
    }
    throw new ApiError(message, 400)
  }
  if ((data as any)?.error) throw new ApiError((data as any).error, 400)
  return data as T
}

const maskEmail = (email: string) => {
  const [u, d] = email.split("@")
  return `${u.slice(0, 1)}${"*".repeat(Math.max(2, u.length - 1))}@${d}`
}
const nul = <T>(v: T | undefined | null) => (v === undefined || v === "" ? null : v)

/* ---------- row <-> app mapping ---------- */
const orderFromRow = (o: any) => {
  const x: any = {
    id: o.id,
    orderNumber: o.order_number,
    date: o.order_date,
    customer: o.customer_name,
    source: o.source,
    status: o.status,
    total: Number(o.total),
    items: [...(o.sales_order_items || [])]
      .sort((a, b) => a.id - b.id)
      .map((it) => ({
        inventoryId: it.inventory_id,
        productId: it.product_id,
        name: it.name,
        size: it.size,
        color: it.color,
        quantity: it.quantity,
        price: Number(it.price),
      })),
    shippingFee: Number(o.shipping_fee || 0),
  }
  const copy: Record<string, string> = {
    email: "email",
    address: "address",
    fulfillment: "fulfillment",
    delivery_status: "deliveryStatus",
    customer_received_at: "receivedAt",
    return_status: "returnStatus",
    return_reason: "returnReason",
    rider_name: "riderName",
    rider_phone: "riderPhone",
    payment_method: "paymentMethod",
    payment_status: "paymentStatus",
    payment_proof: "paymentProof",
    payment_channel: "paymentChannel",
    region_code: "regionCode",
    region: "region",
    province: "province",
    city: "city",
    barangay: "barangay",
    street: "street",
    postal_code: "postalCode",
  }
  for (const [col, k] of Object.entries(copy)) if (o[col] != null) x[k] = o[col]
  for (const [col, k] of Object.entries({
    dest_lat: "destLat",
    dest_lng: "destLng",
    rider_lat: "riderLat",
    rider_lng: "riderLng",
  }))
    if (o[col] != null) x[k] = Number(o[col])
  return x
}

const orderToRow = (o: any) => ({
  id: o.id,
  order_number: o.orderNumber,
  order_date: o.date,
  customer_name: o.customer,
  email: nul(o.email),
  address: nul(o.address),
  source: o.source,
  status: o.status,
  return_status: nul(o.returnStatus),
  return_reason: nul(o.returnReason),
  total: o.total,
  fulfillment: nul(o.fulfillment),
  delivery_status: nul(o.deliveryStatus),
  dest_lat: nul(o.destLat),
  dest_lng: nul(o.destLng),
  rider_name: nul(o.riderName),
  rider_phone: nul(o.riderPhone),
  rider_lat: nul(o.riderLat),
  rider_lng: nul(o.riderLng),
  payment_method: nul(o.paymentMethod),
  payment_status: nul(o.paymentStatus),
  payment_proof: nul(o.paymentProof),
  region_code: nul(o.regionCode),
  region: nul(o.region),
  province: nul(o.province),
  city: nul(o.city),
  barangay: nul(o.barangay),
  street: nul(o.street),
  postal_code: nul(o.postalCode),
  shipping_fee: o.shippingFee ?? 0,
})

async function loadAll(): Promise<AppData> {
  need()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) throw new ApiError("Please sign in.", 401)
  const staff = currentRole !== "customer"

  const [profiles, categories, products, inventory, orders] = await Promise.all([
    selectAll("profiles"),
    selectAll("categories", "name", "name"),
    selectAll("products", "*", "sku"),
    selectAll("inventory", "*", "id"),
    selectAll("sales_orders", "*, sales_order_items(*)", "order_date", false),
  ])
  const data: AppData = {
    ...emptyData,
    users: profiles.filter((p) => p.role !== "customer").map(toUser),
    customers: profiles.filter((p) => p.role === "customer").map(toCustomer),
    categories: categories.map((c) => c.name),
    products: products.map((p) => ({
      id: p.id,
      sku: p.sku,
      name: p.name,
      category: p.category,
      price: Number(p.price),
      audience: p.audience || "Unisex",
      season: p.season || "",
      sizes: p.sizes || [],
      colors: p.colors || [],
      image: p.image || productArt(p.name, p.category, p.colors?.[0]),
    })) as AppData["products"],
    inventory: inventory.map((i) => ({
      id: i.id,
      productId: i.product_id,
      size: i.size,
      color: i.color,
      quantity: i.quantity,
      reorderLevel: i.reorder_level,
    })) as AppData["inventory"],
    orders: orders.map(orderFromRow) as AppData["orders"],
  }
  if (staff) {
    const [suppliers, transactions, alerts, forecasts, pos, history] = await Promise.all([
      selectAll("suppliers", "*", "name"),
      supabase.from("inventory_transactions").select("*").order("created_at", { ascending: false }).limit(500),
      supabase.from("alerts").select("*").order("alert_date", { ascending: false }).limit(200),
      selectAll("forecasts", "*", "created_at", false),
      selectAll("purchase_orders", "*, purchase_order_items(*)", "created_at", false),
      selectAll("sales_history"),
    ])
    data.suppliers = suppliers.map((s) => ({
      id: s.id,
      name: s.name,
      contact: s.contact,
      email: s.email,
      leadTime: s.lead_time,
    })) as AppData["suppliers"]
    data.transactions = (transactions.data || []).map((t: any) => ({
      id: t.id,
      inventoryId: t.inventory_id,
      type: t.type,
      quantity: t.quantity,
      date: t.created_at,
      user: t.user_name,
      note: t.note,
    })) as AppData["transactions"]
    data.alerts = (alerts.data || []).map((a: any) => ({
      id: a.id,
      inventoryId: a.inventory_id,
      message: a.message,
      date: a.alert_date,
      read: a.is_read,
    })) as AppData["alerts"]
    data.forecasts = forecasts.map((f) => ({
      id: f.id,
      productId: f.product_id,
      inventoryId: f.inventory_id,
      period: f.period,
      predicted: f.predicted,
      currentStock: f.current_stock,
      createdAt: f.created_at,
    })) as AppData["forecasts"]
    data.purchaseOrders = pos.map((p) => {
      const po: any = {
        id: p.id,
        poNumber: p.po_number,
        supplierId: p.supplier_id,
        status: p.status,
        createdAt: p.created_at,
        items: [...(p.purchase_order_items || [])]
          .sort((a, b) => a.id - b.id)
          .map((it) => ({
            inventoryId: it.inventory_id,
            name: it.name,
            size: it.size,
            color: it.color,
            quantity: it.quantity,
            unitCost: Number(it.unit_cost),
          })),
      }
      if (p.approved_at) po.approvedAt = p.approved_at
      if (p.sent_at) po.sentAt = p.sent_at
      if (p.received_at) po.receivedAt = p.received_at
      if (p.rejection_reason != null) po.rejectionReason = p.rejection_reason
      return po
    }) as AppData["purchaseOrders"]
    data.salesHistory = history.map((h) => ({
      productId: h.product_id,
      month: h.month_label,
      quantity: h.quantity,
    })) as AppData["salesHistory"]
  }
  return data
}

/* ---------- saving only what changed ---------- */
type Collection = Exclude<keyof AppData, "salesHistory" | "categories" | "customers">
export type Changes = Partial<
  Record<Collection | "categories" | "customers", { upserts?: unknown[]; deletes?: string[]; created?: string[] }>
>

const COLLECTIONS: (Collection | "customers")[] = [
  "users",
  "customers",
  "products",
  "inventory",
  "suppliers",
  "transactions",
  "orders",
  "alerts",
  "forecasts",
  "purchaseOrders",
]

export function diffData(prev: AppData, next: AppData): Changes {
  const changes: Changes = {}
  for (const name of COLLECTIONS) {
    const before = new Map<string, string>()
    for (const item of prev[name] as { id: string }[]) before.set(item.id, JSON.stringify(item))
    const upserts: unknown[] = []
    const created: string[] = []
    const seen = new Set<string>()
    for (const item of next[name] as { id: string }[]) {
      seen.add(item.id)
      const old = before.get(item.id)
      if (old === undefined) created.push(item.id)
      if (old !== JSON.stringify(item)) upserts.push(item)
    }
    const deletes = [...before.keys()].filter((id) => !seen.has(id))
    if (upserts.length || deletes.length) changes[name] = { upserts, deletes, created }
  }
  if (JSON.stringify(prev.categories) !== JSON.stringify(next.categories)) {
    changes.categories = { upserts: next.categories }
  }
  return changes
}

async function write(promise: PromiseLike<{ error: any }>) {
  const { error } = await promise
  if (error) throw new ApiError(friendly(error), 400)
}

async function createOrder(o: any): Promise<string> {
  const { data, error } = await supabase.rpc("create_order", {
    p_order: orderToRow(o),
    p_items: o.items.map((it: any) => ({
      inventory_id: it.inventoryId,
      product_id: it.productId,
      name: it.name,
      size: it.size,
      color: it.color,
      quantity: it.quantity,
    })),
  })
  if (error) throw new ApiError(friendly(error), 400)
  if (o.paymentProof)
    await write(supabase.from("sales_orders").update({ payment_proof: o.paymentProof, payment_status: "Pending verification" }).eq("id", o.id))
  return data as string
}

async function syncChanges(changes: Changes) {
  need()
  const customer = currentRole === "customer"
  const allowed = (name: string) => (customer ? name === "orders" : name !== "customers")
  const on = <K extends keyof Changes>(name: K) => (allowed(name) ? changes[name] : undefined)

  const cats = on("categories")
  if (cats?.upserts?.length)
    await write(supabase.from("categories").upsert((cats.upserts as string[]).map((name) => ({ name }))))

  const products = on("products")
  if (products?.upserts?.length)
    await write(
      supabase.from("products").upsert(
        (products.upserts as any[]).map((p) => ({
          id: p.id,
          sku: p.sku,
          name: p.name,
          category: p.category,
          price: p.price,
          audience: p.audience,
          season: nul(p.season),
          sizes: p.sizes,
          colors: p.colors,
          image: p.image?.startsWith("data:image/svg") ? null : nul(p.image),
        })),
      ),
    )

  const suppliers = on("suppliers")
  if (suppliers?.upserts?.length)
    await write(
      supabase.from("suppliers").upsert(
        (suppliers.upserts as any[]).map((s) => ({
          id: s.id,
          name: s.name,
          contact: s.contact || "",
          email: s.email || "",
          lead_time: s.leadTime,
        })),
      ),
    )

  /* staff accounts need the service key, so they go through an Edge Function */
  const users = on("users")
  for (const u of (users?.upserts as any[]) || []) {
    const email = String(u.email || u.username || "").trim().toLowerCase()
    if (users?.created?.includes(u.id)) {
      await fn("admin-users", { action: "create", email, password: u.password, name: u.name, role: u.role })
    } else {
      await fn("admin-users", {
        action: "update",
        id: u.id,
        email,
        name: u.name,
        role: u.role,
        active: u.active,
        password: u.password || undefined,
      })
    }
  }

  const inventory = on("inventory")
  for (const i of (inventory?.upserts as any[]) || []) {
    const row = { product_id: i.productId, size: i.size, color: i.color, reorder_level: i.reorderLevel }
    if (inventory?.created?.includes(i.id))
      await write(supabase.from("inventory").insert({ id: i.id, ...row, quantity: Math.max(0, i.quantity) }))
    else await write(supabase.from("inventory").update(row).eq("id", i.id))
  }

  const orders = on("orders")
  for (const o of (orders?.upserts as any[]) || []) {
    if (orders?.created?.includes(o.id)) await createOrder(o)
    else await write(supabase.from("sales_orders").update(orderToRow(o)).eq("id", o.id))
  }

  const pos = on("purchaseOrders")
  for (const p of (pos?.upserts as any[]) || []) {
    await write(
      supabase.from("purchase_orders").upsert({
        id: p.id,
        po_number: p.poNumber,
        supplier_id: p.supplierId,
        status: p.status,
        created_at: p.createdAt,
        approved_at: nul(p.approvedAt),
        sent_at: nul(p.sentAt),
        received_at: nul(p.receivedAt),
        rejection_reason: nul(p.rejectionReason),
      }),
    )
    await write(supabase.from("purchase_order_items").delete().eq("po_id", p.id))
    if (p.items?.length)
      await write(
        supabase.from("purchase_order_items").insert(
          p.items.map((it: any) => ({
            po_id: p.id,
            inventory_id: it.inventoryId,
            name: it.name,
            size: it.size,
            color: it.color,
            quantity: it.quantity,
            unit_cost: it.unitCost,
          })),
        ),
      )
  }

  const tx = on("transactions")
  if (tx?.upserts?.length)
    await write(
      supabase.from("inventory_transactions").upsert(
        (tx.upserts as any[]).map((t) => ({
          id: t.id,
          inventory_id: t.inventoryId,
          type: t.type,
          quantity: t.quantity,
          created_at: t.date,
          user_name: t.user,
          note: t.note || "",
        })),
      ),
    )

  const alerts = on("alerts")
  if (alerts?.upserts?.length)
    await write(
      supabase.from("alerts").upsert(
        (alerts.upserts as any[]).map((a) => ({
          id: a.id,
          inventory_id: a.inventoryId,
          message: a.message,
          alert_date: a.date,
          is_read: a.read,
        })),
      ),
    )

  const forecasts = on("forecasts")
  if (forecasts?.upserts?.length)
    await write(
      supabase.from("forecasts").upsert(
        (forecasts.upserts as any[]).map((f) => ({
          id: f.id,
          product_id: f.productId,
          inventory_id: f.inventoryId,
          period: f.period,
          predicted: f.predicted,
          current_stock: f.currentStock,
          created_at: f.createdAt,
        })),
      ),
    )

  /* deletes: children before parents */
  const del = async (table: string, name: keyof Changes) => {
    const ids = on(name)?.deletes
    if (ids?.length) await write(supabase.from(table).delete().in("id", ids))
  }
  await del("forecasts", "forecasts")
  await del("alerts", "alerts")
  await del("inventory_transactions", "transactions")
  await del("purchase_orders", "purchaseOrders")
  await del("sales_orders", "orders")
  await del("inventory", "inventory")
  for (const id of users?.deletes || []) await fn("admin-users", { action: "delete", id })
  await del("suppliers", "suppliers")
  await del("products", "products")
}

/* ---------- audit trail ---------- */
export type AuditRow = {
  id: number
  created_at: string
  actor_name: string
  actor_role: string
  action: string
  entity: string
  entity_id: string
  detail: string
  changes: Record<string, any> | null
}

async function logEvent(action: "Signed in" | "Signed out" | "Changed password", detail = "") {
  try {
    await supabase.rpc("log_event", { p_action: action, p_detail: detail })
  } catch {
    /* the audit note must never block the user */
  }
}

/* ---------- the API used by the screens ---------- */
export const api = {
  auditLogs: async (): Promise<AuditRow[]> => {
    need()
    const { data, error } = await supabase
      .from("audit_logs")
      .select("*")
      .order("id", { ascending: false })
      .limit(500)
    if (error) throw new ApiError(friendly(error), 400)
    return (data || []) as AuditRow[]
  },

  /* every time in / time out record (the database only returns these to the Administrator) */
  sessionLogs: async (userId?: string): Promise<AuditRow[]> => {
    need()
    let query = supabase.from("audit_logs").select("*").eq("entity", "session").neq("actor_role", "customer")
    if (userId) query = query.eq("entity_id", userId)
    const { data, error } = await query.order("id", { ascending: false }).limit(userId ? 20 : 1000)
    if (error) throw new ApiError(friendly(error), 400)
    return (data || []) as AuditRow[]
  },

  me: async (): Promise<Session> => {
    need()
    const { data } = await supabase.auth.getSession()
    if (!data.session) return { kind: null }
    const session = await sessionFromUser(data.session.user.id)
    if (session.kind && sessionStorage.getItem("tl_google")) {
      sessionStorage.removeItem("tl_google")
      await logEvent("Signed in", "Google")
    }
    return session
  },

  login: async (identifier: string, password: string): Promise<Session> => {
    need()
    const { data, error } = await supabase.auth.signInWithPassword({ email: identifier, password })
    if (error) {
      if (/confirm/i.test(error.message))
        throw new ApiError("Please verify your email first. We can send you a new code.", 403, {
          needsVerification: true,
          email: identifier,
        })
      throw new ApiError("Incorrect sign-in details. Check your credentials and try again.", 401)
    }
    const session = await sessionFromUser(data.user.id)
    if (session.kind) await logEvent("Signed in")
    return session
  },

  register: async (name: string, email: string, password: string) => {
    need()
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name }, emailRedirectTo: window.location.origin },
    })
    if (error) throw new ApiError(friendly(error), 400)
    if (data.user && data.user.identities && data.user.identities.length === 0)
      throw new ApiError("An account already exists for this email.", 400)
    return { pending: true as const, email }
  },

  verifyEmail: async (email: string, code: string) => {
    need()
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "signup" })
    if (error || !data.user) throw new ApiError("That code is not correct or has expired.", 400)
    const session = await sessionFromUser(data.user.id)
    if (session.kind !== "customer") throw new ApiError("Please sign in again.", 400)
    await logEvent("Signed in")
    return { kind: "customer" as const, customer: session.customer }
  },

  resendCode: async (email: string) => {
    need()
    const { error } = await supabase.auth.resend({ type: "signup", email })
    if (error) throw new ApiError(friendly(error), 429)
    return { ok: true as const }
  },

  forgot: async (identifier: string) => {
    need()
    const { error } = await supabase.auth.resetPasswordForEmail(identifier)
    if (error && /rate|seconds/i.test(error.message)) throw new ApiError(error.message, 429)
    return { ok: true as const }
  },

  resetPassword: async (identifier: string, code: string, password: string) => {
    need()
    const { error } = await supabase.auth.verifyOtp({ email: identifier, token: code, type: "recovery" })
    if (error) throw new ApiError("That code is not correct or has expired.", 400)
    const { error: e2 } = await supabase.auth.updateUser({ password })
    if (e2) throw new ApiError(friendly(e2), 400)
    await supabase.auth.signOut()
    return { ok: true as const }
  },

  google: async () => {
    need()
    sessionStorage.setItem("tl_google", "1")
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin + window.location.pathname },
    })
    if (error) throw new ApiError(friendly(error), 400)
  },

  logout: async () => {
    await logEvent("Signed out")
    currentRole = null
    await supabase.auth.signOut()
    return { ok: true as const }
  },

  data: loadAll,
  recordSale: async (order: unknown) => {
    need()
    return createOrder(order)
  },
  adjustStock: async (inventoryId: string, delta: number, note: string) => {
    need()
    await write(supabase.rpc("adjust_stock", { p_inv: inventoryId, p_delta: delta, p_note: note }))
  },
  sync: async (changes: Changes) => {
    await syncChanges(changes)
    return { ok: true as const }
  },

  confirmReceived: async (orderId: string, at: string) => {
    need()
    await write(supabase.from("sales_orders").update({ customer_received_at: at }).eq("id", orderId))
  },

  config: async () => {
    need()
    const { data } = await supabase.from("settings").select("key,value")
    const s: Record<string, any> = {}
    for (const row of data || []) s[row.key] = row.value
    return {
      gcashNumber: String(s.gcash_number ?? ""),
      gcashName: String(s.gcash_name ?? ""),
      bankDetails: String(s.bank_details ?? ""),
      shippingRates: (s.shipping_rates ?? {}) as Record<string, number>,
      freeShippingOver: Number(s.free_shipping_over ?? 0),
      mayaNumber: String(s.maya_number ?? ""),
      mayaName: String(s.maya_name ?? ""),
    }
  },

  saveConfig: async (c: {
    gcashNumber: string
    gcashName: string
    bankDetails: string
    shippingRates: Record<string, number>
    freeShippingOver: number
    mayaNumber: string
    mayaName: string
  }) => {
    need()
    const rows = {
      gcash_number: c.gcashNumber,
      gcash_name: c.gcashName,
      bank_details: c.bankDetails,
      shipping_rates: c.shippingRates,
      free_shipping_over: c.freeShippingOver,
      maya_number: c.mayaNumber,
      maya_name: c.mayaName,
    }
    await write(supabase.from("settings").upsert(Object.entries(rows).map(([key, value]) => ({ key, value }))))
  },

  /* photos: products and profile pictures are public links; payment proofs stay private */
  upload: async (kind: "product" | "avatar" | "proof", file: File) => {
    need()
    const types: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }
    const ext = types[file.type]
    if (!ext) throw new ApiError("Only JPG, PNG or WebP images are allowed.", 400)
    if (file.size > 4 * 1024 * 1024) throw new ApiError("Please choose an image under 4 MB.", 400)
    const { data: auth } = await supabase.auth.getUser()
    if (!auth.user) throw new ApiError("Please sign in.", 401)
    const bucket = { product: "products", avatar: "avatars", proof: "proofs" }[kind]
    const name = `${crypto.randomUUID()}.${ext}`
    const path = kind === "product" ? name : `${auth.user.id}/${name}`
    const { error } = await supabase.storage.from(bucket).upload(path, file, { contentType: file.type })
    if (error) throw new ApiError(friendly(error), 400)
    if (kind === "proof") return { path }
    return { path: supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl }
  },

  /* change password: Supabase emails a code, then we confirm it */
  sendPasswordCode: async () => {
    need()
    const { data } = await supabase.auth.getUser()
    const email = data.user?.email
    if (!email) throw new ApiError("Please sign in.", 401)
    const { error } = await supabase.auth.reauthenticate()
    if (error) throw new ApiError(friendly(error), 429)
    return { ok: true as const, sentTo: maskEmail(email) }
  },

  profile: async (payload: {
    name: string
    phone: string
    address?: string
    avatar: string | null
    oldPassword?: string
    newPassword?: string
    code?: string
  }) => {
    need()
    const { data: auth } = await supabase.auth.getUser()
    const user = auth.user
    if (!user?.email) throw new ApiError("Please sign in.", 401)
    if (payload.newPassword) {
      const check = await supabase.auth.signInWithPassword({ email: user.email, password: payload.oldPassword || "" })
      if (check.error) throw new ApiError("Your current password is incorrect.", 400)
      const { error } = await supabase.auth.updateUser({ password: payload.newPassword })
      if (error) throw new ApiError(error.message || "Could not change the password.", 400)
      await logEvent("Changed password")
    }
    const patch: Record<string, unknown> = { name: payload.name, phone: payload.phone, avatar: payload.avatar }
    if (payload.address !== undefined) patch.address = payload.address
    await write(supabase.from("profiles").update(patch).eq("id", user.id))
    return { ok: true as const }
  },

}

/* private payment-proof pictures need a temporary link */
export function useSignedUrl(path: string | undefined | null) {
  const [signed, setSigned] = useState("")
  useEffect(() => {
    let live = true
    setSigned("")
    if (!path) return
    supabase.storage
      .from("proofs")
      .createSignedUrl(path, 3600)
      .then(({ data }) => {
        if (live && data?.signedUrl) setSigned(data.signedUrl)
      })
    return () => {
      live = false
    }
  }, [path])
  return signed
}
