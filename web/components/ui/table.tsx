import type { ReactNode } from "react"

/**
 * A small table in a card. `name` is read out, not shown. The first cell of a row is its heading. It never scrolls sideways:
 * long words wrap, also on a phone.
 */
export function Table({ name, head, rows }: { name: string; head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card print:break-inside-avoid">
      <table className="w-full table-fixed border-collapse text-left text-detail tabular-nums">
        <caption className="sr-only">{name}</caption>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={`${CELL} text-small font-normal text-muted-foreground`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...cells], i) => (
            <TableRow key={i} name={first} cells={cells} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

const CELL = "py-3 pr-1 pl-1 align-top first:w-27 first:pl-3 last:pr-3 lg:pr-2 lg:pl-2 lg:first:w-55 lg:first:pl-5 lg:last:pr-5"

/** One row: what it is about, then its values. */
export function TableRow({ name, cells }: { name: ReactNode; cells: readonly ReactNode[] }) {
  return (
    <tr className="border-t">
      <th scope="row" className={`${CELL} font-semibold [overflow-wrap:anywhere] hyphens-auto`}>
        {name}
      </th>
      {cells.map((c, i) => (
        <td key={i} className={CELL}>
          {c}
        </td>
      ))}
    </tr>
  )
}
