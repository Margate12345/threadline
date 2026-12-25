export type Role = "Administrator" | "Manager" | "Inventory Staff" | "Sales / Cashier" | "Procurement Officer"
export type Season = "Summer" | "Rainy" | "School Opening" | "Christmas"
export type Audience = "Women" | "Men" | "Boys" | "Girls" | "Unisex"

export type User = {
  createdAt?: string
  id: string
  username: string
  password: string
  name: string
  role: Role
  active: boolean
  phone?: string
  avatar?: string | null
  email?: string | null
}

export type Customer = {
  id: string
  name: string
  email: string
  password: string
  createdAt: string
  phone?: string
  address?: string
  avatar?: string | null
}

export type Product = {
  id: string
  sku: string
  name: string
  category: string
  price: number
  audience: Audience
  /** Blank means the item is sold all year. */
  season: Season | ""
  sizes: string[]
  colors: string[]
  image?: string | null
}

export type InventoryItem = {
  id: string
  productId: string
  size: string
  color: string
  quantity: number
  reorderLevel: number
}

export type Supplier = {
  id: string
  name: string
  contact: string
  email: string
  leadTime: number
}

export type Transaction = {
  id: string
  inventoryId: string
  type: "Stock In" | "Stock Out" | "Sale"
  quantity: number
  date: string
  user: string
  note: string
}

export type SaleItem = {
  inventoryId: string
  productId: string
  name: string
  size: string
  color: string
  quantity: number
  price: number
}

export type Order = {
  receivedAt?: string
  returnStatus?: "Requested" | "Refunded" | "Rejected"
  returnReason?: string
  id: string
  orderNumber: string
  date: string
  customer: string
  email?: string
  address?: string
  source: "POS" | "Storefront"
  status: "Completed" | "Pending" | "Cancelled"
  items: SaleItem[]
  total: number
  fulfillment?: "Delivery" | "Pickup"
  deliveryStatus?: DeliveryStatus
  destLat?: number
  destLng?: number
  riderName?: string
  riderPhone?: string
  riderLat?: number
  riderLng?: number
  paymentMethod?: PaymentMethod
  paymentStatus?: "Unpaid" | "Pending verification" | "Paid"
  paymentProof?: string
  paymentChannel?: string
  regionCode?: string
  region?: string
  province?: string
  city?: string
  barangay?: string
  street?: string
  postalCode?: string
  shippingFee?: number
}

export type DeliveryStatus =
  | "Order placed"
  | "Confirmed"
  | "Packed"
  | "Out for delivery"
  | "Delivered"

export type PaymentMethod =
  | "Cash on delivery"
  | "GCash"
  | "Bank transfer"
  | "Maya"

export type Alert = {
  id: string
  inventoryId: string
  message: string
  date: string
  read: boolean
}

export type Forecast = {
  id: string
  productId: string
  inventoryId: string
  period: string
  predicted: number
  currentStock: number
  createdAt: string
}

export type POItem = {
  inventoryId: string
  name: string
  size: string
  color: string
  quantity: number
  unitCost: number
}

export type PurchaseOrder = {
  id: string
  poNumber: string
  supplierId: string
  items: POItem[]
  status: "Draft" | "Pending Approval" | "Approved" | "Sent" | "Received" | "Rejected"
  createdAt: string
  approvedAt?: string
  sentAt?: string
  receivedAt?: string
  rejectionReason?: string
}

export type SalesHistory = { productId: string; month: string; quantity: number }

export type AppData = {
  users: User[]
  customers: Customer[]
  categories: string[]
  products: Product[]
  inventory: InventoryItem[]
  suppliers: Supplier[]
  transactions: Transaction[]
  orders: Order[]
  alerts: Alert[]
  forecasts: Forecast[]
  purchaseOrders: PurchaseOrder[]
  salesHistory: SalesHistory[]
}

export const seasons: Season[] = [
  "Summer",
  "Rainy",
  "School Opening",
  "Christmas",
]
export const audiences: Audience[] = ["Women", "Men", "Boys", "Girls", "Unisex"]
export const audienceLabel = (a: Audience) => (a === "Boys" || a === "Girls" ? `Kids (${a})` : a)
export const sizes = ["S", "M", "L", "XL"]
export const colors = ["Black", "White", "Navy", "Green", "Red", "Beige"]

