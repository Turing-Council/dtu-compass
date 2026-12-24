import { BookOpen, Lock, Pencil, User } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Banner } from "@/components/banner";
import { CodeBox } from "@/components/code-box";
import { ExampleCards } from "@/components/example-card";
import { PAGE_BODY } from "@/components/info-page";
import { LinkField } from "@/components/link-field";
import { PageHead } from "@/components/page-head";
import { Point, PointCard } from "@/components/point";
import { Step } from "@/components/step";
import { SELECT_BOX, SelectArrow } from "@/components/ui/select-box";
import { TextLink } from "@/components/ui/text-link";
import { choice, CLIENTS, connectPath, setupCode, setupSteps } from "@/lib/connect";
import { getI18n } from "@/lib/i18n-server";
import { alternates } from "@/lib/seo";
import { AccountState } from "./account-state";

export async function generateMetadata(): Promise<Metadata> {
  const { t, locale } = await getI18n();
  return { title: t.connect.title, description: t.connect.description, alternates: alternates(locale, "/connect") };
}

const ICONS = { public: [BookOpen, Lock, User], account: [BookOpen, User, Pencil, Lock] };

/**
 * AGT-12: how to add DTU Compass to an AI assistant over MCP. The address holds the two choices, so each one can be sent to
 * somebody and works without JavaScript: the assistant, and whether it gets course data only or the student's plans too.
 */
export default async function ConnectPage({ searchParams }: PageProps<"/connect">) {
  const { t, href } = await getI18n();
  const c = t.connect;
  const { client, access } = choice(await searchParams);
  const plans = access === "account";
  const publicUrl = new URL("/mcp/public", process.env.SITE_URL || "http://localhost:3000").toString();
  const url = plans ? new URL("/mcp", publicUrl).toString() : publicUrl;
  const copy = { copy: c.copy, copied: c.copied };
  const code = setupCode(client.id, url);
  return (
    <div className={`${PAGE_BODY} flex flex-col gap-6 lg:gap-8`}>
      <PageHead title={c.h1} text={c.lead} />

      <nav aria-label={c.accessLabel} className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1 lg:flex lg:self-start">
        {(["public", "account"] as const).map((a) => (
          <Link
            key={a}
            href={href(connectPath(client.id, a))}
            scroll={false}
            aria-current={a === access ? "true" : undefined}
            className="flex min-h-(--control-sm) items-center justify-center rounded-sm border border-transparent px-3.5 text-center text-detail font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current]:border-input aria-[current]:bg-field aria-[current]:font-semibold aria-[current]:text-foreground"
          >
            {c.access[a]}
          </Link>
        ))}
      </nav>

      <div className="lg:hidden">
        <LinkField
          label={c.pick}
          title={c.pick}
          value={client.name}
          links={CLIENTS.map(({ id, name }) => ({ href: href(connectPath(id, access)), label: name, current: id === client.id }))}
          current="true"
          closeLabel={t.info.close}
          box={SELECT_BOX}
          arrow={<SelectArrow />}
        />
      </div>
      <nav aria-label={c.pick} className="flex gap-6 border-b max-lg:hidden">
        {CLIENTS.map(({ id, name }) => (
          <Link
            key={id}
            href={href(connectPath(id, access))}
            scroll={false}
            aria-current={id === client.id ? "true" : undefined}
            className="-mb-px inline-flex min-h-11 items-center border-b-3 border-transparent pt-3 pb-2.25 text-body font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-[current]:border-primary aria-[current]:font-semibold aria-[current]:text-link"
          >
            {name}
          </Link>
        ))}
      </nav>

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,42.5rem)_minmax(0,32.5rem)] lg:justify-between lg:gap-x-12 xl:gap-x-20">
        <section aria-labelledby="add-h" className="flex min-w-0 flex-col gap-5">
          <h2 id="add-h" className="text-section">
            {c.addTo(client.name)}
          </h2>
          <AccountState connected={c.connected}>
            {plans && (
              <Banner
                title={c.signInFirst.title}
                action={
                  <TextLink href={`/api/auth/login?return_to=${encodeURIComponent(href(connectPath(client.id, access)))}`} prefetch={false} size="sm">
                    {c.signInFirst.action}
                  </TextLink>
                }
              >
                {c.signInFirst.text(client.name)}
              </Banner>
            )}
          </AccountState>
          <ol className="flex flex-col gap-5">
            {setupSteps(c.steps[client.id], c.askPlan, access).map((s, i) => (
              <Step key={s.title} n={i + 1} title={s.title} text={s.text}>
                {s.code && <CodeBox text={code} kind={code.includes("\n") ? "block" : "line"} {...copy} />}
              </Step>
            ))}
          </ol>
          {client.agent && (
            <section aria-labelledby="agent-h" className="flex flex-col gap-3 border-t pt-5">
              <div className="flex flex-col gap-1">
                <h3 id="agent-h" className="text-card-title">
                  {c.agentTitle}
                </h3>
                <p className="text-body text-muted-foreground">{c.agentText(client.name)}</p>
              </div>
              <CodeBox kind="block" wrap text={c.prompt(url, plans)} {...copy} />
            </section>
          )}
        </section>
        <PointCard id="reach-h" title={c.accessLabel}>
          {c.reach[access].map(([title, text], i) => (
            <Point key={title} icon={ICONS[access][i]} title={title} text={text} />
          ))}
        </PointCard>
      </div>

      <section aria-labelledby="ask-h" className="flex flex-col gap-4 lg:pt-6">
        <h2 id="ask-h" className="text-section">
          {c.ask}
        </h2>
        <ExampleCards examples={[...c.examples.map((e, i) => ({ ...e, short: i < 2 ? 1 : 0 })), plans ? c.examplePlans : c.exampleTimes]} />
      </section>
    </div>
  );
}
