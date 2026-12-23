/* Simple drawn pictures for products that have no uploaded photo. */
const COLORS: Record<string, string> = {
  white: "#f4f4f2", black: "#2b2b2e", navy: "#27395f", green: "#4f7a57", red: "#b33a3a", beige: "#cdb894",
  blue: "#4a74b5", gray: "#8d9095", grey: "#8d9095", pink: "#d98ca0", brown: "#7a5a43", yellow: "#dfbd4b",
}

const shape = (name: string, category: string) => {
  const n = `${name} ${category}`.toLowerCase()
  if (n.includes("short") && !n.includes("shirt")) return "M62 45h76l8 85h-36l-10-45-10 45H54z"
  if (/pant|chino|denim|cargo|jean|trouser/.test(n)) return "M66 28h68l8 148h-30l-12-100-12 100H58z"
  if (n.includes("dress")) return "M76 30l12-6q12 14 24 0l12 6 14 30-18 8-4-12-2 34 34 84H52l34-84-2-34-4 12-18-8z"
  if (/shirt|tee|top|flannel|blazer|parka|jacket|hoodie|polo/.test(n))
    return "M70 34l18-8q12 14 24 0l18 8 36 38-20 20-16-14v92H70V78L54 92 34 72z"
  return "M55 70h90l12 100H43zM75 70V55q25-32 50 0v15h-10V58q-15-18-30 0v12z"
}

export function productArt(name: string, category: string, color = "") {
  const fill = COLORS[color.toLowerCase()] || "#6c8f7d"
  const front = /blazer|parka|jacket|shirt|flannel/i.test(name + category)
    ? '<path d="M100 40v128" stroke="#999" stroke-width="2" fill="none"/>'
    : ""
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#e9ece8"/><path d="${shape(name, category)}" fill="${fill}" stroke="#555" stroke-width="2" stroke-linejoin="round"/>${front}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}
