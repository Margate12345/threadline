/* Faint clothing shapes that drift slowly behind the shop and sign-in pages. */
const SHAPES = [
  "M8 5l4-2q4 3 8 0l4 2 6 7-4 4-3-3v16H9V13l-3 3-4-4z", // shirt
  "M12 3q4 4 8 0l2 2-2 8 7 16H5l7-16-2-8z", // dress
  "M16 11V9a3 3 0 1 1 3-3h-2a1 1 0 1 0-1 1v3l13 9v2H3v-2z", // hanger
  "M7 11h18l2 18H5zM11 11V9a5 5 0 0 1 10 0v2h-2V9a3 3 0 0 0-6 0v2z", // bag
  "M9 3h14l3 26h-7l-3-17-3 17H6z", // pants
]

export function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      {Array.from({ length: 18 }, (_, i) => (
        <svg
          key={i}
          viewBox="0 0 32 32"
          style={{
            left: `${(i * 37) % 97}%`,
            width: 26 + ((i * 13) % 34),
            animationDuration: `${22 + ((i * 7) % 18)}s`,
            animationDelay: `${-((i * 11) % 40)}s`,
          }}
        >
          <path d={SHAPES[i % SHAPES.length]} />
        </svg>
      ))}
    </div>
  )
}
