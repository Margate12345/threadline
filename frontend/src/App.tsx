import { Backdrop } from "./Backdrop"
import { Fluent, fluentSvg } from "./fluent"
import { useEffect, useMemo, useRef, useState, createContext, useContext } from "react"
import L from "leaflet"
import "leaflet/dist/leaflet.css"
import { api, ApiError, diffData, emptyData, googleEnabled, useSignedUrl } from "./api"
import type { AuditRow } from "./api"
import type { DeliveryStatus, PaymentMethod } from "./data"
import {
  Activity,
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  Boxes,
  Check,
  ChevronDown,
  ClipboardList,
  FileBarChart,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  RefreshCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Store,
  Trash2,
  TrendingUp,
  Truck,
  UserRound,
  Users,
  X,
} from "lucide-react"
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  PieChart,
  Pie,
  Cell,
} from "recharts"
import {
  Alert,
  AppData,
  Customer,
  Forecast,
  InventoryItem,
  Order,
  POItem,
  Product,
  PurchaseOrder,
  Role,
  roleHome,
  roleNav,
  SaleItem,
  seasons,
  audiences,
  audienceLabel,
  Supplier,
  User,
} from "./data"


const navMeta: Record<string, { label: string; icon: typeof Boxes }> = {
  dashboard: { label: "Dashboard", icon: LayoutDashboard },
  profile: { label: "My profile & settings", icon: UserRound },
  customers: { label: "Customers", icon: UserRound },
  products: { label: "Products", icon: Package },
  inventory: { label: "Inventory", icon: Boxes },
  transactions: { label: "Stock In / Out", icon: ArrowDownToLine },
  sales: { label: "Record Sale", icon: ShoppingCart },
  orders: { label: "Orders", icon: ClipboardList },
  alerts: { label: "Low-stock Alerts", icon: AlertTriangle },
  forecasts: { label: "Forecasts", icon: TrendingUp },
  recommendations: { label: "Recommendations", icon: Activity },
  suppliers: { label: "Suppliers", icon: Truck },
  "purchase-orders": { label: "Purchase Orders", icon: PackageCheck },
  reports: { label: "Reports", icon: FileBarChart },
  users: { label: "Users", icon: Users },
  audit: { label: "Audit logs", icon: ShieldCheck },
  settings: { label: "Settings", icon: Settings },
}

const money = (value: number) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    value,
  )
const shortDate = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value))
const uid = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`

function Button({
  children,
  variant = "primary",
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "outline" | "danger" | "ghost"
}) {
  return (
    <button className={`btn btn-${variant} ${className}`} {...props}>
      {children}
    </button>
  )
}

function Modal({
  title,
  children,
  onClose,
  wide = false,
}: {
  title: string
  children: React.ReactNode
  onClose: () => void
  wide?: boolean
}) {
  useEffect(() => {
    document.body.classList.add("page-open")
    return () => {
      if (document.querySelectorAll(".page-view").length === 0) document.body.classList.remove("page-open")
    }
  }, [])
  return (
    <div className="page-view">
      <div className={`page-content ${wide ? "page-wide" : ""}`}>
        <Button type="button" variant="outline" onClick={onClose}>← Back</Button>
        <div className="modal-head">
          <div>
            <p className="eyebrow">Threadline Supply Co.</p>
            <h2>{title}</h2>
          </div>
        </div>
        <div className="page-card">{children}</div>
      </div>
    </div>
  )
}

function Empty({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty">
      <Package size={34} />
      <strong>{title}</strong>
      <span>{detail}</span>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const key = status.toLowerCase().replaceAll(" ", "-")
  return <span className={`badge badge-${key}`}>{status === "Cancelled" ? "Order cancelled" : status}</span>
}

function Field({
  label,
  error,
  children,
}: {
  label: string
  error?: string
  children: React.ReactNode
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {error && <small className="error">{error}</small>}
    </label>
  )
}

/* ---------- product photos in tables and lists ---------- */
const Catalog = createContext<AppData>(emptyData)

function Thumb({ productId, inventoryId, name }: { productId?: string; inventoryId?: string; name?: string }) {
  const data = useContext(Catalog)
  const id = productId || data.inventory.find((i) => i.id === inventoryId)?.productId
  const product = data.products.find((p) => (id ? p.id === id : p.name === name))
  return product?.image ? (
    <img className="thumb" src={product.image} alt="" loading="lazy" />
  ) : (
    <span className="thumb thumb-empty">{(product?.name || name || "?").slice(0, 1)}</span>
  )
}

/* ---------- time in / time out ---------- */
const dateTime = (value: string) => new Date(value).toLocaleString("en-PH")

/* pairs each sign-in with the same person's next sign-out */
function pairSessions(rows: AuditRow[]) {
  type Visit = { key: number; userId: string; name: string; role: string; in?: string; out?: string; status: string }
  const open: Record<string, Visit> = {}
  const visits: Visit[] = []
  for (const r of [...rows].reverse()) {
    const base = { key: r.id, userId: r.entity_id, name: r.actor_name, role: r.actor_role === "customer" ? "Customer" : r.actor_role }
    if (r.action === "Signed in") {
      if (open[r.entity_id]) open[r.entity_id].status = "No time out recorded"
      open[r.entity_id] = { ...base, in: r.created_at, status: "Still signed in" }
      visits.push(open[r.entity_id])
    } else if (r.action === "Signed out") {
      const visit = open[r.entity_id]
      if (visit) Object.assign(visit, { out: r.created_at, status: "Signed out" })
      else visits.push({ ...base, out: r.created_at, status: "Signed out" })
      delete open[r.entity_id]
    }
  }
  return visits.reverse()
}

const duration = (from: string, to: string) => {
  const minutes = Math.floor((new Date(to).getTime() - new Date(from).getTime()) / 60000)
  return minutes < 1 ? "Under 1 min" : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

function TimeLog({ userId }: { userId?: string }) {
  const [rows, setRows] = useState<AuditRow[] | null>(null)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const load = () =>
    api.sessionLogs(userId).then(setRows).catch((e) => setError(e.message))
  useEffect(() => {
    load()
  }, [userId])
  if (error) return <div className="form-error">{error}</div>
  if (!rows) return <p className="muted">Loading…</p>
  const visits = pairSessions(rows).filter((v) => `${v.name} ${v.role}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      {!userId && (
        <div className="card audit-filters">
          <input placeholder="Search by person or role…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button variant="outline" onClick={() => load()}>
            <RefreshCcw size={16} /> Refresh
          </Button>
        </div>
      )}
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              {!userId && <th>Person</th>}
              <th>Time in</th>
              <th>Time out</th>
              <th>Duration</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.key}>
                {!userId && (
                  <td>
                    <strong>{v.name || "—"}</strong>
                    <br />
                    <small className="muted">{v.role}</small>
                  </td>
                )}
                <td>{v.in ? dateTime(v.in) : "—"}</td>
                <td>{v.out ? dateTime(v.out) : "—"}</td>
                <td>{v.in && v.out ? duration(v.in, v.out) : "—"}</td>
                <td>{v.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!visits.length && <Empty title="No sign-ins yet" detail="Time in and time out will appear here." />}
      </div>
    </>
  )
}

/* ---------- profile accounts and the customer list ---------- */
type Person = { id: string; name: string; email?: string | null; phone?: string; address?: string; avatar?: string | null; role?: string; active?: boolean; createdAt?: string }