const productSeeds: Array<[string, string, string, number, Season | "", string[], string[]]> =
  [
    [
      "Classic Oxford Shirt",
      "SHR-101",
      "Shirts",
      42,
      "",
      ["S", "M", "L", "XL"],
      ["White", "Navy"],
    ],
    [
      "Linen Camp Shirt",
      "SHR-102",
      "Shirts",
      38,
      "Summer",
      ["S", "M", "L"],
      ["White", "Green"],
    ],
    [
      "Essential Tee",
      "SHR-103",
      "Shirts",
      24,
      "",
      ["S", "M", "L", "XL"],
      ["Black", "White"],
    ],
    [
      "Checked Flannel",
      "SHR-104",
      "Shirts",
      48,
      "",
      ["M", "L", "XL"],
      ["Red", "Navy"],
    ],
    [
      "Tailored Chinos",
      "PNT-201",
      "Pants",
      58,
      "",
      ["S", "M", "L", "XL"],
      ["Beige", "Navy"],
    ],
    [
      "Everyday Denim",
      "PNT-202",
      "Pants",
      64,
      "",
      ["S", "M", "L", "XL"],
      ["Navy", "Black"],
    ],
    [
      "Relaxed Cargo",
      "PNT-203",
      "Pants",
      62,
      "",
      ["M", "L", "XL"],
      ["Green", "Black"],
    ],
    [
      "Summer Shorts",
      "PNT-204",
      "Pants",
      36,
      "Summer",
      ["S", "M", "L"],
      ["Beige", "Navy"],
    ],
    [
      "Garden Midi Dress",
      "DRS-301",
      "Dresses",
      74,
      "Summer",
      ["S", "M", "L"],
      ["Green", "White"],
    ],
    [
      "Evening Wrap Dress",
      "DRS-302",
      "Dresses",
      89,
      "Christmas",
      ["S", "M", "L", "XL"],
      ["Red", "Black"],
    ],
    [
      "Cotton Shirt Dress",
      "DRS-303",
      "Dresses",
      68,
      "",
      ["S", "M", "L"],
      ["Navy", "Beige"],
    ],
    [
      "Ribbed Knit Dress",
      "DRS-304",
      "Dresses",
      82,
      "",
      ["S", "M", "L"],
      ["Black", "Green"],
    ],
    [
      "Lightweight Parka",
      "JKT-401",
      "Jackets",
      98,
      "Rainy",
      ["S", "M", "L", "XL"],
      ["Green", "Navy"],
    ],
    [
      "Classic Blazer",
      "JKT-402",
      "Jackets",
      120,
      "",
      ["S", "M", "L", "XL"],
      ["Black", "Navy"],
    ],
    [
      "Denim Jacket",
      "JKT-403",
      "Jackets",
      86,
      "",
      ["S", "M", "L"],
      ["Navy", "Black"],
    ],
    [
      "Puffer Vest",
      "JKT-404",
      "Jackets",
      78,
      "",
      ["M", "L", "XL"],
      ["Black", "Red"],
    ],
    [
      "Canvas Tote",
      "ACC-501",
      "Accessories",
      22,
      "",
      ["M"],
      ["Beige", "Green"],
    ],
    [
      "Leather Belt",
      "ACC-502",
      "Accessories",
      32,
      "",
      ["S", "M", "L"],
      ["Black", "Beige"],
    ],
    [
      "Wool Scarf",
      "ACC-503",
      "Accessories",
      28,
      "Christmas",
      ["M"],
      ["Red", "Navy"],
    ],
    [
      "Baseball Cap",
      "ACC-504",
      "Accessories",
      20,
      "",
      ["M"],
      ["Black", "Navy"],
    ],
  ]

const demoAudience: Record<string, Audience> = {
  "SHR-101": "Men",
  "SHR-104": "Men",
  "PNT-201": "Men",
  "JKT-402": "Men",
  "DRS-301": "Women",
  "DRS-302": "Women",
  "DRS-303": "Women",
  "DRS-304": "Women",
}

