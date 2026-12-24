/**
 * Things you can ask, as cards beside each other on a computer. On a phone they are one card, with one example for each
 * title: `short` is the example that shows there.
 */
export function ExampleCards({ examples }: { examples: readonly { title: string; qs: readonly string[]; short?: number }[] }) {
  return (
    <ul className="grid gap-4 max-lg:rounded-xl max-lg:border max-lg:bg-card max-lg:p-4 lg:grid-cols-4 lg:gap-5">
      {examples.map((e) => (
        <ExampleCard key={e.title} {...e} />
      ))}
    </ul>
  );
}

export function ExampleCard({ title, qs, short = 0 }: { title: string; qs: readonly string[]; short?: number }) {
  return (
    <li className="flex flex-col gap-1 lg:gap-3 lg:rounded-xl lg:border lg:bg-card lg:p-5">
      <h3 className="font-semibold max-lg:text-body lg:text-card-title">{title}</h3>
      {qs.map((q, i) => (
        <p key={q} className={`text-body text-muted-foreground ${i === short ? "" : "max-lg:hidden"}`}>
          “{q}”
        </p>
      ))}
    </li>
  );
}