function ProfileView({ person, showTimes, extra = [], onClose }: { person: Person; showTimes: boolean; extra?: [string, string][]; onClose: () => void }) {
  const info: [string, string | null | undefined][] = [
    ["Email", person.email],
    ["Phone", person.phone],
    ["Address", person.address],
    ["Role", person.role],
    ["Status", person.active === undefined ? undefined : person.active ? "Active" : "Inactive"],
    ["Joined", person.createdAt ? shortDate(person.createdAt) : undefined],
    ...extra,
  ]
  return (
    <Modal title="Profile account" wide onClose={onClose}>
      <div className="user-cell">
        {person.avatar ? <img className="thumb" src={person.avatar} alt="" /> : <div className="avatar">{person.name.slice(0, 1)}</div>}
        <strong>{person.name}</strong>
      </div>
      {info.filter(([, value]) => value).map(([label, value]) => (
        <div className="receipt-line" key={label}>
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
      {showTimes && (
        <>
          <h3>Time in / time out</h3>
          <TimeLog userId={person.id} />
        </>
      )}
    </Modal>
  )
}

function CustomersPage({ data, role }: ScreenProps) {
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<string | null>(null)
  const list = data.customers
    .map((c) => {
      const orders = data.orders.filter((o) => o.source === "Storefront" && o.email?.toLowerCase() === c.email.toLowerCase())
      const spent = orders.filter((o) => o.status !== "Cancelled").reduce((s, o) => s + o.total, 0)
      return { ...c, orderCount: orders.length, spent }
    })
    .filter((c) => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(query.toLowerCase()))
  const person = list.find((c) => c.id === selected)
  return (
    <>
      <PageHeader title="Customers" subtitle="Everyone who has a customer account" />
      <div className="card audit-filters">
        <input placeholder="Search by name, email or phone…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Customer</th>
              <th>Phone</th>
              <th>Orders</th>
              <th>Total ordered</th>
              <th>Joined</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((c) => (
              <tr key={c.id}>
                <td>
                  <div className="user-cell">
                    {c.avatar ? <img className="thumb" src={c.avatar} alt="" /> : <div className="avatar">{c.name.slice(0, 1)}</div>}
                    <span>
                      <strong>{c.name}</strong>
                      <small style={{ display: "block", color: "var(--muted)" }}>{c.email}</small>
                    </span>
                  </div>
                </td>
                <td>{c.phone || "—"}</td>
                <td>{c.orderCount}</td>
                <td>{money(c.spent)}</td>
                <td>{shortDate(c.createdAt)}</td>
                <td>
                  <button className="table-link" onClick={() => setSelected(c.id)}>
                    View profile
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <Empty title="No customers found" detail="Customers appear here after they create an account." />}
      </div>
      {person && (
        <ProfileView
          person={person}
          showTimes={false}
          extra={[["Orders", String(person.orderCount)], ["Total ordered", money(person.spent)]]}
          onClose={() => setSelected(null)}
        />
      )}
    </>
  )
}

function ProductName({ data, productId }: { data: AppData; productId: string }) {
  const product = data.products.find((p) => p.id === productId)
  return <>{product?.name || "Unknown product"}</>
}

function stockStatus(item: InventoryItem) {
  if (item.quantity === 0) return "Out"
  if (item.quantity <= item.reorderLevel) return "Low"
  return "In Stock"
}

export default function App() {
  const [data, setData] = useState<AppData>(emptyData)
  const [ready, setReady] = useState(false)
  const synced = useRef<AppData>(emptyData)
  const inFlight = useRef(0)
  const syncChain = useRef<Promise<unknown>>(Promise.resolve())
  const [currentUserId, setCurrentUserId] = useState("")
  const [currentCustomerId, setCurrentCustomerId] = useState("")
  const [page, setPage] = useState("dashboard")
  const [toast, setToast] = useState<{
    message: string
    kind: "success" | "warning" | "error"
  } | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [alertsOpen, setAlertsOpen] = useState(false)
  const [userMenu, setUserMenu] = useState(false)
  const [storefront, setStorefront] = useState(
    () => window.location.hash === "#store",
  )

  const loadFromServer = async () => {
    const fresh = await api.data()
    synced.current = fresh
    setData(fresh)
  }

  /* Restore the PHP session when the page opens */
  useEffect(() => {
    api
      .me()
      .then(async (session) => {
        if (session.kind === "staff") {
          await loadFromServer()
          setCurrentUserId(session.user.id)
          setPage(roleHome[session.user.role])
        } else if (session.kind === "customer") {
          await loadFromServer()
          setCurrentCustomerId(session.customer.id)
          window.location.hash = "store"
          setStorefront(true)
        }
      })
      .catch((error) => setToast({ message: error.message, kind: "error" }))
      .finally(() => setReady(true))
  }, [])

  /* Save only what changed to PHP/MySQL */
  useEffect(() => {
    if (!ready || (!currentUserId && !currentCustomerId)) return
    const changes = diffData(synced.current, data)
    if (!Object.keys(changes).length) return
    synced.current = data
    inFlight.current += 1
    syncChain.current = syncChain.current
      .then(() => api.sync(changes))
      .catch(async (error) => {
        setToast({ message: error.message, kind: "error" })
        await loadFromServer().catch(() => undefined)
      })
      .then(async () => {
        if (changes.users || changes.orders || changes.purchaseOrders) {
          if (inFlight.current === 1) await loadFromServer()
        }
      })
      .finally(() => {
        inFlight.current -= 1
      })
  }, [data, ready, currentUserId, currentCustomerId])

  /* Pick up other people's changes (new online orders, alerts, approvals) */
  useEffect(() => {
    if (!ready || (!currentUserId && !currentCustomerId)) return
    const timer = window.setInterval(async () => {
      if (inFlight.current > 0) return
      try {
        const fresh = await api.data()
        if (inFlight.current > 0) return
        if (JSON.stringify(fresh) !== JSON.stringify(synced.current)) {
          synced.current = fresh
          setData(fresh)
        }
      } catch {
        /* ignore a missed refresh */
      }
    }, 10000)
    return () => window.clearInterval(timer)
  }, [ready, currentUserId, currentCustomerId])

  useEffect(() => {
    const handler = () => setStorefront(window.location.hash === "#store")
    window.addEventListener("hashchange", handler)
    return () => window.removeEventListener("hashchange", handler)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(timer)
  }, [toast])

  const currentUser = data.users.find((u) => u.id === currentUserId)
  const currentCustomer = data.customers.find(
    (customer) => customer.id === currentCustomerId,
  )
  const role = currentUser?.role || "Manager"
  const showToast = (
    message: string,
    kind: "success" | "warning" | "error" = "success",
  ) => setToast({ message, kind })

  /* stock is changed by the database, then the fresh figures are loaded */
  const updateStock = (inventoryId: string, delta: number, note: string) => {
    inFlight.current += 1
    syncChain.current = syncChain.current
      .then(() => api.adjustStock(inventoryId, delta, note))
      .catch((error) => setToast({ message: error.message, kind: "error" }))
      .then(() => loadFromServer())
      .catch(() => undefined)
      .finally(() => {
        inFlight.current -= 1
      })
  }

  const logout = () => {
    api.logout().catch(() => undefined)
    synced.current = emptyData
    setData(emptyData)
    setCurrentUserId("")
    setPage("dashboard")
  }

  if (!ready) {
    return (
      <div className="login-page" style={{ display: "grid", placeItems: "center" }}>
        <p style={{ color: "#69736d" }}>Connecting to the server…</p>
      </div>
    )
  }

  if (storefront && currentCustomer) {
    return (
      <Catalog.Provider value={data}>
      <Storefront
        data={data}
        setData={setData}
        customer={currentCustomer}
        showToast={showToast}
        toast={toast}
        onProfileSaved={loadFromServer}
        onFlush={() => syncChain.current}
        onCustomerLogout={() => {
          api.logout().catch(() => undefined)
          synced.current = emptyData
          setData(emptyData)
          setCurrentCustomerId("")
        }}
        onStaff={() => {
          window.location.hash = ""
          setStorefront(false)
        }}
      />
      </Catalog.Provider>
    )
  }

  if (!currentUser || (storefront && !currentCustomer)) {
    return (
      <Login
        onStaffLogin={async (user) => {
          await loadFromServer()
          setCurrentCustomerId("")
          setCurrentUserId(user.id)
          setPage(roleHome[user.role])
          window.location.hash = ""
          setStorefront(false)
        }}
        onCustomerLogin={async (customer) => {
          await loadFromServer()
          setCurrentUserId("")
          setCurrentCustomerId(customer.id)
          window.location.hash = "store"
          setStorefront(true)
        }}
      />
    )
  }

  const unread = data.alerts.filter((a) => !a.read).length
  const allowedNav = roleNav[role]

  const navigate = (next: string) => {
    setPage(next)
    setSidebarOpen(false)
    setAlertsOpen(false)
  }

  const contentProps = {
    data,
    setData,
    showToast,
    updateStock,
    refresh: loadFromServer,
    navigate,
    role,
    currentUser,
  }

  return (
    <Catalog.Provider value={data}>
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <span />
            <span />
            <span />
          </div>
          <div>
            <strong>THREADLINE</strong>
            <small>Supply Management</small>
          </div>
        </div>
        <nav>
          <p className="nav-label">Workspace</p>
          {allowedNav.map((id) => {
            const Icon = navMeta[id].icon
            return (
              <button
                key={id}
                className={page === id ? "active" : ""}
                onClick={() => navigate(id)}
              >
                <Icon size={18} />
                {navMeta[id].label}
              </button>
            )
          })}
          <p className="nav-label">External</p>
          <button
            onClick={() => {
              window.location.hash = "store"
              setStorefront(true)
            }}
          >
            <Store size={18} />
            Customer Store
          </button>
        </nav>
      </aside>
      {sidebarOpen && (
        <button
          className="sidebar-scrim"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <main className="main">
        <header className="topbar">
          <div className="topbar-title">
            <button
              className="icon-btn menu-btn"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu size={22} />
            </button>
            <div>
              <p>Clothing Store Supply Chain</p>
              <h1>{navMeta[page]?.label || "Workspace"}</h1>
            </div>
          </div>
          <div className="topbar-actions">
            <div className="notification-wrap">
              <button
                className="icon-btn bell"
                onClick={() => setAlertsOpen(!alertsOpen)}
              >
                <Bell size={20} />
                {unread > 0 && <b>{unread}</b>}
              </button>
              {alertsOpen && (
                <AlertPopover
                  data={data}
                  setData={setData}
                  navigate={navigate}
                />
              )}
            </div>
            <div className="account-menu-wrap">
              <button
                className="top-account"
                onClick={() => setUserMenu((o) => !o)}
                aria-label="Account menu"
              >
                <Avatar name={currentUser.name} src={currentUser.avatar} size={38} />
              </button>
              {userMenu && (
                <>
                  <button
                    className="menu-backdrop"
                    aria-label="Close menu"
                    onClick={() => setUserMenu(false)}
                  />
                  <div className="user-menu">
                    <div className="user-menu-head">
                      <strong>{currentUser.name}</strong>
                      <small>{role}</small>
                    </div>
                    <button
                      onClick={() => {
                        navigate("profile")
                        setUserMenu(false)
                      }}
                    >
                      <UserRound size={16} /> My profile & settings
                    </button>
                    {role === "Administrator" && (
                      <button
                        onClick={() => {
                          navigate("settings")
                          setUserMenu(false)
                        }}
                      >
                        <Settings size={16} /> System settings
                      </button>
                    )}
                    <button
                      onClick={() => {
                        setUserMenu(false)
                        if (window.confirm("Sign out of Threadline?")) logout()
                      }}
                    >
                      <LogOut size={16} /> Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <div className="content">
          {page === "profile" && (
            <ProfilePage
              currentUser={currentUser}
              onSaved={loadFromServer}
              showToast={showToast}
            />
          )}
          {page === "dashboard" && (role === "Manager" ? <Dashboard {...contentProps} /> : <RoleDashboard {...contentProps} />)}
          {page === "products" && <Products {...contentProps} />}
          {page === "inventory" && <Inventory {...contentProps} />}
          {page === "transactions" && <Transactions {...contentProps} />}
          {page === "sales" && <Sales {...contentProps} />}
          {page === "orders" && <Orders {...contentProps} />}
          {page === "alerts" && <Alerts {...contentProps} />}
          {page === "forecasts" && <Forecasts {...contentProps} />}
          {page === "recommendations" && <Recommendations {...contentProps} />}
          {page === "suppliers" && <Suppliers {...contentProps} />}
          {page === "purchase-orders" && <PurchaseOrders {...contentProps} />}
          {page === "reports" && <Reports {...contentProps} />}
          {page === "users" && <UsersPage {...contentProps} />}
          {page === "customers" && <CustomersPage {...contentProps} />}
          {page === "audit" && <AuditLogs {...contentProps} />}
          {page === "settings" && <SettingsPage {...contentProps} />}
        </div>
      </main>
      {toast && (
        <div className={`toast toast-${toast.kind}`}>
          <Check size={18} />
          <span>{toast.message}</span>
        </div>
      )}
    </div>
    </Catalog.Provider>
  )
}

type ScreenProps = {
  data: AppData
  setData: React.Dispatch<React.SetStateAction<AppData>>
  showToast: (message: string, kind?: "success" | "warning" | "error") => void
  updateStock: (inventoryId: string, delta: number, note: string) => void
  refresh: () => Promise<void>
  navigate: (page: string) => void
  role: Role
  currentUser: User
}

function Login({
  onStaffLogin,
  onCustomerLogin,
}: {
  onStaffLogin: (user: User) => void | Promise<void>
  onCustomerLogin: (customer: Customer) => void | Promise<void>
}) {
  const blank = { name: "", identifier: "", password: "", confirmPassword: "", code: "" }
  const [mode, setMode] = useState<"login" | "register" | "forgot" | "reset" | "verify">("login")
  const [form, setForm] = useState(blank)
  const [pendingEmail, setPendingEmail] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const changeMode = (nextMode: typeof mode) => {
    setMode(nextMode)
    setErrors({})
    setNotice("")
    setForm(blank)
  }

  const resend = async () => {
    setErrors({})
    try {
      if (mode === "verify") await api.resendCode(pendingEmail)
      else await api.forgot(pendingEmail)
      setNotice(`A new code is on its way to ${pendingEmail}.`)
    } catch (error) {
      setErrors({ form: (error as Error).message })
    }
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setErrors({})
    setNotice("")
    const identifier = form.identifier.trim().toLowerCase()
    setBusy(true)
    try {
      if (mode === "verify") {
        if (!/^\d{6}$/.test(form.code.trim())) {
          setErrors({ code: "Enter the 6-digit code from your email." })
          return
        }
        const result = await api.verifyEmail(pendingEmail, form.code.trim())
        await onCustomerLogin(result.customer)
        return
      }

      if (mode === "register") {
        const next: Record<string, string> = {}
        if (!form.name.trim()) next.name = "Enter your full name."
        if (!identifier.includes("@")) next.identifier = "Enter a valid email address."
        if (form.password.length < 6) next.password = "Use at least 6 characters."
        if (form.password !== form.confirmPassword)
          next.confirmPassword = "Passwords do not match."
        if (Object.keys(next).length) {
          setErrors(next)
          return
        }
        const result = await api.register(form.name.trim(), identifier, form.password)
        setPendingEmail(result.email)
        setForm(blank)
        setMode("verify")
        setNotice(
          `We sent a 6-digit code to ${result.email}. Enter it below to finish creating your account.`,
        )
        return
      }

      if (mode === "forgot") {
        if (!identifier.includes("@")) {
          setErrors({ identifier: "Enter the email address of your account." })
          return
        }
        await api.forgot(identifier)
        setPendingEmail(identifier)
        setForm(blank)
        setMode("reset")
        setNotice(`If an account uses ${identifier}, we sent a 6-digit code to it.`)
        return
      }

      if (mode === "reset") {
        const next: Record<string, string> = {}
        if (!/^\d{6}$/.test(form.code.trim()))
          next.code = "Enter the 6-digit code from your email."
        if (form.password.length < 6) next.password = "Use at least 6 characters."
        if (form.password !== form.confirmPassword)
          next.confirmPassword = "Passwords do not match."
        if (Object.keys(next).length) {
          setErrors(next)
          return
        }
        await api.resetPassword(pendingEmail, form.code.trim(), form.password)
        setMode("login")
        setForm({ ...blank, identifier: pendingEmail })
        setNotice("Your password was changed. You can sign in now.")
        return
      }

      /* sign in */
      const next: Record<string, string> = {}
      if (!identifier) next.identifier = "Enter your email address."
      if (!form.password) next.password = "Enter your password."
      if (Object.keys(next).length) {
        setErrors(next)
        return
      }
      const result = await api.login(identifier, form.password)
      if (result.kind === "staff") await onStaffLogin(result.user)
      else if (result.kind === "customer") await onCustomerLogin(result.customer)
    } catch (error) {
      if (error instanceof ApiError && error.data?.needsVerification) {
        const email = String(error.data.email)
        setPendingEmail(email)
        setForm(blank)
        setMode("verify")
        await api.resendCode(email).catch(() => undefined)
        setNotice(`Your email is not verified yet. We sent a 6-digit code to ${email}.`)
      } else {
        setErrors({ form: (error as Error).message })
      }
    } finally {
      setBusy(false)
    }
  }

  const title = {
    login: "Welcome back",
    register: "Create your account",
    forgot: "Forgot your password?",
    reset: "Choose a new password",
    verify: "Check your email",
  }[mode]
  const subtitle = {
    login: "Staff and customers sign in securely with their email address.",
    register: "New customers can create an account to access the shop.",
    forgot: "Enter your account email and we will send you a 6-digit code.",
    reset: `Enter the code we sent to ${pendingEmail} and your new password.`,
    verify: `We sent a 6-digit code to ${pendingEmail}. It expires in 10 minutes.`,
  }[mode]
  const submitLabel = {
    login: "Sign in",
    register: "Create account",
    forgot: "Email me a code",
    reset: "Change password",
    verify: "Verify & continue",
  }[mode]
  const showCode = mode === "verify" || mode === "reset"

  return (
    <div className="login-page">
      <Backdrop />
      <section className="login-panel">
        <form className="login-card" onSubmit={submit}>
          <div className="login-brand">
            <div className="brand-mark">
              <span />
              <span />
              <span />
            </div>
            <strong>THREADLINE</strong>
          </div>
          <p className="eyebrow">One secure account portal</p>
          <h2>{title}</h2>
          <p className="muted">{subtitle}</p>

          {mode === "register" && (
            <Field label="Full name" error={errors.name}>
              <input
                autoFocus
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
              />
            </Field>
          )}
          {(mode === "login" || mode === "register" || mode === "forgot") && (
            <Field
              label="Email address"
              error={errors.identifier}
            >
              <input
                type="email"
                value={form.identifier}
                onChange={(event) => setForm({ ...form, identifier: event.target.value })}
                autoFocus={mode !== "register"}
              />
            </Field>
          )}
          {showCode && (
            <Field label="6-digit code" error={errors.code}>
              <input
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={form.code}
                onChange={(event) =>
                  setForm({ ...form, code: event.target.value.replace(/\D/g, "") })
                }
                placeholder="123456"
              />
            </Field>
          )}
          {(mode === "login" || mode === "register" || mode === "reset") && (
            <Field
              label={mode === "reset" ? "New password" : "Password"}
              error={errors.password}
            >
              <input
                type="password"
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
              />
            </Field>
          )}
          {(mode === "register" || mode === "reset") && (
            <Field label="Confirm password" error={errors.confirmPassword}>
              <input
                type="password"
                value={form.confirmPassword}
                onChange={(event) =>
                  setForm({ ...form, confirmPassword: event.target.value })
                }
              />
            </Field>
          )}
          {mode === "login" && (
            <button
              type="button"
              className="forgot-password-link"
              onClick={() => changeMode("forgot")}
            >
              Forgot password?
            </button>
          )}
          {notice && (
            <div className="auth-notice">
              <Check size={16} />
              {notice}
            </div>
          )}
          {errors.form && (
            <div className="form-error">
              <AlertTriangle size={16} />
              {errors.form}
            </div>
          )}
          <Button type="submit" className="full" disabled={busy}>
            {busy ? "Please wait…" : submitLabel}
          </Button>
          {showCode && (
            <button type="button" className="customer-auth-back" onClick={resend}>
              Send me a new code
            </button>
          )}
          {(mode === "forgot" || mode === "reset" || mode === "verify") && (
            <button
              type="button"
              className="customer-auth-back"
              onClick={() => changeMode("login")}
            >
              Back to sign in
            </button>
          )}
          {googleEnabled && (mode === "login" || mode === "register") && (
            <>
              <div className="login-divider">
                <span>or</span>
              </div>
              <button
                type="button"
                className="google-btn-simple"
                onClick={() => api.google().catch((e) => setErrors({ form: e.message }))}
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z" />
                  <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.9-6.1z" />
                  <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
                </svg>
                Continue with Google
              </button>
            </>
          )}
          {(mode === "login" || mode === "register") && (
            <p className="muted auth-switch">
              {mode === "login" ? "Don’t have an account? " : "Already have an account? "}
              <button type="button" className="auth-switch-link" onClick={() => changeMode(mode === "login" ? "register" : "login")}>
                {mode === "login" ? "Create account" : "Sign in"}
              </button>
            </p>
          )}
        </form>
      </section>
    </div>
  )
}

function CustomerAuth({
  customers,
  onAuthenticate,
  onResetPassword,
  onStaff,
}: {
  customers: Customer[]
  onAuthenticate: (customer: Customer, isNew: boolean) => void
  onResetPassword: (email: string, password: string) => void
  onStaff: () => void
}) {
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login")
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    confirmPassword: "",
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [notice, setNotice] = useState("")

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    const nextErrors: Record<string, string> = {}
    const email = form.email.trim().toLowerCase()

    if (!email || !email.includes("@")) {
      nextErrors.email = "Enter a valid email address."
    }
    if (!form.password) nextErrors.password = "Enter your password."

    if (mode === "register") {
      if (!form.name.trim()) nextErrors.name = "Enter your full name."
      if (form.password.length < 6) {
        nextErrors.password = "Use at least 6 characters."
      }
      if (form.password !== form.confirmPassword) {
        nextErrors.confirmPassword = "Passwords do not match."
      }
      if (customers.some((customer) => customer.email === email)) {
        nextErrors.email = "An account already exists for this email."
      }
      setErrors(nextErrors)
      if (Object.keys(nextErrors).length) return

      onAuthenticate(
        {
          id: uid("customer"),
          name: form.name.trim(),
          email,
          password: form.password,
          createdAt: new Date().toISOString(),
        },
        true,
      )
      return
    }

    if (mode === "forgot") {
      if (form.password.length < 6) {
        nextErrors.password = "Use at least 6 characters."
      }
      if (form.password !== form.confirmPassword) {
        nextErrors.confirmPassword = "Passwords do not match."
      }
      setErrors(nextErrors)
      if (Object.keys(nextErrors).length) return
      onResetPassword(email, form.password)
      setNotice(
        "If an account matches that email, its password has been reset. You can now sign in.",
      )
      setMode("login")
      setForm({ name: "", email, password: "", confirmPassword: "" })
      return
    }

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return
    const customer = customers.find(
      (item) => item.email === email && item.password === form.password,
    )
    if (!customer) {
      setErrors({
        form: "Incorrect email or password. Create an account if you are new.",
      })
      return
    }
    onAuthenticate(customer, false)
  }

  const changeMode = (nextMode: "login" | "register" | "forgot") => {
    setMode(nextMode)
    setErrors({})
    setNotice("")
  }

  return (
    <div className="customer-auth-page">
      <section className="customer-auth-visual">
        <div className="store-brand">
          THREADLINE <small>Modern essentials</small>
        </div>
        <div>
          <p className="eyebrow">Members shop</p>
          <h1>
            Your wardrobe,
            <br />
            <em>thoughtfully curated.</em>
          </h1>
          <p>
            Create an account to shop the collection, place orders, and track
            every delivery.
          </p>
        </div>
      </section>
      <section className="customer-auth-panel">
        <form className="customer-auth-card" onSubmit={submit}>
          <div className="customer-auth-tabs">
            <button
              type="button"
              className={mode === "register" ? "active" : ""}
              onClick={() => changeMode("register")}
            >
              Create account
            </button>
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>
          </div>
          <p className="eyebrow">Customer access</p>
          <h2>
            {mode === "register"
              ? "Join Threadline"
              : mode === "forgot"
                ? "Reset password"
                : "Welcome back"}
          </h2>
          <p className="muted">
            {mode === "register"
              ? "Create your account before entering the shop."
              : mode === "forgot"
                ? "Enter your account email and choose a new password."
                : "Sign in to continue shopping."}
          </p>
          {mode === "register" && (
            <Field label="Full name" error={errors.name}>
              <input
                autoFocus
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
              />
            </Field>
          )}
          <Field label="Email address" error={errors.email}>
            <input
              type="email"
              autoFocus={mode === "login"}
              value={form.email}
              onChange={(event) =>
                setForm({ ...form, email: event.target.value })
              }
            />
          </Field>
          <Field label="Password" error={errors.password}>
            <input
              type="password"
              value={form.password}
              onChange={(event) =>
                setForm({ ...form, password: event.target.value })
              }
            />
          </Field>
          {(mode === "register" || mode === "forgot") && (
            <Field label="Confirm password" error={errors.confirmPassword}>
              <input
                type="password"
                value={form.confirmPassword}
                onChange={(event) =>
                  setForm({ ...form, confirmPassword: event.target.value })
                }
              />
            </Field>
          )}
          {mode === "login" && (
            <button
              type="button"
              className="forgot-password-link"
              onClick={() => changeMode("forgot")}
            >
              Forgot password?
            </button>
          )}
          {notice && (
            <div className="auth-notice">
              <Check size={16} />
              {notice}
            </div>
          )}
          {errors.form && (
            <div className="form-error">
              <AlertTriangle size={16} />
              {errors.form}
            </div>
          )}
          <Button type="submit" className="full">
            {mode === "register"
              ? "Create account & shop"
              : mode === "forgot"
                ? "Reset password"
                : "Sign in to shop"}
          </Button>
          {mode === "forgot" && (
            <button
              type="button"
              className="customer-auth-back"
              onClick={() => changeMode("login")}
            >
              Back to sign in
            </button>
          )}
          <button
            type="button"
            className="customer-staff-link"
            onClick={onStaff}
          >
            Staff portal
          </button>
        </form>
      </section>
    </div>
  )
}

function AlertPopover({
  data,
  setData,
  navigate,
}: {
  data: AppData
  setData: ScreenProps["setData"]
  navigate: (page: string) => void
}) {
  const alerts = data.alerts.slice(0, 5)
  return (
    <div className="alert-popover">
      <div className="popover-head">
        <strong>Notifications</strong>
        <button
          onClick={() =>
            setData((d) => ({
              ...d,
              alerts: d.alerts.map((a) => ({ ...a, read: true })),
            }))
          }
        >
          Mark all read
        </button>
      </div>
      {alerts.map((alert) => (
        <button
          className={`alert-row ${!alert.read ? "unread" : ""}`}
          key={alert.id}
          onClick={() => {
            setData((d) => ({
              ...d,
              alerts: d.alerts.map((a) =>
                a.id === alert.id ? { ...a, read: true } : a,
              ),
            }))
            navigate("alerts")
          }}
        >
          <AlertTriangle size={17} />
          <span>
            <strong>{alert.message}</strong>
            <small>{shortDate(alert.date)}</small>
          </span>
        </button>
      ))}
      {!alerts.length && (
        <div className="popover-empty">You’re all caught up.</div>
      )}
      <button className="popover-link" onClick={() => navigate("alerts")}>
        View all low-stock alerts
      </button>
    </div>
  )
}

function Dashboard({ data, navigate, currentUser, role }: ScreenProps) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const show = (d: Detail) =>
    d.page && roleNav[role].includes(d.page) ? navigate(d.page) : setDetail(d)
  const [speed, setSpeed] = useState<"fast" | "slow">("fast")
  const hour = new Date().getHours()
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"
  const [season, setSeason] = useState("All seasons")
  const products =
    season === "All seasons"
      ? data.products
      : data.products.filter((p) => p.season === season)
  const productIds = new Set(products.map((p) => p.id))
  const inventory = data.inventory.filter((i) => productIds.has(i.productId))
  const history = data.salesHistory.filter((h) => productIds.has(h.productId))
  const trend = Array.from(new Set(history.map((h) => h.month))).map(
    (month) => ({
      month,
      sales: history
        .filter((h) => h.month === month)
        .reduce((sum, h) => sum + h.quantity, 0),
    }),
  )
  const movement = products
    .map((p) => ({
      ...p,
      units: history
        .filter((h) => h.productId === p.id)
        .reduce((sum, h) => sum + h.quantity, 0),
    }))
    .sort((a, b) => b.units - a.units)
  const forecastBars = products.slice(0, 7).map((p) => {
    const last = history.filter((h) => h.productId === p.id).slice(-3)
    return {
      name: p.name.split(" ").slice(0, 2).join(" "),
      demand: Math.round(
        last.reduce((s, h) => s + h.quantity, 0) / Math.max(1, last.length),
      ),
      stock: inventory
        .filter((i) => i.productId === p.id)
        .reduce((s, i) => s + i.quantity, 0),
    }
  })
  const low = inventory.filter((i) => i.quantity <= i.reorderLevel)
  const pending = data.purchaseOrders.filter((po) =>
    ["Pending Approval", "Approved", "Sent"].includes(po.status),
  )
  const totalStock = inventory.reduce((sum, i) => sum + i.quantity, 0)
  return (
    <>
      <div className="page-intro">
        <div>
          <p className="eyebrow">Live operations overview</p>
          <h2>
            {greeting}, {currentUser.name}.
          </h2>
          <p>Here’s what’s happening across your supply chain.</p>
        </div>
        <select value={season} onChange={(e) => setSeason(e.target.value)}>
          <option>All seasons</option>
          {seasons.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="kpi-grid">
        <Kpi
          label="Units in stock"
          value={totalStock.toLocaleString()}
          detail={`${inventory.length} active variations`}
          icon={Boxes}
          tone="green"
          action={() => show(stockDetail(data, "Units in stock", inventory, "inventory"))}
        />
        <Kpi
          label="Low-stock items"
          value={low.length}
          detail={low.length ? "Action recommended" : "Healthy inventory"}
          icon={AlertTriangle}
          tone="orange"
          action={() => show(stockDetail(data, "Low-stock items", low, "alerts"))}
        />
        <Kpi
          label="Pending purchase orders"
          value={pending.length}
          detail={`${money(pending.flatMap((p) => p.items).reduce((s, i) => s + i.quantity * i.unitCost, 0))} committed`}
          icon={Truck}
          tone="blue"
          action={() => show(poDetail(data, "Pending purchase orders", pending))}
        />
        <Kpi
          label="Forecast coverage"
          value={`${Math.min(
            99,
            Math.round(
              (totalStock /
                Math.max(
                  1,
                  forecastBars.reduce((s, x) => s + x.demand, 0),
                )) *
                100,
            ),
          )}%`}
          detail="Next 30 days"
          icon={TrendingUp}
          tone="violet"
          action={() => show({ title: "Demand vs. available stock", page: "forecasts", cols: ["Product", "30-day demand", "In stock"], rows: forecastBars.map((x) => [x.name, x.demand, x.stock]) })}
        />
      </div>
      <div className="dashboard-grid">
        <section className="card chart-card span-2">
          <CardHead title="Sales trend" subtitle="Units sold by month" action={<button onClick={() => show({ title: "Sales trend", page: "reports", cols: ["Month", "Units sold"], rows: trend.map((t) => [t.month, t.sales]) })}>View data</button>} />
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line
                dataKey="sales"
                stroke="#0f7b3e"
                strokeWidth={3}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </section>
        <section className="card list-card">
          <CardHead
            title="Low stock"
            subtitle="Needs your attention"
            action={
              <button onClick={() => show(stockDetail(data, "Low stock", low, "alerts"))}>View all</button>
            }
          />
          {low.slice(0, 5).map((i) => (
            <div className="mini-row clickable" role="button" tabIndex={0} key={i.id} onClick={() => show(stockDetail(data, "Low stock item", [i], "alerts"))}>
              <Thumb productId={i.productId} />
              <span>
                <strong>
                  <ProductName data={data} productId={i.productId} />
                </strong>
                <small>
                  {i.size} · {i.color}
                </small>
              </span>
              <b className="warning-text">{i.quantity} left</b>
            </div>
          ))}
          {!low.length && (
            <Empty
              title="Stock looks healthy"
              detail="No items need reordering."
            />
          )}
        </section>
        <section className="card chart-card span-2">
          <CardHead
            title="Demand vs. available stock"
            subtitle="30-day moving average"
            action={<button onClick={() => show({ title: "Demand vs. available stock", page: "forecasts", cols: ["Product", "30-day demand", "In stock"], rows: forecastBars.map((x) => [x.name, x.demand, x.stock]) })}>View data</button>}
          />
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={forecastBars}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 10 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="demand" fill="#1b2bc4" radius={[5, 5, 0, 0]} />
              <Bar dataKey="stock" fill="#9ad5b6" radius={[5, 5, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </section>
        <section className="card list-card">
          <CardHead
            title="Product movement"
            subtitle="Based on 12-month sales"
          />
          <div className="movement-tabs">
            <Button variant={speed === "fast" ? "primary" : "outline"} onClick={() => setSpeed("fast")}>Fast moving</Button>
            <Button variant={speed === "slow" ? "primary" : "outline"} onClick={() => setSpeed("slow")}>Slow moving</Button>
          </div>
          {(speed === "fast" ? movement.slice(0, 5) : [...movement].reverse().slice(0, 5)).map((p, idx) => (
            <div className="rank-row clickable" role="button" tabIndex={0} key={p.id} onClick={() => show(stockDetail(data, p.name, data.inventory.filter((i) => i.productId === p.id), "inventory"))}>
              <b>{idx + 1}</b>
              <Thumb productId={p.id} />
              <span>
                <strong>{p.name}</strong>
                <small>{p.category}</small>
              </span>
              <em>{p.units} units</em>
            </div>
          ))}
        </section>
      </div>
      <ManagerCharts data={data} />
      {detail && <DetailModal detail={detail} role={role} navigate={navigate} onClose={() => setDetail(null)} />}
    </>
  )
}

type Detail = { title: string; cols: string[]; rows: React.ReactNode[][]; page?: string }

const withPhoto = (name: string, productId?: string, inventoryId?: string) => (
  <span className="photo-cell">
    <Thumb productId={productId} inventoryId={inventoryId} name={name} />
    {name}
  </span>
)

function DetailModal({ detail, role, navigate, onClose }: { detail: Detail; role: Role; navigate: (p: string) => void; onClose: () => void }) {
  return (
    <Modal title={detail.title} onClose={onClose}>
      <div className="table-wrap" style={{ maxHeight: "55vh", overflow: "auto" }}>
        <table>
          <thead>
            <tr>{detail.cols.map((c) => <th key={c}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {detail.rows.map((r, i) => (
              <tr key={i}>{r.map((v, j) => <td key={j}>{v}</td>)}</tr>
            ))}
          </tbody>
        </table>
        {!detail.rows.length && <Empty title="No records" detail="Nothing to show yet." />}
      </div>
      {detail.page && roleNav[role].includes(detail.page) && (
        <Button onClick={() => navigate(detail.page!)}>Open {navMeta[detail.page].label}</Button>
      )}
    </Modal>
  )
}

function stockDetail(data: AppData, title: string, items: InventoryItem[], page: string): Detail {
  return {
    title, page,
    cols: ["Product", "Size", "Color", "In stock", "Reorder level"],
    rows: items.map((i) => [withPhoto(data.products.find((p) => p.id === i.productId)?.name || "—", i.productId), i.size, i.color, i.quantity, i.reorderLevel]),
  }
}

function orderDetail(title: string, orders: Order[], page: string): Detail {
  return {
    title, page,
    cols: ["Order", "Date", "Customer", "Items", "Total", "Status"],
    rows: orders.map((o) => [o.orderNumber, shortDate(o.date), o.customer, o.items.map((i, n) => <div key={n}>{withPhoto(`${i.quantity} × ${i.name}`, undefined, i.inventoryId)}</div>), money(o.total), o.receivedAt ? "Received by customer" : o.status]),
  }
}

function poDetail(data: AppData, title: string, list: PurchaseOrder[]): Detail {
  return {
    title, page: "purchase-orders",
    cols: ["PO", "Supplier", "Items", "Cost", "Status"],
    rows: list.map((p) => [p.poNumber, data.suppliers.find((x) => x.id === p.supplierId)?.name || "—", p.items.map((i) => `${i.quantity} × ${i.name}`).join(", "), money(p.items.reduce((t, i) => t + i.quantity * i.unitCost, 0)), p.status]),
  }
}

const PIE_COLORS = ["#0f7b3e", "#e0902b", "#c0453b", "#4a74b5", "#7b5fb0", "#8d9095"]

function ManagerCharts({ data }: { data: AppData }) {
  const months: Record<string, number> = {}
  const status: Record<string, number> = {}
  const category: Record<string, number> = {}
  data.orders.forEach((o) => {
    status[o.status] = (status[o.status] || 0) + 1
    if (o.status === "Cancelled" || o.returnStatus === "Refunded") return
    const key = new Date(o.date).toISOString().slice(0, 7)
    months[key] = (months[key] || 0) + o.total
    o.items.forEach((i) => {
      const productId = data.inventory.find((v) => v.id === i.inventoryId)?.productId
      const name = data.products.find((p) => p.id === productId)?.category || "Other"
      category[name] = (category[name] || 0) + i.quantity
    })
  })
  const trend = Object.keys(months).sort().slice(-12).map((k) => ({
    month: new Date(`${k}-02`).toLocaleDateString("en-US", { month: "short", year: "2-digit" }),
    revenue: months[k],
  }))
  const pie = (title: string, subtitle: string, values: Record<string, number>) => (
    <section className="card" style={{ padding: 16 }}>
      <CardHead title={title} subtitle={subtitle} />
      <ResponsiveContainer width="100%" height={260}>
        <PieChart>
          <Pie data={Object.entries(values).map(([name, value]) => ({ name, value }))} dataKey="value" nameKey="name" outerRadius={85}>
            {Object.keys(values).map((k, n) => <Cell key={k} fill={PIE_COLORS[n % PIE_COLORS.length]} />)}
          </Pie>
          <Tooltip />
          <Legend />
        </PieChart>
      </ResponsiveContainer>
    </section>
  )
  return (
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", margin: "14px 0" }}>
      <section className="card" style={{ gridColumn: "1 / -1", padding: 16 }}>
        <CardHead title="Revenue trend" subtitle="Net revenue by month" />
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={trend} margin={{ top: 10, right: 20, left: 20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="month" fontSize={11} />
            <YAxis fontSize={11} />
            <Tooltip formatter={(v) => money(Number(v))} />
            <Line type="monotone" dataKey="revenue" stroke="#0f7b3e" strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </section>
      {pie("Orders by status", "Number of orders", status)}
      {pie("Sales by category", "Units sold", category)}
    </div>
  )
}

function RoleDashboard({ data, navigate, currentUser, role }: ScreenProps) {
  const [detail, setDetail] = useState<Detail | null>(null)
  const show = (d: Detail) =>
    d.page && d.page !== "reports" && roleNav[role].includes(d.page) ? navigate(d.page) : setDetail(d)
  const today = new Date().toDateString()
  const sales = data.orders.filter((o) => o.status !== "Cancelled")
  const todays = sales.filter((o) => new Date(o.date).toDateString() === today)
  const low = data.inventory.filter((i) => i.quantity <= i.reorderLevel)
  const units = data.inventory.reduce((s, i) => s + i.quantity, 0)
  const pendingOrders = data.orders.filter((o) => o.status === "Pending")
  const po = (...status: string[]) => data.purchaseOrders.filter((p) => status.includes(p.status))
  type Card = [string, string | number, string, typeof Boxes, string, string]
  const cards: Card[] =
    role === "Administrator"
      ? [
          ["Staff accounts", data.users.length, `${data.users.filter((u) => u.active).length} active`, Users, "green", "users"],
          ["Customers", data.customers.length, "Registered shoppers", UserRound, "blue", "customers"],
          ["Products", data.products.length, `${units.toLocaleString()} units in stock`, Package, "violet", "products"],
          ["Total sales", sales.length.toLocaleString(), "Orders, not counting cancelled", ShoppingCart, "green", "reports"],
          ["Gross revenue", money(data.orders.reduce((s, o) => s + o.total, 0)), "All orders, before deductions", FileBarChart, "orange", "reports"],
          ["Order cancelled", data.orders.length - sales.length, `${money(data.orders.reduce((s, o) => s + (o.status === "Cancelled" ? o.total : 0), 0))} unsuccessful`, AlertTriangle, "violet", "reports"],
          ["Return / refund", data.orders.filter((o) => o.returnStatus === "Refunded").length, `${money(data.orders.reduce((s, o) => s + (o.returnStatus === "Refunded" ? o.total : 0), 0))} refunded`, ArrowDownToLine, "orange", "reports"],
          ["Net revenue", money(sales.reduce((s, o) => s + (o.returnStatus === "Refunded" ? 0 : o.total), 0)), "Gross less cancelled and refunds", FileBarChart, "blue", "reports"],
        ]
      : role === "Inventory Staff"
        ? [
            ["Units in stock", units.toLocaleString(), `${data.inventory.length} variations`, Boxes, "green", "inventory"],
            ["Low-stock items", low.length, "At or below reorder level", AlertTriangle, "orange", "alerts"],
            ["Stock movements today", data.transactions.filter((t) => new Date(t.date).toDateString() === today).length, "Stock in, out and sales", ArrowDownToLine, "blue", "transactions"],
            ["Incoming orders", po("Approved", "Sent").length, "Purchase orders to receive", Truck, "violet", "purchase-orders"],
          ]
        : role === "Sales / Cashier"
          ? [
              ["Sales today", money(todays.reduce((s, o) => s + o.total, 0)), `${todays.length} orders`, ShoppingCart, "green", "sales"],
              ["Pending orders", pendingOrders.length, "Waiting to be completed", ClipboardList, "orange", "orders"],
              ["Customers", data.customers.length, "Registered shoppers", UserRound, "blue", "customers"],
              ["Low-stock items", low.length, "Check before selling", AlertTriangle, "violet", "inventory"],
            ]
          : [
              ["Low-stock items", low.length, "May need reordering", AlertTriangle, "orange", "recommendations"],
              ["Suppliers", data.suppliers.length, "Active partners", Truck, "green", "suppliers"],
              ["Awaiting approval", po("Pending Approval").length, "Purchase orders", ClipboardList, "blue", "purchase-orders"],
              ["Open orders", po("Approved", "Sent").length, "Not yet received", PackageCheck, "violet", "purchase-orders"],
            ]
  const open = (label: string) => {
    const lows = (page: string) => stockDetail(data, label, low, page)
    const custom: Record<string, () => Detail> = {
      "Staff accounts": () => ({ title: label, page: "users", cols: ["Name", "Username", "Role", "Status"], rows: data.users.map((u) => [u.name, u.username, u.role, u.active ? "Active" : "Inactive"]) }),
      Customers: () => ({ title: label, page: "customers", cols: ["Name", "Email", "Phone"], rows: data.customers.map((c) => [c.name, c.email, c.phone || "—"]) }),
      Products: () => ({ title: label, page: "products", cols: ["SKU", "Name", "Category", "Price"], rows: data.products.map((p) => [p.sku, withPhoto(p.name, p.id), p.category, money(p.price)]) }),
      "Total sales": () => orderDetail(label, sales, "reports"),
      "Gross revenue": () => orderDetail(label, data.orders, "reports"),
      "Order cancelled": () => orderDetail(label, data.orders.filter((o) => o.status === "Cancelled"), "reports"),
      "Return / refund": () => orderDetail(label, data.orders.filter((o) => o.returnStatus), "reports"),
      "Net revenue": () => orderDetail(label, sales.filter((o) => o.returnStatus !== "Refunded"), "reports"),
      "Units in stock": () => stockDetail(data, label, data.inventory, "inventory"),
      "Low-stock items": () => lows(role === "Inventory Staff" ? "alerts" : role === "Sales / Cashier" ? "inventory" : "recommendations"),
      "Stock movements today": () => ({ title: label, page: "transactions", cols: ["Type", "Quantity", "By", "Note"], rows: data.transactions.filter((t) => new Date(t.date).toDateString() === today).map((t) => [t.type, t.quantity, t.user, t.note]) }),
      "Incoming orders": () => poDetail(data, label, po("Approved", "Sent")),
      "Open orders": () => poDetail(data, label, po("Approved", "Sent")),
      "Awaiting approval": () => poDetail(data, label, po("Pending Approval")),
      "Sales today": () => orderDetail(label, todays, "sales"),
      "Pending orders": () => orderDetail(label, pendingOrders, "orders"),
      Suppliers: () => ({ title: label, page: "suppliers", cols: ["Name", "Contact", "Email", "Lead time (days)"], rows: data.suppliers.map((x) => [x.name, x.contact, x.email, x.leadTime]) }),
    }
    show(custom[label]())
  }
  const showOrders = role === "Administrator" || role === "Sales / Cashier"
  return (
    <>
      <div className="page-intro">
        <div>
          <p className="eyebrow">{role} dashboard</p>
          <h2>Welcome, {currentUser.name}.</h2>
          <p>Select any card or row to open its page.</p>
        </div>
      </div>
      <div className="kpi-grid">
        {cards.map(([label, value, note, icon, tone]) => (
          <Kpi key={label} label={label} value={value} detail={note} icon={icon} tone={tone} action={() => open(label)} />
        ))}
      </div>
      <section className="card list-card">
        <CardHead title={showOrders ? "Recent orders" : "Low stock"} subtitle={showOrders ? "Latest five" : "Needs attention"} />
        {showOrders
          ? data.orders.slice(0, 5).map((o) => (
              <div className="mini-row clickable" style={{ gridTemplateColumns: "1fr auto" }} role="button" tabIndex={0} key={o.id} onClick={() => show(orderDetail(o.orderNumber, [o], role === "Administrator" ? "reports" : "orders"))}>
                <span>
                  <strong>{o.orderNumber}</strong>
                  <small>{o.customer} · {o.status}</small>
                </span>
                <b>{money(o.total)}</b>
              </div>
            ))
          : low.slice(0, 5).map((i) => (
              <div className="mini-row clickable" role="button" tabIndex={0} key={i.id} onClick={() => show(stockDetail(data, "Low stock item", [i], role === "Procurement Officer" ? "recommendations" : "inventory"))}>
                <Thumb productId={i.productId} />
                <span>
                  <strong><ProductName data={data} productId={i.productId} /></strong>
                  <small>{i.size} · {i.color}</small>
                </span>
                <b className="warning-text">{i.quantity} left</b>
              </div>
            ))}
        {!(showOrders ? data.orders : low).length && <Empty title="Nothing to show" detail="Records will appear here." />}
      </section>
      {detail && <DetailModal detail={detail} role={role} navigate={navigate} onClose={() => setDetail(null)} />}
    </>
  )
}

function Kpi({
  label,
  value,
  detail,
  icon: Icon,
  tone,
  action,
}: {
  label: string
  value: string | number
  detail: string
  icon: typeof Boxes
  tone: string
  action?: () => void
}) {
  return (
    <button
      className={`card kpi ${action ? "clickable" : ""}`}
      onClick={action}
    >
      <div className={`kpi-icon ${tone}`}>
        <Icon size={21} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        <small>{detail}</small>
      </div>
    </button>
  )
}

function CardHead({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: React.ReactNode
}) {
  return (
    <div className="card-head">
      <div>
        <h3>{title}</h3>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

function Products({ data, setData, showToast }: ScreenProps) {
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("")
  const [size, setSize] = useState("")
  const [color, setColor] = useState("")
  const [season, setSeason] = useState("")
  const [audience, setAudience] = useState("")
  const [sort, setSort] = useState<"name" | "price">("name")
  const [editing, setEditing] = useState<Product | "new" | null>(null)
  const filtered = data.products
    .filter(
      (p) =>
        p.name.toLowerCase().includes(search.toLowerCase()) &&
        (!category || p.category === category) &&
        (!size || p.sizes.includes(size)) &&
        (!color || p.colors.includes(color)) &&
        (!season || p.season === season) &&
        (!audience || p.audience === audience),
    )
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : a.price - b.price,
    )
  const remove = (product: Product) => {
    if (
      !confirm(
        `Delete ${product.name}? This will also remove its inventory variations.`,
      )
    )
      return
    setData((d) => ({
      ...d,
      products: d.products.filter((p) => p.id !== product.id),
      inventory: d.inventory.filter((i) => i.productId !== product.id),
    }))
    showToast("Product deleted")
  }
  return (
    <>
      <PageHeader
        title="Product catalog"
        subtitle={`${data.products.length} products across ${data.categories.length} categories`}
        action={
          <Button onClick={() => setEditing("new")}>
            <Plus size={17} />
            Add product
          </Button>
        }
      />
      <div className="card toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Search products or SKU…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {data.categories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select value={audience} onChange={(e) => setAudience(e.target.value)}>
          <option value="">For everyone</option>
          {audiences.map((a) => (
            <option key={a} value={a}>{audienceLabel(a)}</option>
          ))}
        </select>
        <select value={size} onChange={(e) => setSize(e.target.value)}>
          <option value="">All sizes</option>
          {Array.from(new Set(data.products.flatMap((p) => p.sizes))).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select value={color} onChange={(e) => setColor(e.target.value)}>
          <option value="">All colors</option>
          {Array.from(new Set(data.products.flatMap((p) => p.colors))).map(
            (c) => (
              <option key={c}>{c}</option>
            ),
          )}
        </select>
        <select value={season} onChange={(e) => setSeason(e.target.value)}>
          <option value="">All seasons</option>
          {seasons.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as "name" | "price")}
        >
          <option value="name">Sort: Name</option>
          <option value="price">Sort: Price</option>
        </select>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>SKU</th>
              <th>Category</th>
              <th>For</th>
              <th>Variations</th>
              <th>Season</th>
              <th>Price</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>
                  <div className="table-product">
                    {p.image ? (
                      <img className="thumb" src={p.image} alt="" />
                    ) : (
                      <div>{p.name.slice(0, 1)}</div>
                    )}
                    <strong>{p.name}</strong>
                  </div>
                </td>
                <td className="mono">{p.sku}</td>
                <td>{p.category}</td>
                <td>{audienceLabel(p.audience)}</td>
                <td>
                  {p.sizes.join(", ")} · {p.colors.length} colors
                </td>
                <td>
                  {p.season ? <span className="season-tag">{p.season}</span> : "—"}
                </td>
                <td>
                  <strong>{money(p.price)}</strong>
                </td>
                <td>
                  <div className="row-actions">
                    <button onClick={() => setEditing(p)}>
                      <Pencil size={16} />
                    </button>
                    <button className="danger-icon" onClick={() => remove(p)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <Empty
            title="No products found"
            detail="Try adjusting the search or filters."
          />
        )}
      </div>
      {editing && (
        <ProductModal
          product={editing === "new" ? null : editing}
          data={data}
          onClose={() => setEditing(null)}
          onSave={(product) => {
            setData((d) => {
              const inventory = product.sizes.flatMap((s) =>
                product.colors.map((c) => ({
                  id: uid("inv"),
                  productId: product.id,
                  size: s,
                  color: c,
                  quantity: 0,
                  reorderLevel: 8,
                })),
              )
              if (editing !== "new")
                return {
                  ...d,
                  products: d.products.map((p) => (p.id === product.id ? product : p)),
                  inventory: [
                    ...d.inventory,
                    ...inventory.filter((n) => !d.inventory.some((i) => i.productId === n.productId && i.size === n.size && i.color === n.color)),
                  ],
                }
              return {
                ...d,
                products: [...d.products, product],
                inventory: [...d.inventory, ...inventory],
              }
            })
            setEditing(null)
            showToast(editing === "new" ? "Product added" : "Product updated")
          }}
        />
      )}
    </>
  )
}

function ChipPicker({ options, selected, onToggle }: { options: string[]; selected: string[]; onToggle: (v: string) => void }) {
  const [custom, setCustom] = useState("")
  const add = () => {
    const v = custom.trim()
    const same = [...options, ...selected].find((o) => o.toLowerCase() === v.toLowerCase())
    if (v && !selected.includes(same || v)) onToggle(same || v)
    setCustom("")
  }
  return (
    <>
      <div className="chip-picker">
        {selected.map((v) => (
          <button type="button" className="selected" title={`Remove ${v}`} onClick={() => onToggle(v)} key={v}>
            {v} ×
          </button>
        ))}
        {options.filter((v) => !selected.includes(v)).map((v) => (
          <button type="button" title={`Add ${v}`} onClick={() => onToggle(v)} key={v}>
            + {v}
          </button>
        ))}
      </div>
      <div className="chip-add">
        <input value={custom} placeholder="Type another, then Add" onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault()
              add()
            }
          }} />
        <Button type="button" variant="outline" onClick={add}>Add</Button>
      </div>
    </>
  )
}

function ProductModal({
  product,
  data,
  onClose,
  onSave,
}: {
  product: Product | null
  data: AppData
  onClose: () => void
  onSave: (product: Product) => void
}) {
  const current = (size: string, color: string) =>
    data.inventory.find((i) => i.productId === product?.id && i.size === size && i.color === color)?.quantity ?? 0
  const [form, setForm] = useState({
    name: product?.name || "",
    sku: product?.sku || "",
    category: product?.category || data.categories[0],
    price: product?.price.toString() || "",
    audience: product?.audience || "Unisex",
    season: product?.season || "",
    sizes: product?.sizes || ["M"],
    colors: product?.colors || ["Black"],
    image: product?.image || "",
  })
  const [errors, setErrors] = useState<Record<string, string>>({})
  const toggle = (key: "sizes" | "colors", value: string) =>
    setForm((f) => ({
      ...f,
      [key]: f[key].includes(value)
        ? f[key].filter((v) => v !== value)
        : [...f[key], value],
    }))
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const next: Record<string, string> = {}
    if (!form.name.trim()) next.name = "Product name is required."
    if (!form.sku.trim()) next.sku = "SKU is required."
    if (!form.price || Number(form.price) <= 0)
      next.price = "Enter a valid price."
    if (!form.sizes.length) next.sizes = "Choose at least one size."
    if (!form.colors.length) next.colors = "Choose at least one color."
    if (
      data.products.some(
        (p) =>
          p.sku.toLowerCase() === form.sku.toLowerCase() &&
          p.id !== product?.id,
      )
    )
      next.sku = "This SKU is already in use."
    setErrors(next)
    if (Object.keys(next).length) return
    onSave({
      id: product?.id || uid("product"),
      name: form.name.trim(),
      sku: form.sku.trim().toUpperCase(),
      category: form.category,
      price: Number(form.price),
      audience: form.audience as Product["audience"],
      season: form.season as Product["season"],
      sizes: form.sizes,
      colors: form.colors,
      image: form.image || null,
    })
  }
  return (
    <Modal
      title={product ? "Edit product" : "Add a new product"}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Product name" error={errors.name}>
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </Field>
          <Field label="SKU" error={errors.sku}>
            <input
              value={form.sku}
              onChange={(e) => setForm({ ...form, sku: e.target.value })}
            />
          </Field>
          <Field label="Category">
            <select
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            >
              {data.categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Price (USD)" error={errors.price}>
            <input
              type="number"
              min="0"
              step=".01"
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
            />
          </Field>
          <Field label="For">
            <select
              value={form.audience}
              onChange={(e) => setForm({ ...form, audience: e.target.value as Product["audience"] })}
            >
              {audiences.map((a) => (
                <option key={a} value={a}>{audienceLabel(a)}</option>
              ))}
            </select>
          </Field>
          <Field label="Season (optional)">
            <select
              value={form.season}
              onChange={(e) =>
                setForm({
                  ...form,
                  season: e.target.value as Product["season"],
                })
              }
            >
              <option value="">All year (not seasonal)</option>
              {seasons.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Product photo">
          <ImageUpload
            kind="product"
            value={form.image}
            onChange={(path) => setForm({ ...form, image: path })}
          />
        </Field>
        <Field label="Available sizes" error={errors.sizes}>
          <ChipPicker options={form.audience === "Boys" || form.audience === "Girls" ? ["2-3Y", "4-5Y", "6-7Y", "8-9Y", "10-11Y", "12-13Y", "One Size"] : ["S", "M", "L", "XL", "One Size"]} selected={form.sizes} onToggle={(v) => toggle("sizes", v)} />
        </Field>
        <Field label="Available colors" error={errors.colors}>
          <ChipPicker options={["Black", "White", "Navy", "Green", "Red", "Beige"]} selected={form.colors} onToggle={(v) => toggle("colors", v)} />
        </Field>
        <Field label="Stock from Inventory (by size and color)">
          <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
            {form.sizes.flatMap((size) =>
              form.colors.map((color) => (
                <div key={`${size}|${color}`} className="card" style={{ padding: 10 }}>
                  <small>{size} · {color}</small>
                  <div>
                    <strong>{current(size, color)}</strong> in stock
                  </div>
                </div>
              )),
            )}
          </div>
        </Field>
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">
            {product ? "Save changes" : "Add product"}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

function Inventory({ data, showToast, updateStock, role }: ScreenProps) {
  const canEdit = role !== "Administrator" // the Administrator only views records
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [movement, setMovement] = useState<{
    item: InventoryItem
    type: "Stock In" | "Stock Out"
  } | null>(null)
  const items = data.inventory.filter((i) => {
    const p = data.products.find((x) => x.id === i.productId)
    return (
      p?.name.toLowerCase().includes(search.toLowerCase()) &&
      (!status || stockStatus(i) === status)
    )
  })
  return (
    <>
      <PageHeader
        title="Inventory monitor"
        subtitle="Live stock by product variation"
        action={canEdit && (
          <div className="header-actions">
            <Button
              variant="outline"
              onClick={() =>
                setMovement({ item: data.inventory[0], type: "Stock Out" })
              }
            >
              <ArrowUpFromLine size={17} />
              Stock out
            </Button>
            <Button
              onClick={() =>
                setMovement({ item: data.inventory[0], type: "Stock In" })
              }
            >
              <ArrowDownToLine size={17} />
              Stock in
            </Button>
          </div>
        )}
      />
      <div className="mini-kpis">
        <div>
          <span>Total units</span>
          <strong>
            {data.inventory
              .reduce((s, i) => s + i.quantity, 0)
              .toLocaleString()}
          </strong>
        </div>
        <div>
          <span>Low stock</span>
          <strong className="warning-text">
            {
              data.inventory.filter(
                (i) => i.quantity > 0 && i.quantity <= i.reorderLevel,
              ).length
            }
          </strong>
        </div>
        <div>
          <span>Out of stock</span>
          <strong className="danger-text">
            {data.inventory.filter((i) => i.quantity === 0).length}
          </strong>
        </div>
      </div>
      <div className="card toolbar">
        <div className="search">
          <Search size={17} />
          <input
            placeholder="Search inventory…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option>In Stock</option>
          <option>Low</option>
          <option>Out</option>
        </select>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>SKU</th>
              <th>Size</th>
              <th>Color</th>
              <th>On hand</th>
              <th>Reorder at</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const p = data.products.find((x) => x.id === i.productId)!
              return (
                <tr key={i.id}>
                  <td>
                    <div className="user-cell"><Thumb productId={p.id} /><strong>{p.name}</strong></div>
                  </td>
                  <td className="mono">{p.sku}</td>
                  <td>{i.size}</td>
                  <td>
                    <span
                      className="color-dot"
                      style={{ background: i.color.toLowerCase() }}
                    />
                    {i.color}
                  </td>
                  <td>
                    <strong
                      className={
                        i.quantity <= i.reorderLevel ? "warning-text" : ""
                      }
                    >
                      {i.quantity}
                    </strong>
                  </td>
                  <td>{i.reorderLevel}</td>
                  <td>
                    <StatusBadge status={stockStatus(i)} />
                  </td>
                  <td>
                    {canEdit && (
                    <button
                      className="table-link"
                      onClick={() => setMovement({ item: i, type: "Stock In" })}
                    >
                      Adjust
                    </button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!items.length && (
          <Empty title="No inventory found" detail="Try another filter." />
        )}
      </div>
      {movement && (
        <StockModal
          data={data}
          initial={movement}
          onClose={() => setMovement(null)}
          onSave={(id, qty, type, note) => {
            updateStock(id, type === "Stock In" ? qty : -qty, note)
            setMovement(null)
            showToast(
              type === "Stock In"
                ? "Stock added successfully"
                : "Stock removed successfully",
              type === "Stock Out" ? "warning" : "success",
            )
          }}
        />
      )}
    </>
  )
}

function StockModal({
  data,
  initial,
  onClose,
  onSave,
}: {
  data: AppData
  initial: { item: InventoryItem; type: "Stock In" | "Stock Out" }
  onClose: () => void
  onSave: (
    id: string,
    qty: number,
    type: "Stock In" | "Stock Out",
    note: string,
  ) => void
}) {
  const [inventoryId, setInventoryId] = useState(initial.item.id)
  const [type, setType] = useState(initial.type)
  const [qty, setQty] = useState("1")
  const [note, setNote] = useState("")
  const [error, setError] = useState("")
  const selected = data.inventory.find((i) => i.id === inventoryId)!
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const n = Number(qty)
    if (n <= 0) return setError("Quantity must be greater than zero.")
    if (type === "Stock Out" && n > selected.quantity)
      return setError(`Only ${selected.quantity} units are available.`)
    onSave(inventoryId, n, type, note || "Manual stock adjustment")
  }
  return (
    <Modal
      title={type === "Stock In" ? "Receive stock" : "Issue stock"}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <Field label="Product variation">
          <select
            value={inventoryId}
            onChange={(e) => setInventoryId(e.target.value)}
          >
            {data.inventory.map((i) => (
              <option key={i.id} value={i.id}>
                {data.products.find((p) => p.id === i.productId)?.name} —{" "}
                {i.size}, {i.color} ({i.quantity} available)
              </option>
            ))}
          </select>
        </Field>
        <Field label="Movement type">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
          >
            <option>Stock In</option>
            <option>Stock Out</option>
          </select>
        </Field>
        <Field label="Quantity" error={error}>
          <input
            type="number"
            min="1"
            value={qty}
            onChange={(e) => {
              setQty(e.target.value)
              setError("")
            }}
          />
        </Field>
        <Field label="Reference / note">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Shipment, damage, transfer…"
          />
        </Field>
        <div className="stock-preview">
          <span>
            Current stock <strong>{selected.quantity}</strong>
          </span>
          <span>
            After adjustment{" "}
            <strong>
              {Math.max(
                0,
                selected.quantity +
                  (type === "Stock In" ? Number(qty || 0) : -Number(qty || 0)),
              )}
            </strong>
          </span>
        </div>
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Confirm {type}</Button>
        </div>
      </form>
    </Modal>
  )
}

function Transactions({ data, showToast, updateStock, role }: ScreenProps) {
  const canEdit = role !== "Administrator" // the Administrator only views records
  const [movement, setMovement] = useState<{
    item: InventoryItem
    type: "Stock In" | "Stock Out"
  } | null>(null)
  return (
    <>
      <PageHeader
        title="Inventory transactions"
        subtitle="Complete audit trail for every stock movement"
        action={canEdit && (
          <div className="header-actions">
            <Button
              variant="outline"
              onClick={() =>
                setMovement({ item: data.inventory[0], type: "Stock Out" })
              }
            >
              Stock out
            </Button>
            <Button
              onClick={() =>
                setMovement({ item: data.inventory[0], type: "Stock In" })
              }
            >
              Stock in
            </Button>
          </div>
        )}
      />
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Product</th>
              <th>Variation</th>
              <th>Type</th>
              <th>Quantity</th>
              <th>Recorded by</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {data.transactions.map((t) => {
              const i = data.inventory.find((x) => x.id === t.inventoryId)
              return (
                <tr key={t.id}>
                  <td>{shortDate(t.date)}</td>
                  <td>
                    <strong>
                      {i && <Thumb productId={i.productId} />}{" "}
                      {i ? (
                        <ProductName data={data} productId={i.productId} />
                      ) : (
                        "Removed item"
                      )}
                    </strong>
                  </td>
                  <td>{i ? `${i.size} · ${i.color}` : "—"}</td>
                  <td>
                    <StatusBadge status={t.type} />
                  </td>
                  <td>
                    {t.type === "Stock In" ? "+" : "−"}
                    {t.quantity}
                  </td>
                  <td>{t.user}</td>
                  <td>{t.note}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {!data.transactions.length && (
          <Empty
            title="No transactions yet"
            detail="Stock changes and sales will appear here."
          />
        )}
      </div>
      {movement && (
        <StockModal
          data={data}
          initial={movement}
          onClose={() => setMovement(null)}
          onSave={(id, qty, type, note) => {
            updateStock(id, type === "Stock In" ? qty : -qty, note)
            setMovement(null)
            showToast(`${type} recorded`)
          }}
        />
      )}
    </>
  )
}

function Sales({ data, showToast, refresh }: ScreenProps) {
  const [saving, setSaving] = useState(false)
  const [productId, setProductId] = useState(data.products[0]?.id || "")
  const product = data.products.find((p) => p.id === productId)!
  const available = data.inventory.filter((i) => i.productId === productId)
  const [inventoryId, setInventoryId] = useState(available[0]?.id || "")
  const [qty, setQty] = useState("1")
  const [cart, setCart] = useState<SaleItem[]>([])
  const [error, setError] = useState("")
  const [receipt, setReceipt] = useState<Order | null>(null)
  useEffect(() => {
    const first = data.inventory.find((i) => i.productId === productId)
    if (first) setInventoryId(first.id)
  }, [productId, data.inventory])
  const selected = data.inventory.find((i) => i.id === inventoryId)
  const add = () => {
    const n = Number(qty)
    const already = cart
      .filter((c) => c.inventoryId === inventoryId)
      .reduce((s, c) => s + c.quantity, 0)
    if (!selected || n <= 0) return setError("Enter a valid quantity.")
    if (n + already > selected.quantity)
      return setError(
        `Only ${selected.quantity - already} more units are available.`,
      )
    setCart((c) => [
      ...c,
      {
        inventoryId,
        productId,
        name: product.name,
        size: selected.size,
        color: selected.color,
        quantity: n,
        price: product.price,
      },
    ])
    setQty("1")
    setError("")
  }
  const complete = async () => {
    if (!cart.length || saving) return
    const order: Order = {
      id: uid("order"),
      orderNumber: `SO-${new Date().getFullYear()}-${String(data.orders.length + 1).padStart(4, "0")}`,
      date: new Date().toISOString(),
      customer: "Walk-in Customer",
      source: "POS",
      status: "Completed",
      items: cart,
      total: cart.reduce((s, i) => s + i.price * i.quantity, 0),
    }
    setSaving(true)
    try {
      const orderNumber = await api.recordSale(order)
      setCart([])
      setReceipt({ ...order, orderNumber })
      showToast("Sale recorded and inventory updated")
    } catch (e) {
      showToast((e as Error).message, "error")
    } finally {
      setSaving(false)
      await refresh().catch(() => undefined)
    }
  }
  return (
    <>
      <PageHeader
        title="Point of sale"
        subtitle="Record an in-store sale and update stock instantly"
      />
      <div className="sales-layout">
        <section className="card sales-builder">
          <CardHead title="Add an item" subtitle="Select a product variation" />
          <div className="form-grid">
            <Field label="Product">
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
              >
                {data.products.map((p) => (
                  <option value={p.id} key={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Size & color">
              <select
                value={inventoryId}
                onChange={(e) => {
                  setInventoryId(e.target.value)
                  setError("")
                }}
              >
                {available.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.size} · {i.color}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Quantity" error={error}>
              <input
                type="number"
                min="1"
                value={qty}
                onChange={(e) => {
                  setQty(e.target.value)
                  setError("")
                }}
              />
            </Field>
          </div>
          {selected && (
            <div
              className={`availability ${
                selected.quantity <= selected.reorderLevel ? "low" : ""
              }`}
            >
              <Boxes size={19} />
              <span>
                <strong>{selected.quantity}</strong> units available
              </span>
              <StatusBadge status={stockStatus(selected)} />
            </div>
          )}
          <Button onClick={add}>
            <Plus size={17} />
            Add to cart
          </Button>
        </section>
        <section className="card cart-panel">
          <CardHead
            title="Current sale"
            subtitle={`${cart.reduce((s, i) => s + i.quantity, 0)} items`}
          />
          {cart.map((item, idx) => (
            <div className="cart-line" key={`${item.inventoryId}-${idx}`}>
              <Thumb inventoryId={item.inventoryId} />
              <span>
                <strong>{item.name}</strong>
                <small>
                  {item.size} · {item.color} · Qty {item.quantity}
                </small>
              </span>
              <b>{money(item.price * item.quantity)}</b>
              <button
                onClick={() => setCart((c) => c.filter((_, i) => i !== idx))}
              >
                <X size={16} />
              </button>
            </div>
          ))}
          {!cart.length && (
            <Empty
              title="Your cart is empty"
              detail="Add a product to begin the sale."
            />
          )}
          <div className="cart-total">
            <span>Total</span>
            <strong>
              {money(cart.reduce((s, i) => s + i.price * i.quantity, 0))}
            </strong>
          </div>
          <Button className="full" disabled={!cart.length || saving} onClick={complete}>
            Complete sale
          </Button>
        </section>
      </div>
      {receipt && <Receipt order={receipt} onClose={() => setReceipt(null)} />}
    </>
  )
}

function Receipt({ order, onClose }: { order: Order; onClose: () => void }) {
  return (
    <Modal title="Sale completed" onClose={onClose}>
      <div className="receipt">
        <div className="receipt-success">
          <Check size={26} />
          <strong>Payment recorded</strong>
          <span>{order.orderNumber}</span>
        </div>
        {order.items.map((i) => (
          <div className="receipt-line" key={i.inventoryId}>
            <Thumb inventoryId={i.inventoryId} />
            <span>
              {i.name}
              <small>
                {i.size} · {i.color} × {i.quantity}
              </small>
            </span>
            <b>{money(i.price * i.quantity)}</b>
          </div>
        ))}
        <div className="receipt-total">
          <span>Total paid</span>
          <strong>{money(order.total)}</strong>
        </div>
        <p>
          {shortDate(order.date)} · {order.source}
        </p>
      </div>
      <div className="modal-actions">
        <Button variant="outline" onClick={() => window.print()}>
          Print receipt
        </Button>
        <Button onClick={onClose}>Done</Button>
      </div>
    </Modal>
  )
}

function Orders({ data, setData, showToast, role }: ScreenProps) {
  const [status, setStatus] = useState("")
  const [selected, setSelected] = useState<Order | null>(null)
  const orders = data.orders.filter((o) => !status || o.status === status)
  const savePatch = (order: Order, patch: Partial<Order>) => {
    setData((d) => ({
      ...d,
      orders: d.orders.map((o) => (o.id === order.id ? { ...o, ...patch } : o)),
    }))
    setSelected({ ...order, ...patch })
    showToast("Order updated")
  }
  /* Sales / Cashier closes or cancels pending storefront orders; cancelling returns stock */
  const changeStatus = (order: Order, next: "Completed" | "Cancelled") => {
    if (
      next === "Cancelled" &&
      !confirm(`Cancel order ${order.orderNumber}? The items go back to stock.`)
    )
      return
    setData((d) => ({
      ...d,
      orders: d.orders.map((o) => (o.id === order.id ? { ...o, status: next } : o)),
    }))
    setSelected({ ...order, status: next })
    showToast(
      next === "Cancelled" ? "Order cancelled and stock returned" : "Order marked completed",
      next === "Cancelled" ? "warning" : "success",
    )
  }
  return (
    <>
      <PageHeader
        title="Sales orders"
        subtitle="In-store and storefront orders in one place"
      />
      <div className="card toolbar">
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          <option>Completed</option>
          <option>Pending</option>
          <option>Cancelled</option>
        </select>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Date</th>
              <th>Customer</th>
              <th>Source</th>
              <th>Items</th>
              <th>Total</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="mono">
                  <strong>{o.orderNumber}</strong>
                </td>
                <td>{shortDate(o.date)}</td>
                <td>{o.customer}</td>
                <td>{o.source}</td>
                <td>
                  <div className="thumb-row">
                    {o.items.map((i) => <Thumb key={i.inventoryId} inventoryId={i.inventoryId} />)}
                    <b>{o.items.reduce((s, i) => s + i.quantity, 0)}</b>
                  </div>
                </td>
                <td>
                  <strong>{money(o.total)}</strong>
                </td>
                <td>
                  <StatusBadge status={o.status} />
                  {o.returnStatus && <StatusBadge status={`Return ${o.returnStatus.toLowerCase()}`} />}
                </td>
                <td>
                  <button className="table-link" onClick={() => setSelected(o)}>
                    View details
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!orders.length && (
          <Empty
            title="No orders yet"
            detail="Completed sales and storefront checkouts will appear here."
          />
        )}
      </div>
      {selected && (
        <Modal
          title={`Order ${selected.orderNumber}`}
          onClose={() => setSelected(null)}
        >
          <div className="detail-grid">
            <div>
              <span>Customer</span>
              <strong>{selected.customer}</strong>
            </div>
            <div>
              <span>Status</span>
              <StatusBadge status={selected.status} />
            </div>
            <div>
              <span>Date</span>
              <strong>{shortDate(selected.date)}</strong>
            </div>
            <div>
              <span>Source</span>
              <strong>{selected.source}</strong>
            </div>
          </div>
          {selected.items.map((i) => (
            <div className="receipt-line" key={i.inventoryId}>
              <Thumb inventoryId={i.inventoryId} />
              <span>
                {i.name}
                <small>
                  {i.size} · {i.color} × {i.quantity}
                </small>
              </span>
              <b>{money(i.price * i.quantity)}</b>
            </div>
          ))}
          <div className="receipt-total">
            <span>Order total</span>
            <strong>{money(selected.total)}</strong>
          </div>
          {role === "Sales / Cashier" &&
            selected.source === "Storefront" &&
            selected.status !== "Cancelled" && (
              <DeliveryPanel
                key={selected.id + selected.status + selected.paymentStatus}
                order={selected}
                onSave={(patch) => savePatch(selected, patch)}
              />
            )}
          {selected.returnStatus && (
            <div className="payment-box">
              <h3>Return / refund: {selected.returnStatus}</h3>
              <p className="muted">Reason: {selected.returnReason}</p>
              {role === "Sales / Cashier" && selected.returnStatus === "Requested" && (
                <div className="modal-actions">
                  <Button variant="danger" onClick={() => savePatch(selected, { returnStatus: "Rejected" })}>
                    Reject
                  </Button>
                  <Button
                    onClick={() =>
                      confirm(`Refund ${money(selected.total)}? Send the money first. The items go back to stock.`) &&
                      savePatch(selected, { returnStatus: "Refunded" })
                    }
                  >
                    Approve and refund
                  </Button>
                </div>
              )}
            </div>
          )}
          {role === "Sales / Cashier" && selected.status === "Pending" && (
            <div className="modal-actions">
              <Button variant="danger" onClick={() => changeStatus(selected, "Cancelled")}>
                Cancel order
              </Button>
              <Button onClick={() => changeStatus(selected, "Completed")}>
                Mark completed
              </Button>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}

function Alerts({ data, setData, navigate, showToast }: ScreenProps) {
  const createPO = (alert: Alert) => {
    setData((d) => ({
      ...d,
      alerts: d.alerts.map((a) =>
        a.id === alert.id ? { ...a, read: true } : a,
      ),
    }))
    sessionStorage.setItem("po-inventory-id", alert.inventoryId)
    navigate("purchase-orders")
    showToast("Item added to a new purchase order")
  }
  return (
    <>
      <PageHeader
        title="Low-stock alerts"
        subtitle="Automatically generated when stock reaches its reorder point"
        action={
          <Button
            variant="outline"
            onClick={() =>
              setData((d) => ({
                ...d,
                alerts: d.alerts.map((a) => ({ ...a, read: true })),
              }))
            }
          >
            Mark all as read
          </Button>
        }
      />
      <div className="alert-list">
        {data.alerts.map((a) => {
          const i = data.inventory.find((x) => x.id === a.inventoryId)
          return (
            <div
              className={`card alert-card ${!a.read ? "unread" : ""}`}
              key={a.id}
            >
              <div className="alert-icon">
                <AlertTriangle size={21} />
              </div>
              <Thumb inventoryId={a.inventoryId} />
              <div>
                <strong>{a.message}</strong>
                <p>
                  Current stock: {i?.quantity ?? 0} · Reorder point:{" "}
                  {i?.reorderLevel ?? 0}
                </p>
                <small>{shortDate(a.date)}</small>
              </div>
              <div className="alert-actions">
                <Button
                  variant="outline"
                  onClick={() =>
                    setData((d) => ({
                      ...d,
                      alerts: d.alerts.map((x) =>
                        x.id === a.id ? { ...x, read: true } : x,
                      ),
                    }))
                  }
                >
                  Dismiss
                </Button>
                <Button onClick={() => createPO(a)}>
                  Create purchase order
                </Button>
              </div>
            </div>
          )
        })}
        {!data.alerts.length && (
          <div className="card">
            <Empty
              title="No low-stock alerts"
              detail="Your inventory is above reorder levels."
            />
          </div>
        )}
      </div>
    </>
  )
}

// "Mar 26" -> "Apr 26", "Dec 26" -> "Jan 27"
function nextMonth(label = "") {
  const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")
  const [month, year] = label.split(" ")
  const i = months.indexOf(month)
  if (i < 0) return "Next month"
  return `${months[(i + 1) % 12]} ${i === 11 ? Number(year) + 1 : year}`
}

function Forecasts({ data, setData, showToast }: ScreenProps) {
  const [productId, setProductId] = useState(data.products[0]?.id || "")
  const variations = data.inventory.filter((i) => i.productId === productId)
  const [inventoryId, setInventoryId] = useState(variations[0]?.id || "")
  const [season, setSeason] = useState("")
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<Forecast | null>(null)
  useEffect(() => {
    const first = data.inventory.find((i) => i.productId === productId)
    if (first) setInventoryId(first.id)
  }, [productId, data.inventory])
  const history = data.salesHistory.filter((h) => h.productId === productId)
  const generate = () => {
    setLoading(true)
    setResult(null)
    window.setTimeout(() => {
      const last = history.slice(-3)
      const predicted = Math.round(
        last.reduce((s, h) => s + h.quantity, 0) / Math.max(1, last.length),
      )
      const stock =
        data.inventory.find((i) => i.id === inventoryId)?.quantity || 0
      setResult({
        id: uid("fc"),
        productId,
        inventoryId,
        period: "Next 30 days",
        predicted,
        currentStock: stock,
        createdAt: new Date().toISOString(),
      })
      setLoading(false)
    }, 700)
  }
  const save = () => {
    if (!result) return
    setData((d) => ({
      ...d,
      forecasts: [
        result,
        ...d.forecasts.filter(
          (f) =>
            !(
              f.productId === result.productId &&
              f.inventoryId === result.inventoryId
            ),
        ),
      ],
    }))
    showToast("Forecast saved to recommendations")
  }
  const chart = history.map((h) => ({
    period: h.month,
    historical: h.quantity,
    forecast: undefined as number | undefined,
  }))
  if (result) {
    chart[chart.length - 1].forecast = chart[chart.length - 1].historical
    chart.push({
      period: nextMonth(history[history.length - 1]?.month),
      historical: undefined as unknown as number,
      forecast: result.predicted,
    })
  }
  return (
    <>
      <PageHeader
        title="Demand forecasting"
        subtitle="Generate a 3-month moving average from historical sales"
      />
      <section className="card forecast-controls">
        <div className="form-grid">
          <Field label="Product">
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Size & color">
            <select
              value={inventoryId}
              onChange={(e) => setInventoryId(e.target.value)}
            >
              {variations.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.size} · {i.color}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Season">
            <select value={season} onChange={(e) => setSeason(e.target.value)}>
              <option value="">Current / all sales</option>
              {seasons.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
        <Button onClick={generate} disabled={loading}>
          {loading ? (
            <>
              <RefreshCcw className="spin" size={17} />
              Analyzing history…
            </>
          ) : (
            <>
              <TrendingUp size={17} />
              Generate forecast
            </>
          )}
        </Button>
      </section>
      <section className="card chart-card">
        <CardHead
          title="Historical demand & projection"
          subtitle={season ? `${season} planning view` : "Monthly units sold"}
        />
        <ResponsiveContainer width="100%" height={330}>
          <LineChart data={chart}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="period" tick={{ fontSize: 11 }} />
            <YAxis />
            <Tooltip />
            <Legend />
            <Line
              type="monotone"
              dataKey="historical"
              name="Historical sales"
              stroke="#0f7b3e"
              strokeWidth={3}
              dot={false}
            />
            <Line
              type="monotone"
              dataKey="forecast"
              name="Forecast"
              stroke="#1b2bc4"
              strokeWidth={3}
              strokeDasharray="7 5"
            />
          </LineChart>
        </ResponsiveContainer>
      </section>
      {result && (
        <section className="card result-card">
          <CardHead
            title="Forecast result"
            action={<Button onClick={save}>Save forecast</Button>}
          />
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Variation</th>
                <th>Period</th>
                <th>Predicted qty</th>
                <th>Current stock</th>
                <th>Gap</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <strong>
                    <Thumb productId={result.productId} />{" "}
                    <ProductName data={data} productId={result.productId} />
                  </strong>
                </td>
                <td>
                  {
                    data.inventory.find((i) => i.id === result.inventoryId)
                      ?.size
                  }{" "}
                  ·{" "}
                  {
                    data.inventory.find((i) => i.id === result.inventoryId)
                      ?.color
                  }
                </td>
                <td>{result.period}</td>
                <td>
                  <strong>{result.predicted}</strong>
                </td>
                <td>{result.currentStock}</td>
                <td>
                  <StatusBadge
                    status={
                      result.currentStock - result.predicted < 0
                        ? `Shortage ${Math.abs(result.currentStock - result.predicted)}`
                        : `Surplus ${result.currentStock - result.predicted}`
                    }
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </section>
      )}
      <section className="card table-wrap">
        <CardHead
          title="Saved forecasts"
          subtitle="Available to procurement recommendations"
        />
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Period</th>
              <th>Predicted</th>
              <th>Stock at forecast</th>
              <th>Gap</th>
              <th>Created</th>
            </tr>
          </thead>
          <tbody>
            {data.forecasts.map((f) => (
              <tr key={f.id}>
                <td>
                  <Thumb productId={f.productId} />{" "}
                  <ProductName data={data} productId={f.productId} />
                </td>
                <td>{f.period}</td>
                <td>{f.predicted}</td>
                <td>{f.currentStock}</td>
                <td>{f.currentStock - f.predicted}</td>
                <td>{shortDate(f.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.forecasts.length && (
          <Empty
            title="No saved forecasts"
            detail="Generate and save a forecast to build your planning history."
          />
        )}
      </section>
    </>
  )
}

function getRecommendations(data: AppData) {
  return data.inventory
    .map((item) => {
      const history = data.salesHistory
        .filter((h) => h.productId === item.productId)
        .slice(-3)
      const saved = data.forecasts.find((f) => f.inventoryId === item.id)
      const demand =
        saved?.predicted ||
        Math.round(
          history.reduce((s, h) => s + h.quantity, 0) /
            Math.max(1, history.length) /
            Math.max(
              1,
              data.inventory.filter((i) => i.productId === item.productId)
                .length,
            ),
        )
      const buffer = item.reorderLevel
      return {
        item,
        demand,
        buffer,
        recommended: Math.max(0, demand - item.quantity + buffer),
      }
    })
    .filter((r) => r.recommended > 0)
    .sort((a, b) => b.recommended - a.recommended)
}

function Recommendations({ data, navigate }: ScreenProps) {
  const recommendations = getRecommendations(data)
  return (
    <>
      <PageHeader
        title="Procurement recommendations"
        subtitle="Forecast demand − current stock + safety buffer"
      />
      <div className="recommendation-summary">
        <TrendingUp size={24} />
        <div>
          <strong>{recommendations.length} items need replenishment</strong>
          <span>
            Recommendations update automatically when stock or forecasts change.
          </span>
        </div>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Variation</th>
              <th>Forecast demand</th>
              <th>On hand</th>
              <th>Buffer</th>
              <th>Recommended order</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {recommendations.map((r) => (
              <tr key={r.item.id}>
                <td>
                  <strong>
                    <Thumb productId={r.item.productId} />{" "}
                    <ProductName data={data} productId={r.item.productId} />
                  </strong>
                </td>
                <td>
                  {r.item.size} · {r.item.color}
                </td>
                <td>{r.demand}</td>
                <td>{r.item.quantity}</td>
                <td>{r.buffer}</td>
                <td>
                  <strong className="primary-text">{r.recommended}</strong>
                </td>
                <td>
                  <Button
                    variant="outline"
                    onClick={() => {
                      sessionStorage.setItem("po-inventory-id", r.item.id)
                      navigate("purchase-orders")
                    }}
                  >
                    Create PO
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!recommendations.length && (
          <Empty
            title="No purchasing recommended"
            detail="Current stock covers forecast demand and buffer."
          />
        )}
      </div>
    </>
  )
}

function PurchaseOrders({
  data,
  setData,
  showToast,
  updateStock,
  role,
}: ScreenProps) {
  const [creating, setCreating] = useState(false)
  const [revising, setRevising] = useState<PurchaseOrder | null>(null)
  const [selected, setSelected] = useState<PurchaseOrder | null>(null)
  const [filter, setFilter] = useState("")
  useEffect(() => {
    if (sessionStorage.getItem("po-inventory-id")) setCreating(true)
  }, [])
  const setStatus = (po: PurchaseOrder, status: PurchaseOrder["status"]) => {
    if (status === "Rejected") {
      const reason = prompt("Enter a reason for rejecting this purchase order:")
      if (!reason) return
      setData((d) => ({
        ...d,
        purchaseOrders: d.purchaseOrders.map((p) =>
          p.id === po.id ? { ...p, status, rejectionReason: reason } : p,
        ),
      }))
      showToast("Purchase order rejected", "warning")
      return
    }
    if (status === "Received") {
      setData((d) => ({
        ...d,
        purchaseOrders: d.purchaseOrders.map((p) =>
          p.id === po.id
            ? { ...p, status, receivedAt: new Date().toISOString() }
            : p,
        ),
      }))
      showToast("Purchase order received; inventory updated")
      return
    }
    setData((d) => ({
      ...d,
      purchaseOrders: d.purchaseOrders.map((p) =>
        p.id === po.id
          ? {
              ...p,
              status,
              ...(status === "Pending Approval" ? { rejectionReason: undefined } : {}),
              ...(status === "Approved"
                ? { approvedAt: new Date().toISOString() }
                : {}),
              ...(status === "Sent"
                ? { sentAt: new Date().toISOString() }
                : {}),
            }
          : p,
      ),
    }))
    showToast(`Purchase order ${status.toLowerCase()}`)
  }
  const orders = data.purchaseOrders.filter(
    (p) => !filter || p.status === filter,
  )
  return (
    <>
      <PageHeader
        title="Purchase orders"
        subtitle="Create, approve, send, and receive supplier orders"
        action={
          <Button onClick={() => setCreating(true)}>
            <Plus size={17} />
            Create PO
          </Button>
        }
      />
      <div className="card toolbar">
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All statuses</option>
          {[
            "Draft",
            "Pending Approval",
            "Approved",
            "Sent",
            "Received",
            "Rejected",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="po-grid">
        {orders.map((po) => {
          const supplier = data.suppliers.find((s) => s.id === po.supplierId)
          return (
            <div className="card po-card" key={po.id}>
              <div className="po-top">
                <div>
                  <span className="mono">{po.poNumber}</span>
                  <h3>{supplier?.name}</h3>
                </div>
                <StatusBadge status={po.status} />
              </div>
              <div className="thumb-row">
                {po.items.map((i) => <Thumb key={i.inventoryId} inventoryId={i.inventoryId} />)}
              </div>
              <div className="po-metrics">
                <div>
                  <span>Created</span>
                  <strong>{shortDate(po.createdAt)}</strong>
                </div>
                <div>
                  <span>Items</span>
                  <strong>
                    {po.items.reduce((s, i) => s + i.quantity, 0)}
                  </strong>
                </div>
                <div>
                  <span>Total</span>
                  <strong>
                    {money(
                      po.items.reduce((s, i) => s + i.quantity * i.unitCost, 0),
                    )}
                  </strong>
                </div>
              </div>
              {po.rejectionReason && (
                <div className="rejection">
                  <strong>Rejected:</strong> {po.rejectionReason}
                </div>
              )}
              <div className="po-actions">
                <Button variant="ghost" onClick={() => setSelected(po)}>
                  View details
                </Button>
                {po.status === "Rejected" && role === "Procurement Officer" && (
                  <Button onClick={() => setRevising(po)}>Revise</Button>
                )}
                {po.status === "Draft" && (
                  <Button onClick={() => setStatus(po, "Pending Approval")}>
                    Submit for approval
                  </Button>
                )}
                {po.status === "Pending Approval" && role === "Manager" && (
                  <>
                    <Button
                      variant="danger"
                      onClick={() => setStatus(po, "Rejected")}
                    >
                      Reject
                    </Button>
                    <Button onClick={() => setStatus(po, "Approved")}>
                      Approve
                    </Button>
                  </>
                )}
                {po.status === "Approved" && role === "Procurement Officer" && (
                  <Button onClick={() => setStatus(po, "Sent")}>
                    Mark as sent
                  </Button>
                )}
                {po.status === "Sent" && role === "Inventory Staff" && (
                  <Button onClick={() => setStatus(po, "Received")}>
                    Mark received
                  </Button>
                )}
              </div>
            </div>
          )
        })}
        {!orders.length && (
          <div className="card">
            <Empty
              title="No purchase orders"
              detail="Create an order or adjust the status filter."
            />
          </div>
        )}
      </div>
      {creating && (
        <POModal
          data={data}
          onClose={() => {
            setCreating(false)
            sessionStorage.removeItem("po-inventory-id")
          }}
          onSave={(po) => {
            setData((d) => ({
              ...d,
              purchaseOrders: [po, ...d.purchaseOrders],
            }))
            setCreating(false)
            sessionStorage.removeItem("po-inventory-id")
            showToast("Purchase order created")
          }}
        />
      )}
      {revising && (
        <POModal
          data={data}
          existing={revising}
          onClose={() => setRevising(null)}
          onSave={(po) => {
            setData((d) => ({
              ...d,
              purchaseOrders: d.purchaseOrders.map((p) => (p.id === po.id ? po : p)),
            }))
            setRevising(null)
            showToast("Purchase order revised")
          }}
        />
      )}
      {selected && (
        <Modal title={selected.poNumber} onClose={() => setSelected(null)}>
          <div className="detail-grid">
            <div>
              <span>Supplier</span>
              <strong>
                {data.suppliers.find((s) => s.id === selected.supplierId)?.name}
              </strong>
            </div>
            <div>
              <span>Status</span>
              <StatusBadge status={selected.status} />
            </div>
          </div>
          {selected.items.map((i) => (
            <div className="receipt-line" key={i.inventoryId}>
              <Thumb inventoryId={i.inventoryId} />
              <span>
                {i.name}
                <small>
                  {i.size} · {i.color} × {i.quantity}
                </small>
              </span>
              <b>{money(i.unitCost * i.quantity)}</b>
            </div>
          ))}
          <div className="receipt-total">
            <span>Total</span>
            <strong>
              {money(
                selected.items.reduce((s, i) => s + i.quantity * i.unitCost, 0),
              )}
            </strong>
          </div>
        </Modal>
      )}
    </>
  )
}

function POModal({
  data,
  existing,
  onClose,
  onSave,
}: {
  data: AppData
  existing?: PurchaseOrder
  onClose: () => void
  onSave: (po: PurchaseOrder) => void
}) {
  const recommendedId = sessionStorage.getItem("po-inventory-id")
  const [supplierId, setSupplierId] = useState(existing?.supplierId || data.suppliers[0]?.id || "")
  const [inventoryId, setInventoryId] = useState(
    recommendedId || existing?.items[0]?.inventoryId || data.inventory[0]?.id || "",
  )
  const rec = getRecommendations(data).find((r) => r.item.id === inventoryId)
  const [qty, setQty] = useState(String(rec?.recommended || 10))
  const [cost, setCost] = useState("20")
  const [items, setItems] = useState<POItem[]>(existing?.items || [])
  const [error, setError] = useState("")
  const add = () => {
    const inv = data.inventory.find((i) => i.id === inventoryId)!
    const product = data.products.find((p) => p.id === inv.productId)!
    if (Number(qty) <= 0 || Number(cost) <= 0)
      return setError("Quantity and cost must be greater than zero.")
    setItems((list) => [
      ...list.filter((i) => i.inventoryId !== inventoryId),
      {
        inventoryId,
        name: product.name,
        size: inv.size,
        color: inv.color,
        quantity: Number(qty),
        unitCost: Number(cost),
      },
    ])
    setError("")
  }
  const submit = (status: "Draft" | "Pending Approval") => {
    if (!supplierId) return setError("Choose a supplier.")
    if (!items.length) return setError("Add at least one item to the order.")
    if (existing) {
      // a saved draft keeps the rejection reason; resubmitting clears it
      onSave({
        ...existing,
        supplierId,
        items,
        status,
        rejectionReason: status === "Draft" ? existing.rejectionReason : undefined,
      })
      return
    }
    onSave({
      id: uid("po"),
      poNumber: `PO-${new Date().getFullYear()}-${String(data.purchaseOrders.length + 1).padStart(3, "0")}`,
      supplierId,
      items,
      status,
      createdAt: new Date().toISOString(),
    })
  }
  return (
    <Modal title={existing ? `Revise ${existing.poNumber}` : "Create purchase order"} wide onClose={onClose}>
      <div className="form-grid">
        <Field label="Supplier">
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
          >
            {data.suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.leadTime} day lead time
              </option>
            ))}
          </select>
        </Field>
        <Field label="Product variation">
          <select
            value={inventoryId}
            onChange={(e) => {
              setInventoryId(e.target.value)
              const found = getRecommendations(data).find(
                (r) => r.item.id === e.target.value,
              )
              if (found) setQty(String(found.recommended))
            }}
          >
            {data.inventory.map((i) => (
              <option key={i.id} value={i.id}>
                {data.products.find((p) => p.id === i.productId)?.name} —{" "}
                {i.size}, {i.color}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity">
          <input
            type="number"
            min="1"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
          />
        </Field>
        <Field label="Unit cost">
          <input
            type="number"
            min=".01"
            step=".01"
            value={cost}
            onChange={(e) => setCost(e.target.value)}
          />
        </Field>
      </div>
      {error && (
        <div className="form-error">
          <AlertTriangle size={16} />
          {error}
        </div>
      )}
      <Button variant="outline" onClick={add}>
        <Plus size={16} />
        Add item
      </Button>
      <div className="po-item-list">
        {items.map((i) => (
          <div className="cart-line" key={i.inventoryId}>
            <Thumb inventoryId={i.inventoryId} />
            <span>
              <strong>{i.name}</strong>
              <small>
                {i.size} · {i.color} · {i.quantity} units
              </small>
            </span>
            <b>{money(i.quantity * i.unitCost)}</b>
            <button
              onClick={() =>
                setItems((x) =>
                  x.filter((v) => v.inventoryId !== i.inventoryId),
                )
              }
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
      <div className="modal-actions">
        <Button variant="outline" onClick={() => submit("Draft")}>
          Save draft
        </Button>
        <Button onClick={() => submit("Pending Approval")}>
          Submit for approval
        </Button>
      </div>
    </Modal>
  )
}

function Suppliers({ data, setData, showToast }: ScreenProps) {
  const [editing, setEditing] = useState<Supplier | "new" | null>(null)
  const performance = (supplier: Supplier) => {
    const received = data.purchaseOrders.filter(
      (p) => p.supplierId === supplier.id && p.receivedAt && p.sentAt,
    )
    if (!received.length) return { days: "—", score: "No deliveries" }
    const days =
      received.reduce(
        (s, p) =>
          s +
          (new Date(p.receivedAt!).getTime() - new Date(p.sentAt!).getTime()) /
            86400000,
        0,
      ) / received.length
    return {
      days: `${days.toFixed(1)} days`,
      score: days <= supplier.leadTime ? "On time" : "Delayed",
    }
  }
  const remove = (s: Supplier) => {
    if (!confirm(`Delete ${s.name}?`)) return
    if (data.purchaseOrders.some((p) => p.supplierId === s.id))
      return showToast(
        "Supplier has linked purchase orders and cannot be deleted",
        "error",
      )
    setData((d) => ({
      ...d,
      suppliers: d.suppliers.filter((x) => x.id !== s.id),
    }))
    showToast("Supplier deleted")
  }
  return (
    <>
      <PageHeader
        title="Suppliers"
        subtitle="Supplier contacts, lead times, and delivery performance"
        action={
          <Button onClick={() => setEditing("new")}>
            <Plus size={17} />
            Add supplier
          </Button>
        }
      />
      <div className="supplier-grid">
        {data.suppliers.map((s) => {
          const perf = performance(s)
          return (
            <div className="card supplier-card" key={s.id}>
              <div className="supplier-head">
                <div className="supplier-logo">
                  {s.name
                    .split(" ")
                    .map((x) => x[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <div>
                  <h3>{s.name}</h3>
                  <p>{s.contact}</p>
                </div>
                <div className="row-actions">
                  <button onClick={() => setEditing(s)}>
                    <Pencil size={16} />
                  </button>
                  <button onClick={() => remove(s)} className="danger-icon">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <div className="supplier-details">
                <span>
                  Email<strong>{s.email}</strong>
                </span>
                <span>
                  Agreed lead time<strong>{s.leadTime} days</strong>
                </span>
                <span>
                  Actual delivery<strong>{perf.days}</strong>
                </span>
                <span>
                  Performance
                  <StatusBadge status={perf.score} />
                </span>
              </div>
            </div>
          )
        })}
      </div>
      {editing && (
        <SupplierModal
          supplier={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(supplier) => {
            setData((d) => ({
              ...d,
              suppliers:
                editing === "new"
                  ? [...d.suppliers, supplier]
                  : d.suppliers.map((s) =>
                      s.id === supplier.id ? supplier : s,
                    ),
            }))
            setEditing(null)
            showToast(editing === "new" ? "Supplier added" : "Supplier updated")
          }}
        />
      )}
    </>
  )
}

function SupplierModal({
  supplier,
  onClose,
  onSave,
}: {
  supplier: Supplier | null
  onClose: () => void
  onSave: (s: Supplier) => void
}) {
  const [form, setForm] = useState({
    name: supplier?.name || "",
    contact: supplier?.contact || "",
    email: supplier?.email || "",
    leadTime: String(supplier?.leadTime || 7),
  })
  const [error, setError] = useState("")
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !form.name ||
      !form.contact ||
      !form.email.includes("@") ||
      Number(form.leadTime) <= 0
    )
      return setError(
        "Complete every field and enter a valid email and lead time.",
      )
    onSave({
      id: supplier?.id || uid("supplier"),
      ...form,
      leadTime: Number(form.leadTime),
    })
  }
  return (
    <Modal
      title={supplier ? "Edit supplier" : "Add supplier"}
      onClose={onClose}
    >
      <form onSubmit={submit}>
        <Field label="Company name">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Contact person">
          <input
            value={form.contact}
            onChange={(e) => setForm({ ...form, contact: e.target.value })}
          />
        </Field>
        <Field label="Email">
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
        </Field>
        <Field label="Lead time (days)">
          <input
            type="number"
            min="1"
            value={form.leadTime}
            onChange={(e) => setForm({ ...form, leadTime: e.target.value })}
          />
        </Field>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save supplier</Button>
        </div>
      </form>
    </Modal>
  )
}

function Reports({ data, showToast }: ScreenProps) {
  const [type, setType] = useState("Current inventory")
  const [from, setFrom] = useState("2025-01-01")
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10))
  const rows = useMemo(
    () => reportRows(type, data, from, to),
    [type, data, from, to],
  )
  const exportCsv = () => {
    if (!rows.length) return showToast("No data to export", "warning")
    const csv = [
      Object.keys(rows[0]).join(","),
      ...rows.map((r) =>
        Object.values(r)
          .map((v) => `"${String(v).replaceAll('"', '""')}"`)
          .join(","),
      ),
    ].join("\n")
    const a = document.createElement("a")
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }))
    a.download = `${type.toLowerCase().replaceAll(" ", "-")}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
    showToast("CSV report exported")
  }
  const headers = rows[0] ? Object.keys(rows[0]) : []
  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Operational insights ready to review or export"
        action={
          <Button onClick={exportCsv}>
            <ArrowDownToLine size={17} />
            Export CSV
          </Button>
        }
      />
      <section className="card toolbar report-toolbar">
        <Field label="Report type">
          <select value={type} onChange={(e) => setType(e.target.value)}>
            {[
              "Current inventory",
              "Low-stock",
              "Inventory valuation",
              "Fast / slow-moving",
              "Sales trend",
              "Demand forecast",
              "Pending POs",
              "Supplier performance",
            ].map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </Field>
        <Field label="From">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </Field>
        <Field label="To">
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </Field>
      </section>
      <div className="report-title">
        <div>
          <p className="eyebrow">Generated report</p>
          <h2>{type}</h2>
        </div>
        <span>
          {rows.length} records · {shortDate(from)} – {shortDate(to)}
        </span>
      </div>
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              {headers.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr key={idx}>
                {headers.map((h) => (
                  <td key={h}>{h === "Product" ? <div className="user-cell"><Thumb name={String(row[h])} />{row[h]}</div> : row[h]}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <Empty
            title="No report data"
            detail="Try changing the report or date range."
          />
        )}
      </div>
    </>
  )
}

function reportRows(
  type: string,
  data: AppData,
  from: string,
  to: string,
): Record<string, string | number>[] {
  const product = (id: string) =>
    data.products.find((p) => p.id === id)?.name || "Unknown"
  if (type === "Inventory valuation")
    return data.inventory.map((i) => {
      const price = data.products.find((p) => p.id === i.productId)?.price || 0
      return { Product: product(i.productId), Size: i.size, Color: i.color, Units: i.quantity, "Unit price": price, "Retail value": price * i.quantity }
    })
  if (type === "Current inventory" || type === "Low-stock")
    return data.inventory
      .filter((i) => type !== "Low-stock" || i.quantity <= i.reorderLevel)
      .map((i) => ({
        Product: product(i.productId),
        Size: i.size,
        Color: i.color,
        Quantity: i.quantity,
        "Reorder level": i.reorderLevel,
        Status: stockStatus(i),
      }))
  if (type === "Fast / slow-moving")
    return data.products
      .map((p) => ({
        Product: p.name,
        Category: p.category,
        For: audienceLabel(p.audience),
        "12-month units": data.salesHistory
          .filter((h) => h.productId === p.id)
          .reduce((s, h) => s + h.quantity, 0),
      }))
      .sort((a, b) => Number(b["12-month units"]) - Number(a["12-month units"]))
  if (type === "Sales trend")
    return data.orders
      .filter((o) => o.date.slice(0, 10) >= from && o.date.slice(0, 10) <= to)
      .map((o) => ({
        Order: o.orderNumber,
        Date: o.date.slice(0, 10),
        Customer: o.customer,
        Source: o.source,
        Total: money(o.total),
        Status: o.status,
      }))
  if (type === "Demand forecast")
    return data.forecasts.map((f) => ({
      Product: product(f.productId),
      Period: f.period,
      Predicted: f.predicted,
      Stock: f.currentStock,
      Gap: f.currentStock - f.predicted,
    }))
  if (type === "Pending POs")
    return data.purchaseOrders
      .filter((p) => !["Received", "Rejected"].includes(p.status))
      .map((p) => ({
        "PO number": p.poNumber,
        Supplier: data.suppliers.find((s) => s.id === p.supplierId)?.name || "",
        Status: p.status,
        Units: p.items.reduce((s, i) => s + i.quantity, 0),
        Total: money(p.items.reduce((s, i) => s + i.quantity * i.unitCost, 0)),
      }))
  return data.suppliers.map((s) => {
    const received = data.purchaseOrders.filter(
      (p) => p.supplierId === s.id && p.receivedAt && p.sentAt,
    )
    const avg = received.length
      ? received.reduce(
          (sum, p) =>
            sum +
            (new Date(p.receivedAt!).getTime() -
              new Date(p.sentAt!).getTime()) /
              86400000,
          0,
        ) / received.length
      : 0
    return {
      Supplier: s.name,
      "Lead time": `${s.leadTime} days`,
      Deliveries: received.length,
      "Actual avg": received.length ? `${avg.toFixed(1)} days` : "No data",
      Performance: !received.length
        ? "No data"
        : avg <= s.leadTime
          ? "On time"
          : "Delayed",
    }
  })
}

function UsersPage({ data, setData, showToast, currentUser }: ScreenProps) {
  const [viewing, setViewing] = useState<User | null>(null)
  const [logs, setLogs] = useState<AuditRow[]>([])
  useEffect(() => {
    api.sessionLogs().then(setLogs).catch(() => undefined)
  }, [])
  const lastIn = (id: string) => {
    const row = logs.find((r) => r.entity_id === id && r.action === "Signed in")
    return row ? dateTime(row.created_at) : "—"
  }
  const [editing, setEditing] = useState<User | "new" | null>(null)
  const toggle = (user: User) => {
    if (user.id === currentUser.id)
      return showToast("You cannot deactivate your own account", "error")
    setData((d) => ({
      ...d,
      users: d.users.map((u) =>
        u.id === user.id ? { ...u, active: !u.active } : u,
      ),
    }))
    showToast(`User ${user.active ? "deactivated" : "activated"}`)
  }
  return (
    <>
      <PageHeader
        title="User management"
        subtitle="Control access and assign operational roles"
        action={
          <Button onClick={() => setEditing("new")}>
            <Plus size={17} />
            Add user
          </Button>
        }
      />
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>User</th>
              <th>Username</th>
              <th>Role</th>
              <th>Status</th>
              <th>Last time in</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id}>
                <td>
                  <div className="user-cell">
                    <div className="avatar">
                      {u.name
                        .split(" ")
                        .map((n) => n[0])
                        .join("")}
                    </div>
                    <span>
                      <strong>{u.name}</strong>
                      <small style={{ display: "block", color: "var(--muted)" }}>
                        {u.email || "No email"}
                      </small>
                    </span>
                  </div>
                </td>
                <td className="mono">{u.username}</td>
                <td>{u.role}</td>
                <td>
                  <StatusBadge status={u.active ? "Active" : "Inactive"} />
                </td>
                <td>{lastIn(u.id)}</td>
                <td>
                  <div className="user-actions">
                    <button onClick={() => setViewing(u)}>Profile</button>
                    <button onClick={() => setEditing(u)}>Edit</button>
                    <button
                      className={u.active ? "deactivate" : ""}
                      onClick={() => toggle(u)}
                    >
                      {u.active ? "Deactivate" : "Activate"}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {viewing && <ProfileView person={viewing} showTimes onClose={() => setViewing(null)} />}
      {editing && (
        <UserModal
          user={editing === "new" ? null : editing}
          users={data.users}
          onClose={() => setEditing(null)}
          onSave={(user) => {
            setData((d) => ({
              ...d,
              users:
                editing === "new"
                  ? [...d.users, user]
                  : d.users.map((u) => (u.id === user.id ? user : u)),
            }))
            setEditing(null)
            showToast(editing === "new" ? "User created" : "User updated")
          }}
        />
      )}
    </>
  )
}

function UserModal({
  user,
  users,
  onClose,
  onSave,
}: {
  user: User | null
  users: User[]
  onClose: () => void
  onSave: (u: User) => void
}) {
  const [form, setForm] = useState({
    name: user?.name || "",
    password: "",
    email: user?.email || "",
    role: user?.role || "Inventory Staff" as Role,
  })
  const [error, setError] = useState("")
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const email = form.email.trim().toLowerCase()
    if (!form.name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
      return setError("Enter the person's name and a valid email address.")
    if ((!user && form.password.length < 6) || (form.password && form.password.length < 6))
      return setError("The password needs at least 6 characters.")
    if (users.some((u) => (u.email || "").toLowerCase() === email && u.id !== user?.id))
      return setError("That email is already used by another staff member.")
    onSave({
      id: user?.id || uid("user"),
      active: user?.active ?? true,
      ...form,
      email,
      username: email,
    })
  }
  return (
    <Modal title={user ? "Edit user" : "Add user"} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Full name">
          <input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Email (their sign-in and where codes are sent)">
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="name@gmail.com"
          />
        </Field>
        <Field label="Password">
          <input
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder={user ? "Leave empty to keep the current password" : ""}
          />
        </Field>
        <Field label="Role">
          <select
            value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value as Role })}
          >
            {Object.keys(roleNav).map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Field>
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Save user</Button>
        </div>
      </form>
    </Modal>
  )
}

function SettingsPage({ showToast }: ScreenProps) {
  const [form, setForm] = useState<PayInfo | null>(null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    api.config().then(setForm).catch((e) => setError(e.message))
  }, [])
  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form) return
    setSaving(true)
    setError("")
    try {
      await api.saveConfig(form)
      showToast("Settings saved")
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }
  const text = (label: string, key: "gcashNumber" | "gcashName" | "mayaNumber" | "mayaName" | "bankDetails") => (
    <Field label={label}>
      <input value={form![key]} onChange={(e) => setForm({ ...form!, [key]: e.target.value })} />
    </Field>
  )
  return (
    <>
      <PageHeader title="Settings" subtitle="Shipping rates and payment details" />
      {error && <div className="form-error">{error}</div>}
      {!form ? (
        !error && <p className="muted">Loading…</p>
      ) : (
        <form className="card" style={{ padding: 18 }} onSubmit={save}>
          <div className="form-grid">
            {Object.entries(form.shippingRates).map(([area, rate]) => (
              <Field key={area} label={`Shipping fee: ${area}`}>
                <input type="number" min="0" value={rate}
                  onChange={(e) => setForm({ ...form, shippingRates: { ...form.shippingRates, [area]: Number(e.target.value) } })} />
              </Field>
            ))}
            <Field label="Free shipping over (0 = off)">
              <input type="number" min="0" value={form.freeShippingOver}
                onChange={(e) => setForm({ ...form, freeShippingOver: Number(e.target.value) })} />
            </Field>
            {text("GCash number", "gcashNumber")}
            {text("GCash name", "gcashName")}
            {text("Maya number", "mayaNumber")}
            {text("Maya name", "mayaName")}
            {text("Bank details", "bankDetails")}
          </div>
          <button className="btn btn-primary" type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save settings"}
          </button>
        </form>
      )}
    </>
  )
}

const auditAreas: Record<string, string> = {
  session: "Sign-in",
  users: "Staff accounts",
  profiles: "Accounts & profiles",
  products: "Products",
  categories: "Categories",
  inventory: "Inventory",
  suppliers: "Suppliers",
  purchase_orders: "Purchase orders",
  sales_orders: "Orders",
  settings: "Settings",
}

function auditSummary(row: AuditRow) {
  const c = row.changes
  if (!c || row.entity === "session") return ""
  if (row.action === "Updated") {
    return Object.entries(c)
      .slice(0, 4)
      .map(([field, v]: [string, any]) => {
        if (v && typeof v === "object" && "to" in v) {
          const show = (x: unknown) =>
            x === null || x === undefined || x === "" ? "empty" : String(typeof x === "object" ? JSON.stringify(x) : x).slice(0, 40)
          return `${field.replace(/_/g, " ")}: ${show(v.from)} → ${show(v.to)}`
        }
        return `${field}: ${String(v).slice(0, 40)}`
      })
      .join(" · ")
  }
  return ""
}

function AuditLogs({ showToast }: ScreenProps) {
  const [tab, setTab] = useState<"time" | "all">("time")
  const [rows, setRows] = useState<AuditRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [query, setQuery] = useState("")
  const [action, setAction] = useState("All")
  const [area, setArea] = useState("All")
  const load = async () => {
    setLoading(true)
    setError("")
    try {
      setRows(await api.auditLogs())
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => {
    load()
  }, [])
  const actions = ["All", ...Array.from(new Set(rows.map((r) => r.action)))]
  const areas = ["All", ...Array.from(new Set(rows.map((r) => r.entity)))]
  const shown = rows.filter((r) => {
    if (action !== "All" && r.action !== action) return false
    if (area !== "All" && r.entity !== area) return false
    const q = query.trim().toLowerCase()
    return (
      !q ||
      `${r.actor_name} ${r.actor_role} ${r.action} ${r.detail} ${auditSummary(r)}`.toLowerCase().includes(q)
    )
  })
  return (
    <>
      <PageHeader
        title="Audit logs"
        subtitle="Who signed in and who created, changed or deleted records (latest 500)"
        action={
          tab === "all" ? (
          <Button variant="outline" onClick={() => load().then(() => showToast("Audit logs refreshed"))}>
            <RefreshCcw size={16} /> Refresh
          </Button>
          ) : undefined
        }
      />
      <div className="audit-tabs">
        <Button variant={tab === "time" ? undefined : "outline"} onClick={() => setTab("time")}>Time in / Time out</Button>
        <Button variant={tab === "all" ? undefined : "outline"} onClick={() => setTab("all")}>All activity</Button>
      </div>
      {tab === "time" ? <TimeLog /> : <>
      <div className="card audit-filters">
        <input
          placeholder="Search by person, action or record…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={action} onChange={(e) => setAction(e.target.value)}>
          {actions.map((a) => (
            <option key={a} value={a}>
              {a === "All" ? "All actions" : a}
            </option>
          ))}
        </select>
        <select value={area} onChange={(e) => setArea(e.target.value)}>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a === "All" ? "All areas" : auditAreas[a] || a}
            </option>
          ))}
        </select>
      </div>
      {error && <div className="form-error">{error}</div>}
      <div className="card table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date & time</th>
              <th>Person</th>
              <th>Action</th>
              <th>Area</th>
              <th>Record</th>
              <th>What changed</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id}>
                <td>{new Date(r.created_at).toLocaleString("en-PH")}</td>
                <td>
                  <strong>{r.actor_name || "—"}</strong>
                  <br />
                  <small className="muted">{r.actor_role === "customer" ? "Customer" : r.actor_role}</small>
                </td>
                <td>
                  <span className={`audit-action audit-${r.action.toLowerCase().replace(/\s+/g, "-")}`}>{r.action}</span>
                </td>
                <td>{auditAreas[r.entity] || r.entity}</td>
                <td>
                  {r.entity === "products" && <Thumb productId={r.entity_id} />}
                  {r.entity === "inventory" && <Thumb inventoryId={r.entity_id} />}{" "}
                  {r.detail || "—"}
                </td>
                <td className="audit-changes">{auditSummary(r) || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && !shown.length && (
          <Empty
            title="No activity found"
            detail="Sign-ins and record changes will appear here."
          />
        )}
        {loading && <p className="muted" style={{ padding: 18 }}>Loading…</p>}
      </div>
      </>}
    </>
  )
}

function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle: string
  action?: React.ReactNode
}) {
  return (
    <div className="page-header">
      <div>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  )
}

function Storefront({
  data,
  setData,
  customer,
  showToast,
  toast,
  onCustomerLogout,
  onStaff,
  onProfileSaved,
  onFlush,
}: {
  data: AppData
  setData: ScreenProps["setData"]
  customer: Customer
  showToast: ScreenProps["showToast"]
  toast: { message: string; kind: string } | null
  onCustomerLogout: () => void
  onStaff: () => void
  onProfileSaved: () => void | Promise<void>
  onFlush: () => Promise<unknown>
}) {
  const [category, setCategory] = useState("")
  const [audience, setAudience] = useState("")
  const [search, setSearch] = useState("")
  const [cart, setCart] = useState<SaleItem[]>([])
  const [choices, setChoices] = useState<Record<string, string>>({})
  const [checkout, setCheckout] = useState(false)
  const [cartOpen, setCartOpen] = useState(false)
  const [tracking, setTracking] = useState("")
  const [tracked, setTracked] = useState<Order | null | undefined>(undefined)
  const [accountMenu, setAccountMenu] = useState(false)
  const [view, setView] = useState<"shop" | "profile" | "orders">("shop")
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view])
  const [pay, setPay] = useState<PayInfo>({
    gcashNumber: "",
    gcashName: "",
    bankDetails: "",
    shippingRates: {},
    freeShippingOver: 0,
    mayaNumber: "",
    mayaName: "",
  })
  useEffect(() => {
    api
      .config()
      .then((c) =>
        setPay({
          gcashNumber: c.gcashNumber,
          gcashName: c.gcashName,
          bankDetails: c.bankDetails,
          shippingRates: c.shippingRates,
          freeShippingOver: c.freeShippingOver,
          mayaNumber: c.mayaNumber,
          mayaName: c.mayaName,
        }),
      )
      .catch(() => undefined)
  }, [])

  const [viewing, setViewing] = useState<Product | null>(null)
  const products = data.products.filter(
    (p) =>
      (!category || p.category === category) &&
      // adult unisex items also show under Women and Men
      (!audience || p.audience === audience || (p.audience === "Unisex" && (audience === "Women" || audience === "Men"))) &&
      p.name.toLowerCase().includes(search.toLowerCase()),
  )
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [viewing?.id])
  const add = (product: Product, inventoryId?: string, quantity = 1) => {
    const candidates = data.inventory.filter(
      (i) => i.productId === product.id && i.quantity > 0 && product.sizes.includes(i.size) && product.colors.includes(i.color),
    )
    const selected =
      data.inventory.find((i) => i.id === (inventoryId || choices[product.id])) || candidates[0]
    if (!selected)
      return showToast("This product is currently out of stock", "error")
    const inCart = cart
      .filter((i) => i.inventoryId === selected.id)
      .reduce((s, i) => s + i.quantity, 0)
    if (inCart + quantity > selected.quantity)
      return showToast(
        "No more stock is available for this variation",
        "warning",
      )
    setCart((c) => [
      ...c,
      {
        inventoryId: selected.id,
        productId: product.id,
        name: product.name,
        size: selected.size,
        color: selected.color,
        quantity,
        price: product.price,
      },
    ])
    showToast(`${product.name} added to cart`)
  }
  const complete = (info: CheckoutInfo) => {
    const order: Order = {
      id: uid("order"),
      orderNumber: `WEB-${new Date().getFullYear()}-${Date.now().toString(36).toUpperCase().slice(-6)}`,
      date: new Date().toISOString(),
      customer: info.name,
      email: info.email,
      address:
        info.fulfillment === "Pickup"
          ? `Store pickup · Tel ${info.phone}`
          : `${[
              info.street,
              info.barangay && `Brgy. ${info.barangay}`,
              info.city,
              info.province,
              info.region,
              info.postalCode,
            ]
              .filter(Boolean)
              .join(", ")} · Tel ${info.phone}`,
      source: "Storefront",
      status: "Pending",
      items: cart,
      total: cart.reduce((s, i) => s + i.quantity * i.price, 0),
      fulfillment: info.fulfillment,
      deliveryStatus: "Order placed",
      destLat: info.lat,
      destLng: info.lng,
      paymentMethod: info.paymentMethod,
      paymentStatus: info.paymentProof ? "Pending verification" : "Unpaid",
      paymentProof: info.paymentProof,
      regionCode: info.regionCode || undefined,
      region: info.region || undefined,
      province: info.province || undefined,
      city: info.city || undefined,
      barangay: info.barangay || undefined,
      street: info.street || undefined,
      postalCode: info.postalCode || undefined,
      shippingFee: info.fulfillment === "Pickup" ? 0 : info.shippingFee,
    }
    setData((d) => {
      const inventory = d.inventory.map((inv) => {
        const sold = cart
          .filter((x) => x.inventoryId === inv.id)
          .reduce((s, x) => s + x.quantity, 0)
        return sold ? { ...inv, quantity: inv.quantity - sold } : inv
      })
      const newAlerts = inventory
        .filter(
          (i) =>
            i.quantity <= i.reorderLevel &&
            !d.alerts.some((a) => a.inventoryId === i.id && !a.read),
        )
        .map((i) => ({
          id: uid("alert"),
          inventoryId: i.id,
          message: `${d.products.find((p) => p.id === i.productId)?.name} (${i.size}, ${i.color}) is low on stock`,
          date: new Date().toISOString(),
          read: false,
        }))
      const txns = cart.map((i) => ({
        id: uid("txn"),
        inventoryId: i.inventoryId,
        type: "Sale" as const,
        quantity: i.quantity,
        date: new Date().toISOString(),
        user: "Online Store",
        note: order.orderNumber,
      }))
      return {
        ...d,
        inventory,
        orders: [order, ...d.orders],
        alerts: [...newAlerts, ...d.alerts],
        transactions: [...txns, ...d.transactions],
      }
    })
    setCart([])
    setCheckout(false)
    setView("orders")
    showToast(`Order ${order.orderNumber} placed successfully`)
  }
  return (
    <div className="storefront">
      <header className="store-header">
        <div className="store-brand" role="button" tabIndex={0} onClick={() => { setViewing(null); setView("shop") }}>
          THREADLINE <small>Modern essentials</small>
        </div>
        <nav>
          <button onClick={() => { setCategory(""); setViewing(null); setView("shop") }}>Shop all</button>
          {data.categories.map((c) => (
            <button key={c} onClick={() => { setCategory(c); setViewing(null); setView("shop") }}>
              {c}
            </button>
          ))}
        </nav>
        <div className="store-actions">
          <div className="account-menu-wrap">
            <button
              className="customer-account"
              title={customer.email}
              onClick={() => setAccountMenu((o) => !o)}
            >
              <Avatar name={customer.name} src={customer.avatar} size={28} />
              {customer.name.split(" ")[0]}
              <ChevronDown size={14} />
            </button>
            {accountMenu && (
              <div className="user-menu light">
                <button
                  onClick={() => {
                    setView("profile")
                    setAccountMenu(false)
                  }}
                >
                  <UserRound size={16} /> My profile & settings
                </button>
                <button
                  onClick={() => {
                    setView("orders")
                    setAccountMenu(false)
                  }}
                >
                  <ShoppingBag size={16} /> My orders & tracking
                </button>
              </div>
            )}
          </div>
          <button onClick={onCustomerLogout}>
            <LogOut size={17} />
            Sign out
          </button>
          <button className="store-cart" aria-label="Open cart" onClick={() => setCartOpen(true)}>
            <ShoppingBag size={20} />
            {cart.length > 0 && <b>{cart.length}</b>}
          </button>
        </div>
      </header>
      {view === "shop" && viewing && (
        <ProductDetail
          key={viewing.id}
          product={viewing}
          stock={data.inventory.filter((i) => i.productId === viewing.id)}
          onBack={() => setViewing(null)}
          onAdd={(inventoryId, quantity) => add(viewing, inventoryId, quantity)}
        />
      )}
      {view === "shop" && !viewing && (
      <>
      <section className="store-hero">
        <Backdrop />
        <p>THE NEW SEASON EDIT</p>
        <h1>
          Everyday pieces.
          <br />
          <em>Considered better.</em>
        </h1>
        <span>
          Easy silhouettes and enduring color, built for how you actually live.
        </span>
        <Button
          onClick={() =>
            document
              .getElementById("collection")
              ?.scrollIntoView({ behavior: "smooth" })
          }
        >
          Shop the collection
        </Button>
      </section>
      <section className="store-collection" id="collection">
        <div className="collection-head">
          <div>
            <p className="eyebrow">Curated essentials</p>
            <h2>{category || "The full collection"}</h2>
          </div>
          <div className="store-search">
            <Search size={17} />
            <input
              placeholder="Search the collection…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="category-pills" aria-label="Shop by who it is for">
          <button className={!audience ? "active" : ""} onClick={() => setAudience("")}>
            Everyone
          </button>
          {audiences.map((a) => (
            <button className={audience === a ? "active" : ""} key={a} onClick={() => setAudience(a)}>
              {audienceLabel(a)}
            </button>
          ))}
        </div>
        <div className="category-pills">
          <button
            className={!category ? "active" : ""}
            onClick={() => setCategory("")}
          >
            All
          </button>
          {data.categories.map((c) => (
            <button
              className={category === c ? "active" : ""}
              key={c}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>
        <div className="product-grid">
          {products.map((p, idx) => {
            const inv = data.inventory.filter(
              (i) => i.productId === p.id && i.quantity > 0 && p.sizes.includes(i.size) && p.colors.includes(i.color),
            )
            return (
              <article className="store-product" key={p.id}>
                <div
                  className={`product-art art-${idx % 5}`}
                  role="button"
                  tabIndex={0}
                  title={`View ${p.name}`}
                  onClick={() => setViewing(p)}
                  onKeyDown={(e) => e.key === "Enter" && setViewing(p)}
                >
                  {p.image && (
                    <img className="product-photo" src={p.image} alt={p.name} />
                  )}
                  <span>{p.category}</span>
                  {!p.image && (
                    <b>
                      {p.name
                        .split(" ")
                        .map((w) => w[0])
                        .join("")
                        .slice(0, 2)}
                    </b>
                  )}
                  {idx < 4 && <em>New</em>}
                </div>
                <div className="product-copy">
                  <div>
                    <h3 className="product-link" onClick={() => setViewing(p)}>{p.name}</h3>
                    <strong>{money(p.price)}</strong>
                  </div>
                  <p>{audienceLabel(p.audience)}{p.season && ` · ${p.season} collection`}</p>
                  {inv.length ? (
                    <Button variant="outline" onClick={() => setViewing(p)}>
                      View product
                    </Button>
                  ) : (
                    <StatusBadge status="Out" />
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </section>
      </>
      )}
      {view !== "shop" && (
        <div className="account-page">
          <Button variant="outline" onClick={() => setView("shop")}>← Back to shop</Button>
          {view === "profile" && (
            <section className="card account-card">
              <h2>My profile & settings</h2>
              <ProfileForm
                account={{
                  name: customer.name,
                  login: customer.email,
                  phone: customer.phone,
                  address: customer.address,
                  avatar: customer.avatar,
                }}
                isCustomer
                onSaved={onProfileSaved}
                showToast={showToast}
              />
            </section>
          )}
        </div>
      )}
      {view === "orders" && (
        <>
          <MyOrders orders={data.orders} setData={setData} />
          {!data.orders.length && <Empty title="No orders yet" detail="Your orders will appear here after checkout." />}
      <section className="track-section">
        <div>
          <p className="eyebrow">Already ordered?</p>
          <h2>Track your order</h2>
          <p>Enter your confirmation number to see the latest status.</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setTracked(
              data.orders.find(
                (o) => o.orderNumber.toLowerCase() === tracking.toLowerCase(),
              ) || null,
            )
          }}
        >
          <input
            placeholder="e.g. WEB-2026-0001"
            value={tracking}
            onChange={(e) => setTracking(e.target.value)}
          />
          <Button>Track order</Button>
          {tracked === null && (
            <small className="error">We couldn’t find that order number.</small>
          )}
          {tracked && (
            <div className="tracking-result">
              <Check size={18} />
              <span>
                <strong>{tracked.orderNumber}</strong>
                {tracked.customer} · {tracked.items.length} items
              </span>
              <StatusBadge status={tracked.status} />
            </div>
          )}
        </form>
      </section>
        </>
      )}
      <footer>
        <strong>THREADLINE</strong>
        <span>Thoughtful clothing, responsible operations.</span>
        <button onClick={onStaff}>Staff sign in</button>
      </footer>
      {cart.length > 0 && (
        <div className="floating-cart">
          <div>
            <ShoppingBag size={20} />
            <span>
              <strong>
                {cart.length} item{cart.length !== 1 ? "s" : ""}
              </strong>
              {money(cart.reduce((s, i) => s + i.price * i.quantity, 0))}
            </span>
          </div>
          <Button onClick={() => setCheckout(true)}>Checkout</Button>
        </div>
      )}
      {cartOpen && (
        <Modal title="Your cart" onClose={() => setCartOpen(false)}>
          {cart.map((item, idx) => (
            <div className="cart-line" key={`${item.inventoryId}-${idx}`}>
              <Thumb inventoryId={item.inventoryId} />
              <span>
                {item.name} · {item.size}, {item.color} · {money(item.price * item.quantity)}
              </span>
              <Button variant="ghost" onClick={() => setCart((c) => c.filter((_, i) => i !== idx))}>
                Remove
              </Button>
            </div>
          ))}
          {cart.length ? (
            <Button
              className="full"
              onClick={() => {
                setCartOpen(false)
                setCheckout(true)
              }}
            >
              Checkout · {money(cart.reduce((s, i) => s + i.price * i.quantity, 0))}
            </Button>
          ) : (
            <Empty title="Your cart is empty" detail="Add a product to see it here." />
          )}
        </Modal>
      )}
      {checkout && (
        <CheckoutModal
          cart={cart}
          customer={customer}
          pay={pay}
          onClose={() => setCheckout(false)}
          onComplete={complete}
        />
      )}
      {toast && (
        <div className={`toast toast-${toast.kind}`}>
          <Check size={18} />
          {toast.message}
        </div>
      )}
    </div>
  )
}

/* ---------- photos, profile, map, delivery ---------- */
const DEFAULT_CENTER: [number, number] = [10.7357, 122.9667]
const DELIVERY_STEPS: DeliveryStatus[] = [
  "Order placed",
  "Confirmed",
  "Packed",
  "Out for delivery",
  "Delivered",
]
type PayInfo = {
  gcashNumber: string
  gcashName: string
  bankDetails: string
  shippingRates: Record<string, number>
  freeShippingOver: number
  mayaNumber: string
  mayaName: string
}
type CheckoutInfo = {
  paymentProof?: string
  name: string
  email: string
  phone: string
  fulfillment: "Delivery" | "Pickup"
  lat?: number
  lng?: number
  paymentMethod: PaymentMethod
  regionCode: string
  region: string
  province: string
  city: string
  barangay: string
  street: string
  postalCode: string
  shippingFee: number
}

function Avatar({
  name,
  src,
  size = 34,
}: {
  name: string
  src?: string | null
  size?: number
}) {
  if (src)
    return (
      <img
        className="avatar-img"
        src={src}
        alt={name}
        style={{ width: size, height: size }}
      />
    )
  return (
    <div className="avatar" style={{ width: size, height: size }}>
      {name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .slice(0, 2)}
    </div>
  )
}

function ProofImage({ path }: { path: string }) {
  const url = useSignedUrl(path)
  if (!url) return <p className="muted">Loading proof of payment…</p>
  return (
    <a href={url} target="_blank" rel="noreferrer">
      <img className="proof-thumb" src={url} alt="Payment proof" />
    </a>
  )
}

function ImagePreview({ value, kind }: { value: string; kind: string }) {
  const signed = useSignedUrl(kind === "proof" ? value : null)
  const src = kind === "proof" ? signed : value
  return src ? <img src={src} alt="" /> : <span><Fluent name="camera" size={26} /></span>
}

function ImageUpload({
  kind,
  value,
  onChange,
  round,
  label,
}: {
  kind: "product" | "avatar" | "proof"
  value: string
  onChange: (path: string) => void
  round?: boolean
  label?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const pick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    setBusy(true)
    setError("")
    try {
      const result = await api.upload(kind, file)
      onChange(result.path)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="image-upload">
      <div className={`image-preview ${round ? "round" : ""}`}>
        <ImagePreview value={value} kind={kind} />
      </div>
      <div className="image-upload-actions">
        <label className="file-btn">
          {busy ? "Uploading…" : value ? "Change photo" : label || "Upload photo"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            disabled={busy}
            onChange={pick}
          />
        </label>
        {value && kind !== "proof" && (
          <button type="button" className="link-btn" onClick={() => onChange("")}>
            Remove
          </button>
        )}
        <small>JPG, PNG or WebP · up to 4 MB</small>
        {error && <small className="error">{error}</small>}
      </div>
    </div>
  )
}

/* Real map (OpenStreetMap tiles through Leaflet). Click to place a pin when onPick is given. */
function MapView({
  dest,
  rider,
  focus,
  onPick,
  height = 260,
}: {
  dest?: [number, number] | null
  rider?: [number, number] | null
  focus?: [number, number] | null
  onPick?: (point: [number, number]) => void
  height?: number
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const destMarker = useRef<L.Marker | null>(null)
  const riderMarker = useRef<L.Marker | null>(null)
  const pickRef = useRef(onPick)
  pickRef.current = onPick

  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current).setView(dest || rider || DEFAULT_CENTER, 14)
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "© OpenStreetMap contributors",
    }).addTo(m)
    m.on("click", (e: L.LeafletMouseEvent) =>
      pickRef.current?.([e.latlng.lat, e.latlng.lng]),
    )
    map.current = m
    const fix = window.setTimeout(() => m.invalidateSize(), 200)
    return () => {
      window.clearTimeout(fix)
      m.remove()
      map.current = null
      destMarker.current = null
      riderMarker.current = null
    }
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m) return
    const icon = (emoji: string) =>
      L.divIcon({
        className: "map-pin",
        html: `<span>${emoji}</span>`,
        iconSize: [34, 34],
        iconAnchor: [17, 32],
      })
    const place = (
      ref: React.MutableRefObject<L.Marker | null>,
      point: [number, number] | null | undefined,
      emoji: string,
    ) => {
      if (point) {
        if (ref.current) ref.current.setLatLng(point)
        else ref.current = L.marker(point, { icon: icon(emoji) }).addTo(m)
      } else if (ref.current) {
        ref.current.remove()
        ref.current = null
      }
    }
    place(destMarker, dest, fluentSvg("pin", 32))
    place(riderMarker, rider, fluentSvg("bike", 32))
    const points = [dest, rider].filter(Boolean) as [number, number][]
    if (points.length === 2)
      m.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 16 })
    else if (points.length === 1) m.setView(points[0], Math.max(m.getZoom(), 15))
  }, [dest?.[0], dest?.[1], rider?.[0], rider?.[1]])

  useEffect(() => {
    if (focus && map.current) map.current.setView(focus, 14)
  }, [focus?.[0], focus?.[1]])

  return <div ref={box} className="map-view" style={{ height }} />
}

function ProfileForm({
  account,
  isCustomer,
  onSaved,
  showToast,
}: {
  account: {
    name: string
    login: string
    email?: string | null
    phone?: string
    address?: string
    avatar?: string | null
  }
  isCustomer: boolean
  onSaved: () => void | Promise<void>
  showToast: ScreenProps["showToast"]
}) {
  const [form, setForm] = useState({
    name: account.name,
    phone: account.phone || "",
    address: account.address || "",
    avatar: account.avatar || "",
    oldPassword: "",
    newPassword: "",
    code: "",
  })
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    if (!form.name.trim()) return setError("Enter your name.")
    if (form.newPassword && form.newPassword.length < 6)
      return setError("Use at least 6 characters for the new password.")
    if (form.newPassword && !form.oldPassword)
      return setError("Enter your current password to set a new one.")
    setBusy(true)
    try {
      await api.profile({
        name: form.name.trim(),
        phone: form.phone.trim(),
        address: isCustomer ? form.address.trim() : undefined,
        avatar: form.avatar || null,
        oldPassword: form.oldPassword || undefined,
        newPassword: form.newPassword || undefined,
      })
      await onSaved()
      setForm((f) => ({ ...f, oldPassword: "", newPassword: "", code: "" }))
      showToast("Profile saved")
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="profile-form" onSubmit={submit}>
      <ImageUpload
        kind="avatar"
        round
        value={form.avatar}
        onChange={(path) => setForm({ ...form, avatar: path })}
      />
      <div className="form-grid">
        <Field label="Full name">
          <input
            name="full-name"
            autoComplete="name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </Field>
        <Field label="Email (your sign-in)">
          <input value={account.login} disabled />
        </Field>
        <Field label="Phone number">
          <input
            type="tel"
            name="phone"
            autoComplete="tel"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="09xx xxx xxxx"
          />
        </Field>
      </div>
      {isCustomer && (
        <Field label="Saved delivery address">
          <textarea
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </Field>
      )}
      <h3 className="profile-section">Change password</h3>
      <p className="muted">Leave these empty to keep your current password.</p>
      <div className="form-grid">
        <Field label="Current password">
          <input
            type="password"
            name="current-password-check"
            autoComplete="new-password"
            value={form.oldPassword}
            onChange={(e) => setForm({ ...form, oldPassword: e.target.value })}
          />
        </Field>
        <Field label="New password">
          <input
            type="password"
            name="new-password"
            autoComplete="new-password"
            value={form.newPassword}
            onChange={(e) => setForm({ ...form, newPassword: e.target.value })}
          />
        </Field>
      </div>
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  )
}

function ProfilePage({
  currentUser,
  onSaved,
  showToast,
}: {
  currentUser: User
  onSaved: () => void | Promise<void>
  showToast: ScreenProps["showToast"]
}) {
  return (
    <>
      <PageHeader
        title="My profile & settings"
        subtitle="Your photo, contact details, and password"
      />
      <div className="card profile-card">
        <ProfileForm
          account={{
            name: currentUser.name,
            login: currentUser.email || currentUser.username,
            email: currentUser.email,
            phone: currentUser.phone,
            avatar: currentUser.avatar,
          }}
          isCustomer={false}
          onSaved={onSaved}
          showToast={showToast}
        />
      </div>
    </>
  )
}

/* Staff: manage delivery, rider position, and payment verification for a storefront order */
function DeliveryPanel({
  order,
  onSave,
}: {
  order: Order
  onSave: (patch: Partial<Order>) => void
}) {
  const [status, setStatus] = useState<DeliveryStatus>(
    order.deliveryStatus || "Order placed",
  )
  const [riderName, setRiderName] = useState(order.riderName || "")
  const [riderPhone, setRiderPhone] = useState(order.riderPhone || "")
  const [rider, setRider] = useState<[number, number] | null>(
    order.riderLat != null && order.riderLng != null
      ? [order.riderLat, order.riderLng]
      : null,
  )
  const dest: [number, number] | null =
    order.destLat != null && order.destLng != null
      ? [order.destLat, order.destLng]
      : null
  const isDelivery = order.fulfillment !== "Pickup"
  const useMyLocation = () =>
    navigator.geolocation?.getCurrentPosition((p) =>
      setRider([p.coords.latitude, p.coords.longitude]),
    )
  const save = () => {
    const patch: Partial<Order> = {
      deliveryStatus: status,
      riderName: riderName || undefined,
      riderPhone: riderPhone || undefined,
      riderLat: rider?.[0],
      riderLng: rider?.[1],
    }
    if (status === "Delivered") {
      patch.status = "Completed"
      if (order.paymentMethod === "Cash on delivery")
        patch.paymentStatus = "Paid"
    }
    onSave(patch)
  }
  return (
    <div className="delivery-panel">
      <h3>{isDelivery ? "Delivery" : "Store pickup"}</h3>
      <p className="muted">Ship to: {order.address}</p>
      <p className="muted">
        Amount due: {money(order.total + (order.shippingFee || 0))}
        {order.shippingFee ? ` (incl. ${money(order.shippingFee)} shipping)` : ""}
      </p>
      <div className="form-grid">
        <Field label={isDelivery ? "Delivery status" : "Pickup status"}>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as DeliveryStatus)}
          >
            {DELIVERY_STEPS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        {isDelivery && (
          <>
            <Field label="Rider name">
              <input
                value={riderName}
                onChange={(e) => setRiderName(e.target.value)}
              />
            </Field>
            <Field label="Rider phone">
              <input
                value={riderPhone}
                onChange={(e) => setRiderPhone(e.target.value)}
              />
            </Field>
          </>
        )}
      </div>
      {isDelivery && (
        <>
          <p className="muted">
            <Fluent name="pin" size={14} /> is the customer’s pin. Click the map (or use your location) to
            place the rider <Fluent name="bike" size={14} /> so the customer can follow the delivery.
          </p>
          <MapView dest={dest} rider={rider} onPick={setRider} height={240} />
          <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
            <Button type="button" variant="outline" onClick={useMyLocation}>
              Use my location as rider
            </Button>
            {rider && (
              <Button type="button" variant="outline" onClick={() => setRider(null)}>
                Clear rider pin
              </Button>
            )}
          </div>
        </>
      )}
      <div className="modal-actions" style={{ justifyContent: "flex-end" }}>
        <Button type="button" onClick={save}>
          Save delivery update
        </Button>
      </div>
      {order.paymentMethod && (
        <div className="payment-box">
          <h3>Payment</h3>
          <div className="payment-line">
            <span>{order.paymentMethod}</span>
            <StatusBadge status={order.paymentStatus || "Unpaid"} />
          </div>
          {order.paymentProof && <ProofImage path={order.paymentProof} />}
          {order.paymentMethod !== "Cash on delivery" && !order.paymentProof && (
            <p className="muted">Waiting for the customer to upload proof of payment.</p>
          )}
          {order.paymentStatus !== "Paid" && (
            <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
              <Button type="button" onClick={() => onSave({ paymentStatus: "Paid" })}>
                Confirm payment received
              </Button>
              {order.paymentStatus === "Pending verification" && (
                <Button
                  type="button"
                  variant="danger"
                  onClick={() =>
                    onSave({ paymentStatus: "Unpaid", paymentProof: undefined })
                  }
                >
                  Reject proof
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/* Customer: live tracking card for one order */
function OrderTrack({
  order,
  setData,
}: {
  order: Order
  setData: ScreenProps["setData"]
}) {
  const step = DELIVERY_STEPS.indexOf(order.deliveryStatus || "Order placed")
  const isDelivery = order.fulfillment !== "Pickup"
  const dest: [number, number] | null =
    order.destLat != null && order.destLng != null
      ? [order.destLat, order.destLng]
      : null
  const rider: [number, number] | null =
    order.riderLat != null && order.riderLng != null
      ? [order.riderLat, order.riderLng]
      : null
  const [receiveError, setReceiveError] = useState("")
  const receive = async () => {
    const at = new Date().toISOString()
    setReceiveError("")
    try {
      await api.confirmReceived(order.id, at)
      setData((d) => ({ ...d, orders: d.orders.map((o) => (o.id === order.id ? { ...o, receivedAt: at } : o)) }))
    } catch (err) {
      setReceiveError((err as Error).message)
    }
  }
  const needsProof =
    order.paymentMethod &&
    order.paymentMethod !== "Cash on delivery" &&
    order.paymentStatus !== "Paid"
  return (
    <article className="track-card">
      <header>
        <div>
          <strong>{order.orderNumber}</strong>
          <small>
            {new Date(order.date).toLocaleString()} · {order.items.length} item
            {order.items.length !== 1 ? "s" : ""} · {money(order.total)}
          </small>
        </div>
        <StatusBadge status={order.status} />
      </header>
      {order.status === "Pending" &&
        (order.deliveryStatus || "Order placed") === "Order placed" &&
        (order.paymentStatus || "Unpaid") === "Unpaid" && (
          <Button
            variant="danger"
            onClick={() =>
              confirm(`Cancel order ${order.orderNumber}?`) &&
              setData((d) => ({
                ...d,
                orders: d.orders.map((o) => (o.id === order.id ? { ...o, status: "Cancelled" } : o)),
              }))
            }
          >
            Cancel order
          </Button>
        )}
      {order.status === "Completed" && !order.returnStatus && (
        <Button
          variant="outline"
          onClick={() => {
            const reason = prompt("Why are you returning this order?")?.trim()
            if (reason)
              setData((d) => ({
                ...d,
                orders: d.orders.map((o) => (o.id === order.id ? { ...o, returnStatus: "Requested", returnReason: reason } : o)),
              }))
          }}
        >
          Request return / refund
        </Button>
      )}
      {order.returnStatus && (
        <p className="muted">
          Return / refund: <strong>{order.returnStatus}</strong> · {order.returnReason}
        </p>
      )}
      {order.deliveryStatus === "Delivered" &&
        (order.receivedAt ? (
          <p className="muted">You confirmed receipt on {shortDate(order.receivedAt)}.</p>
        ) : (
          <Button onClick={receive}>Order Received</Button>
        ))}
      {receiveError && <div className="form-error">{receiveError}</div>}
      {order.status !== "Cancelled" && (
        <div className="delivery-steps">
          {DELIVERY_STEPS.map((s, i) => (
            <span key={s} className={i <= step ? "done" : ""}>
              {!isDelivery && s === "Out for delivery"
                ? "Ready for pickup"
                : !isDelivery && s === "Delivered"
                  ? "Picked up"
                  : s}
            </span>
          ))}
        </div>
      )}
      {isDelivery && dest && order.status !== "Cancelled" && (
        <>
          <MapView dest={dest} rider={rider} height={220} />
          <p className="muted">
            <Fluent name="pin" size={14} /> your delivery address
            {rider ? <> · <Fluent name="bike" size={14} /> your rider’s latest position</> : " · rider position appears once your order is on its way"}
            {order.riderName ? ` · Rider: ${order.riderName}` : ""}
            {order.riderPhone ? ` (${order.riderPhone})` : ""}
          </p>
        </>
      )}
      <div className="amount-lines">
        <span>Items {money(order.total)}</span>
        <span>Shipping {order.shippingFee ? money(order.shippingFee) : "Free"}</span>
        <strong>Total {money(order.total + (order.shippingFee || 0))}</strong>
      </div>
      {order.paymentMethod && (
        <div className="payment-line">
          <span>
            Payment: {order.paymentMethod}
            {order.paymentChannel ? ` (${order.paymentChannel})` : ""}
          </span>
          <StatusBadge status={order.paymentStatus || "Unpaid"} />
        </div>
      )}
      {needsProof && (
        <div className="proof-upload">
          <p>
            {order.paymentStatus === "Pending verification"
              ? "Thank you! We are checking your payment."
              : "Send your payment, then upload a screenshot or photo of the receipt."}
          </p>
          <ImageUpload
            kind="proof"
            label="Upload proof of payment"
            value={order.paymentProof || ""}
            onChange={(path) =>
              path &&
              setData((d) => ({
                ...d,
                orders: d.orders.map((o) =>
                  o.id === order.id
                    ? { ...o, paymentProof: path, paymentStatus: "Pending verification" }
                    : o,
                ),
              }))
            }
          />
        </div>
      )}
    </article>
  )
}

function MyOrders({
  orders,
  setData,
}: {
  orders: Order[]
  setData: ScreenProps["setData"]
}) {
  if (!orders.length) return null
  return (
    <section className="my-orders" id="my-orders">
      <div>
        <p className="eyebrow">Your orders</p>
        <h2>Track your deliveries</h2>
      </div>
      <div className="track-list">
        {orders.map((o) => (
          <OrderTrack key={o.id} order={o} setData={setData} />
        ))}
      </div>
    </section>
  )
}

/* ---------- Philippine address (official PSGC data: every region, province, city and barangay) ---------- */
type PsgcItem = { code: string; name: string }
type PhAddress = {
  regionCode: string
  region: string
  province: string
  city: string
  barangay: string
}
const PSGC_BASE = "https://psgc.gitlab.io/api"
const psgcCache = new Map<string, PsgcItem[]>()

async function psgcList(path: string): Promise<PsgcItem[]> {
  const cached = psgcCache.get(path)
  if (cached) return cached
  let res = await fetch(`${PSGC_BASE}/${path}/`).catch(() => null)
  if (!res || !res.ok) res = await fetch(`${PSGC_BASE}/${path}.json`)
  if (!res.ok) throw new Error("Could not load Philippine locations")
  const json = await res.json()
  const list: PsgcItem[] = (Array.isArray(json) ? json : []).map((x: any) => ({
    code: String(x.code),
    name:
      x.regionName && x.name && x.regionName !== x.name
        ? `${x.name} – ${x.regionName}`
        : String(x.name),
  }))
  if (path !== "regions") list.sort((a, b) => a.name.localeCompare(b.name))
  psgcCache.set(path, list)
  return list
}

function islandGroup(regionCode: string) {
  const p = regionCode.slice(0, 2)
  if (p === "13") return "Metro Manila"
  if (["01", "02", "03", "04", "05", "14", "17"].includes(p)) return "Luzon"
  if (["06", "07", "08", "18"].includes(p)) return "Visayas"
  return "Mindanao"
}
function shippingFor(regionCode: string, subtotal: number, pay: PayInfo) {
  if (!regionCode) return 0
  if (pay.freeShippingOver > 0 && subtotal >= pay.freeShippingOver) return 0
  return pay.shippingRates[islandGroup(regionCode)] ?? 0
}

function PhAddressPicker({
  value,
  onChange,
  onCityFocus,
}: {
  value: PhAddress
  onChange: (v: PhAddress) => void
  onCityFocus?: (query: string) => void
}) {
  const [regions, setRegions] = useState<PsgcItem[]>([])
  const [provinces, setProvinces] = useState<PsgcItem[]>([])
  const [cities, setCities] = useState<PsgcItem[]>([])
  const [barangays, setBarangays] = useState<PsgcItem[]>([])
  const [provinceCode, setProvinceCode] = useState("")
  const [cityCode, setCityCode] = useState("")
  const [loading, setLoading] = useState("")
  const [manual, setManual] = useState(false)

  useEffect(() => {
    setLoading("regions")
    psgcList("regions")
      .then(setRegions)
      .catch(() => setManual(true))
      .finally(() => setLoading(""))
  }, [])

  const pickRegion = async (code: string) => {
    const region = regions.find((r) => r.code === code)
    setProvinceCode("")
    setCityCode("")
    setProvinces([])
    setCities([])
    setBarangays([])
    onChange({ regionCode: code, region: region?.name || "", province: "", city: "", barangay: "" })
    if (!code) return
    setLoading("places")
    try {
      const provs = await psgcList(`regions/${code}/provinces`).catch(() => [])
      if (provs.length) {
        setProvinces(provs)
      } else {
        /* Metro Manila has no provinces: go straight to its cities */
        setCities(await psgcList(`regions/${code}/cities-municipalities`))
        onChange({
          regionCode: code,
          region: region?.name || "",
          province: code.startsWith("13") ? "Metro Manila" : region?.name || "",
          city: "",
          barangay: "",
        })
      }
    } catch {
      setManual(true)
    } finally {
      setLoading("")
    }
  }

  const pickProvince = async (code: string) => {
    const province = provinces.find((p) => p.code === code)
    setProvinceCode(code)
    setCityCode("")
    setCities([])
    setBarangays([])
    onChange({ ...value, province: province?.name || "", city: "", barangay: "" })
    if (!code) return
    setLoading("places")
    try {
      setCities(await psgcList(`provinces/${code}/cities-municipalities`))
    } catch {
      setManual(true)
    } finally {
      setLoading("")
    }
  }

  const pickCity = async (code: string) => {
    const city = cities.find((c) => c.code === code)
    setCityCode(code)
    setBarangays([])
    onChange({ ...value, city: city?.name || "", barangay: "" })
    if (!code || !city) return
    onCityFocus?.(`${city.name}, ${value.province || value.region}, Philippines`)
    setLoading("barangays")
    try {
      setBarangays(await psgcList(`cities-municipalities/${code}/barangays`))
    } catch {
      setBarangays([])
    } finally {
      setLoading("")
    }
  }

  if (manual) {
    return (
      <div className="ph-grid">
        <p className="muted" style={{ gridColumn: "1 / -1" }}>
          We couldn’t load the location list (check your internet connection). Type your
          address instead.
        </p>
        {(
          [
            ["region", "Region"],
            ["province", "Province"],
            ["city", "City / Municipality"],
            ["barangay", "Barangay"],
          ] as const
        ).map(([key, label]) => (
          <Field key={key} label={label}>
            <input
              value={value[key]}
              onChange={(e) =>
                onChange({ ...value, regionCode: value.regionCode || "99", [key]: e.target.value })
              }
            />
          </Field>
        ))}
      </div>
    )
  }

  return (
    <div className="ph-grid">
      <Field label="Region">
        <select value={value.regionCode} onChange={(e) => pickRegion(e.target.value)}>
          <option value="">{loading === "regions" ? "Loading…" : "Select region"}</option>
          {regions.map((r) => (
            <option key={r.code} value={r.code}>
              {r.name}
            </option>
          ))}
        </select>
      </Field>
      {provinces.length > 0 && (
        <Field label="Province">
          <select value={provinceCode} onChange={(e) => pickProvince(e.target.value)}>
            <option value="">Select province</option>
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {cities.length > 0 && (
        <Field label="City / Municipality">
          <select value={cityCode} onChange={(e) => pickCity(e.target.value)}>
            <option value="">Select city or municipality</option>
            {cities.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      )}
      {cityCode && (
        <Field label="Barangay">
          {barangays.length > 0 ? (
            <select
              value={value.barangay}
              onChange={(e) => onChange({ ...value, barangay: e.target.value })}
            >
              <option value="">Select barangay</option>
              {barangays.map((b) => (
                <option key={b.code} value={b.name}>
                  {b.name}
                </option>
              ))}
            </select>
          ) : (
            <input
              placeholder={loading === "barangays" ? "Loading…" : "Type your barangay"}
              value={value.barangay}
              onChange={(e) => onChange({ ...value, barangay: e.target.value })}
            />
          )}
        </Field>
      )}
      {loading === "places" && <p className="muted">Loading locations…</p>}
    </div>
  )
}

/* The page for one item: large photo, then size, colour and quantity. */
function ProductDetail({
  product,
  stock,
  onBack,
  onAdd,
}: {
  product: Product
  stock: InventoryItem[]
  onBack: () => void
  onAdd: (inventoryId: string, quantity: number) => void
}) {
  const options = stock.filter((i) => i.quantity > 0 && product.sizes.includes(i.size) && product.colors.includes(i.color))
  const [size, setSize] = useState(options[0]?.size || "")
  const [color, setColor] = useState(options[0]?.color || "")
  const [quantity, setQuantity] = useState(1)
  const picked = options.find((i) => i.size === size && i.color === color)
  const pickSize = (next: string) => {
    setSize(next)
    setQuantity(1)
    if (!options.some((i) => i.size === next && i.color === color))
      setColor(options.find((i) => i.size === next)?.color || "")
  }
  return (
    <section className="product-page">
      <button type="button" className="product-back" onClick={onBack}>← Back to shop</button>
      <div className="product-page-card">
        <div className="product-page-photo">
          {product.image && <img src={product.image} alt={product.name} />}
        </div>
        <div className="product-page-info">
          <p className="eyebrow">{product.category} · {audienceLabel(product.audience)}</p>
          <h2>{product.name}</h2>
          <div className="product-page-price">{money(product.price)}</div>
          <span className="product-page-stock">
            {picked ? `In stock · ${picked.quantity} left` : "Out of stock"}
          </span>
          {product.season && <p className="muted">{product.season} collection</p>}

          <div className="option-head"><span>Size</span><small>{size}</small></div>
          <div className="option-row">
            {product.sizes.map((v) => (
              <button type="button" key={v} className={v === size ? "active" : ""} disabled={!options.some((i) => i.size === v)} onClick={() => pickSize(v)}>
                {v}
              </button>
            ))}
          </div>

          <div className="option-head"><span>Color</span><small>{color}</small></div>
          <div className="option-row">
            {product.colors.map((v) => (
              <button type="button" key={v} className={v === color ? "active" : ""} disabled={!options.some((i) => i.size === size && i.color === v)} onClick={() => { setColor(v); setQuantity(1) }}>
                {v}
              </button>
            ))}
          </div>

          <div className="quantity-row">
            <span>Quantity</span>
            <div>
              <button type="button" aria-label="Less" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)}>−</button>
              <b>{quantity}</b>
              <button type="button" aria-label="More" disabled={!picked || quantity >= picked.quantity} onClick={() => setQuantity(quantity + 1)}>+</button>
            </div>
          </div>

          <button type="button" className="add-to-bag" disabled={!picked} onClick={() => picked && onAdd(picked.id, quantity)}>
            Add to bag
          </button>
        </div>
      </div>
    </section>
  )
}

function CheckoutModal({
  cart,
  customer,
  pay,
  onClose,
  onComplete,
}: {
  cart: SaleItem[]
  customer: Customer
  pay: PayInfo
  onClose: () => void
  onComplete: (c: CheckoutInfo) => void
}) {
  const [form, setForm] = useState({
    name: customer.name,
    email: customer.email,
    phone: customer.phone || "",
    street: customer.address || "",
    postalCode: "",
    fulfillment: "Delivery" as "Delivery" | "Pickup",
    paymentMethod: "Cash on delivery" as PaymentMethod,
  })
  const [addr, setAddr] = useState<PhAddress>({
    regionCode: "",
    region: "",
    province: "",
    city: "",
    barangay: "",
  })
  const [pin, setPin] = useState<[number, number] | null>(null)
  const [focus, setFocus] = useState<[number, number] | null>(null)
  const [error, setError] = useState("")
  const [proof, setProof] = useState("")

  const subtotal = cart.reduce((s, i) => s + i.price * i.quantity, 0)
  const shipping = form.fulfillment === "Pickup" ? 0 : shippingFor(addr.regionCode, subtotal, pay)

  /* Move the map to the chosen city (OpenStreetMap Nominatim, free, light use) */
  const focusCity = (query: string) => {
    fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=ph&q=${encodeURIComponent(query)}`,
    )
      .then((r) => r.json())
      .then((rows) => {
        if (rows?.[0]) setFocus([Number(rows[0].lat), Number(rows[0].lon)])
      })
      .catch(() => undefined)
  }
  const useMyLocation = () =>
    navigator.geolocation?.getCurrentPosition(
      (p) => {
        setPin([p.coords.latitude, p.coords.longitude])
        setFocus([p.coords.latitude, p.coords.longitude])
      },
      () => setError("We couldn’t read your location. Tap the map to place your pin."),
    )

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim() || !form.email.includes("@"))
      return setError("Enter your name and a valid email.")
    if (!form.phone.trim()) return setError("Enter a phone number we can reach you on.")
    if (form.fulfillment === "Delivery") {
      if (!addr.regionCode || !addr.region) return setError("Select your region.")
      if (!addr.province) return setError("Select your province.")
      if (!addr.city) return setError("Select your city or municipality.")
      if (!addr.barangay.trim()) return setError("Select your barangay.")
      if (!form.street.trim()) return setError("Enter your house number and street.")
      if (!pin) return setError("Place a pin on the map so the rider can find you.")
    }
    if (form.paymentMethod !== "Cash on delivery" && !proof)
      return setError(`Send your ${form.paymentMethod} payment, then upload the receipt to place the order.`)
    onComplete({
      paymentProof: form.paymentMethod === "Cash on delivery" ? undefined : proof,
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      fulfillment: form.fulfillment,
      lat: pin?.[0],
      lng: pin?.[1],
      paymentMethod: form.paymentMethod,
      regionCode: addr.regionCode,
      region: addr.region,
      province: addr.province,
      city: addr.city,
      barangay: addr.barangay.trim(),
      street: form.street.trim(),
      postalCode: form.postalCode.trim(),
      shippingFee: shipping,
    })
  }

  const methods: { id: PaymentMethod; label: string; note: string }[] = [
    {
      id: "Cash on delivery",
      label: "Cash on delivery",
      note:
        form.fulfillment === "Delivery"
          ? "Pay the rider in cash when your order arrives."
          : "Pay in cash at the store when you pick up.",
    },
    {
      id: "GCash",
      label: "GCash transfer (upload receipt)",
      note: pay.gcashNumber
        ? `Send to ${pay.gcashNumber}${pay.gcashName ? ` (${pay.gcashName})` : ""}, then upload the receipt below.`
        : "Send the payment by GCash, then upload the receipt below.",
    },
    {
      id: "Maya",
      label: "Maya transfer (upload receipt)",
      note: pay.mayaNumber
        ? `Send to ${pay.mayaNumber}${pay.mayaName ? ` (${pay.mayaName})` : ""}, then upload the receipt below.`
        : "Send the payment by Maya, then upload the receipt below.",
    },
    {
      id: "Bank transfer",
      label: "Bank transfer (upload receipt)",
      note: pay.bankDetails
        ? `${pay.bankDetails}. Upload the receipt below.`
        : "Transfer to the store’s bank account, then upload the receipt below.",
    },
  ]

  return (
    <Modal title="Checkout" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="checkout-summary">
          {cart.map((i, idx) => (
            <div key={idx}>
              <Thumb inventoryId={i.inventoryId} />
              <span>
                {i.name} · {i.size}, {i.color} × {i.quantity}
              </span>
              <b>{money(i.price * i.quantity)}</b>
            </div>
          ))}
          <div>
            <span>Subtotal</span>
            <b>{money(subtotal)}</b>
          </div>
          <div>
            <span>
              Shipping
              {form.fulfillment === "Delivery" && addr.regionCode
                ? ` (${islandGroup(addr.regionCode)})`
                : ""}
            </span>
            <b>
              {form.fulfillment === "Pickup"
                ? "Free"
                : !addr.regionCode
                  ? "Select region"
                  : shipping === 0
                    ? "Free"
                    : money(shipping)}
            </b>
          </div>
          <strong>
            <span>Total to pay</span>
            {money(subtotal + shipping)}
          </strong>
        </div>

        <div className="form-grid">
          <Field label="Full name">
            <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Email address">
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </Field>
          <Field label="Phone number">
            <input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
        </div>

        <Field label="How do you want to receive it?">
          <div className="choice-row">
            {(["Delivery", "Pickup"] as const).map((f) => (
              <button
                type="button"
                key={f}
                className={form.fulfillment === f ? "selected" : ""}
                onClick={() => setForm({ ...form, fulfillment: f })}
              >
                <Fluent name={f === "Delivery" ? "truck" : "shop"} />
                {f === "Delivery" ? "Delivery anywhere in the Philippines" : "Store pickup"}
              </button>
            ))}
          </div>
        </Field>

        {form.fulfillment === "Delivery" && (
          <>
            <PhAddressPicker value={addr} onChange={setAddr} onCityFocus={focusCity} />
            <div className="form-grid">
              <Field label="House no., street, building">
                <input
                  value={form.street}
                  onChange={(e) => setForm({ ...form, street: e.target.value })}
                />
              </Field>
              <Field label="Postal code (optional)">
                <input
                  inputMode="numeric"
                  maxLength={4}
                  value={form.postalCode}
                  onChange={(e) =>
                    setForm({ ...form, postalCode: e.target.value.replace(/\D/g, "") })
                  }
                />
              </Field>
            </div>
            <Field label="Pin your exact location">
              <MapView dest={pin} focus={focus} onPick={setPin} height={220} />
              <div className="modal-actions" style={{ justifyContent: "flex-start" }}>
                <Button type="button" variant="outline" onClick={useMyLocation}>
                  Use my current location
                </Button>
              </div>
            </Field>
          </>
        )}

        <Field label="Payment method">
          <div className="pay-options">
            {methods.map((m) => (
              <label key={m.id} className={form.paymentMethod === m.id ? "selected" : ""}>
                <input
                  type="radio"
                  name="pay"
                  checked={form.paymentMethod === m.id}
                  onChange={() => {
                    setForm({ ...form, paymentMethod: m.id })
                    setProof("")
                  }}
                />
                <span>
                  <strong>{m.label}</strong>
                  <small>{m.note}</small>
                </span>
              </label>
            ))}
          </div>
        </Field>
        {form.paymentMethod !== "Cash on delivery" && (
          <div className="proof-upload">
            <p>
              Send <strong>{money(subtotal + shipping)}</strong> first, then upload your receipt here.
            </p>
            <ImageUpload kind="proof" label="Upload receipt" value={proof} onChange={setProof} />
          </div>
        )}
        {error && <div className="form-error">{error}</div>}
        <div className="modal-actions">
          <Button type="button" variant="outline" onClick={onClose}>
            Back to bag
          </Button>
          <Button type="submit">
            Place order
          </Button>
        </div>
      </form>
    </Modal>
  )
}