export function createSeedData(): AppData {
  const products: Product[] = productSeeds.map((p, index) => ({
    id: `p${index + 1}`,
    name: p[0],
    sku: p[1],
    category: p[2],
    price: p[3],
    audience: demoAudience[p[1]] || "Unisex",
    season: p[4],
    sizes: p[5],
    colors: p[6],
  }))

  let invIndex = 0
  const inventory: InventoryItem[] = products.flatMap((product, productIndex) =>
    product.sizes.slice(0, 2).flatMap((size, sizeIndex) =>
      product.colors.map((color, colorIndex) => {
        invIndex += 1
        const reorderLevel = 8 + ((productIndex + colorIndex) % 5)
        const quantity =
          productIndex % 6 === 0 && sizeIndex === 0
            ? 4 + colorIndex
            : 14 + ((productIndex * 7 + sizeIndex * 5 + colorIndex * 3) % 28)
        return {
          id: `inv${invIndex}`,
          productId: product.id,
          size,
          color,
          quantity,
          reorderLevel,
        }
      }),
    ),
  )

  const months = [
    "Apr 25",
    "May 25",
    "Jun 25",
    "Jul 25",
    "Aug 25",
    "Sep 25",
    "Oct 25",
    "Nov 25",
    "Dec 25",
    "Jan 26",
    "Feb 26",
    "Mar 26",
  ]
  const salesHistory = products.flatMap((product, productIndex) =>
    months.map((month, monthIndex) => ({
      productId: product.id,
      month,
      quantity:
        12 +
        ((productIndex * 9 + monthIndex * 7) % 38) +
        (product.season === "Christmas" && monthIndex === 8 ? 22 : 0),
    })),
  )

  const suppliers: Supplier[] = [
    {
      id: "s1",
      name: "Evergreen Textiles",
      contact: "Maya Chen",
      email: "orders@evergreentextiles.co",
      leadTime: 5,
    },
    {
      id: "s2",
      name: "Northstar Apparel Co.",
      contact: "Jon Bell",
      email: "supply@northstar.co",
      leadTime: 7,
    },
    {
      id: "s3",
      name: "Loom & Line Wholesale",
      contact: "Sara Okafor",
      email: "hello@loomline.co",
      leadTime: 10,
    },
  ]

  return {
    users: [
      {
        id: "u1",
        username: "admin",
        password: "1234",
        name: "Avery Stone",
        role: "Administrator",
        active: true,
      },
      {
        id: "u2",
        username: "manager",
        password: "1234",
        name: "Morgan Lee",
        role: "Manager",
        active: true,
      },
      {
        id: "u3",
        username: "inventory",
        password: "1234",
        name: "Jordan Kim",
        role: "Inventory Staff",
        active: true,
      },
      {
        id: "u4",
        username: "cashier",
        password: "1234",
        name: "Taylor Reed",
        role: "Sales / Cashier",
        active: true,
      },
      {
        id: "u5",
        username: "procurement",
        password: "1234",
        name: "Casey Patel",
        role: "Procurement Officer",
        active: true,
      },
    ],
    customers: [],
    categories: ["Shirts", "Pants", "Dresses", "Jackets", "Accessories"],
    products,
    inventory,
    suppliers,
    transactions: [],
    orders: [],
    alerts: inventory
      .filter((i) => i.quantity <= i.reorderLevel)
      .map((i, index) => ({
        id: `a${index + 1}`,
        inventoryId: i.id,
        message: `${products.find((p) => p.id === i.productId)?.name} (${i.size}, ${i.color}) is low on stock`,
        date: new Date(Date.now() - index * 36e5).toISOString(),
        read: index > 1,
      })),
    forecasts: [],
    purchaseOrders: [
      {
        id: "po1",
        poNumber: "PO-2026-001",
        supplierId: "s1",
        status: "Pending Approval",
        createdAt: "2026-03-12T10:00:00.000Z",
        items: [
          {
            inventoryId: inventory[0].id,
            name: products[0].name,
            size: inventory[0].size,
            color: inventory[0].color,
            quantity: 30,
            unitCost: 24,
          },
        ],
      },
      {
        id: "po2",
        poNumber: "PO-2026-002",
        supplierId: "s2",
        status: "Pending Approval",
        createdAt: "2026-03-14T14:30:00.000Z",
        items: [
          {
            inventoryId: inventory[12].id,
            name:
              products.find((p) => p.id === inventory[12].productId)?.name ||
              "",
            size: inventory[12].size,
            color: inventory[12].color,
            quantity: 24,
            unitCost: 31,
          },
        ],
      },
    ],
    salesHistory,
  }
}

export const roleHome: Record<Role, string> = {
  Administrator: "dashboard",
  Manager: "dashboard",
  "Inventory Staff": "dashboard",
  "Sales / Cashier": "dashboard",
  "Procurement Officer": "dashboard",
}

export const roleNav: Record<Role, string[]> = {
  Administrator: ["dashboard", "users", "customers", "products", "inventory", "transactions", "reports", "audit", "settings"],
  Manager: ["dashboard", "forecasts", "purchase-orders", "reports"],
  "Inventory Staff": ["dashboard", "inventory", "transactions", "alerts", "purchase-orders"],
  "Sales / Cashier": ["dashboard", "sales", "orders", "customers", "inventory"],
  "Procurement Officer": [
    "dashboard", "recommendations",
    "suppliers",
    "purchase-orders",
    "forecasts",
  ],
}
