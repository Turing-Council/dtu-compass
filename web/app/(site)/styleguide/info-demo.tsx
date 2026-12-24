import { Download, Lock, Trash2, User } from "lucide-react";
import type { ReactNode } from "react";
import { BottomAction } from "@/components/bottom-action";
import { CodeBox } from "@/components/code-box";
import { ExampleCards } from "@/components/example-card";
import { Formula } from "@/components/formula";
import { GoLink } from "@/components/go-link";
import { SeeAlso } from "@/components/info-page";
import { OnThisPage } from "@/components/on-this-page";
import { Point, PointCard } from "@/components/point";
import { Question } from "@/components/question";
import { SettingsRow } from "@/components/settings-row";
import { SourceRow } from "@/components/source-row";
import { Step } from "@/components/step";
import { TextSection } from "@/components/text-section";
import { Button } from "@/components/ui/button";
import { SELECT_BOX, SelectArrow } from "@/components/ui/select-box";
import { Table } from "@/components/ui/table";
import { TextLink } from "@/components/ui/text-link";
import { EN } from "@/lib/i18n";

function Part({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t pt-4">
      <h3 className="text-small font-semibold text-muted-foreground">{name}</h3>
      {children}
    </div>
  );
}

const CARD = "rounded-xl border bg-card p-(--card-pad)";

/** The parts of the text pages (About, How it's calculated, Privacy, Connect…). Shown once: their ids are addresses. */
export function InfoDemo() {
  return (
    <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <Part name="On this page: a list on a computer, a field with a sheet on a phone">
        <OnThisPage
          title="On this page"
          closeLabel="Close"
          box={SELECT_BOX}
          arrow={<SelectArrow />}
          parts={[
            { id: "info-parts", title: "Parts of the text pages" },
            { id: "sample-section", title: "Text section" },
            { id: "components", title: "Components" },
          ]}
        />
      </Part>
      <Part name="Text section, with a link out">
        <TextSection id="sample-section" title="Who makes it" paras={["Turing Council, the student council of DTU Compute.", "The code is open for everyone."]}>
          <GoLink to={EN.t.info.source} href={EN.href} newTab={EN.t.info.newTab} className="-mt-2 self-start" />
        </TextSection>
      </Part>
      <Part name="Question: closed, and open">
        <div>
          <Question id="sample-closed" question="What does workload mean?">
            <p>The average answer, from 1 to 5.</p>
          </Question>
          <Question id="sample-open" question="Does it track me?" open>
            <p>No. There are no ads and nothing follows what you do.</p>
          </Question>
        </div>
      </Part>
      <Part name="Steps, with a code box: line and block">
        <ol className="flex flex-col gap-5">
          <Step n={1} title="Run this in a terminal" text="It adds the server.">
            <CodeBox copy="Copy" copied="Copied" text="codex mcp add dtu-compass --url https://example.com/mcp/public" />
          </Step>
          <Step n={2} title="Or put this in the file">
            <CodeBox kind="block" copy="Copy" copied="Copied" text={'{\n  "servers": {}\n}'} />
          </Step>
        </ol>
      </Part>
      <Part name="Formula">
        <Formula name="Average grade" text="Add up the grades and divide by the number of students who got one." formula="Σ(grade × students) ÷ students with a grade" example="00000: 690 ÷ 100 = 6.90, shown as 6.9, which is Low" />
      </Part>
      <Part name="Table">
        <Table
          name="Sample limits"
          head={["Number", "Low", "Usual", "High"]}
          rows={[
            ["Average grade", "Up to 6", "8", "From 10"],
            ["Workload, 1 to 5", "Light, up to 2", "3", "Heavy, from 4"],
          ]}
        />
      </Part>
      <Part name="Source row">
        <ul className={CARD}>
          <SourceRow name="kurser.dtu.dk" href="https://kurser.dtu.dk" text="Course descriptions, times, prerequisites and teachers." newTab={EN.t.info.newTab} />
        </ul>
      </Part>
      <Part name="Settings row: a button, and a link">
        <div className="border-t">
          <SettingsRow title="Download my data" text="Everything we keep about you, in one file.">
            <Button variant="secondary" icon={<Download aria-hidden strokeWidth={1.75} />}>
              Download
            </Button>
          </SettingsRow>
          <SettingsRow title="Delete my account" text="This can't be undone.">
            <Button variant="secondary" icon={<Trash2 aria-hidden strokeWidth={1.75} />}>
              Delete
            </Button>
          </SettingsRow>
          <SettingsRow inline title="Turing Council account" text="A link stays on the right, also on a phone.">
            <TextLink href="/about">Open</TextLink>
          </SettingsRow>
        </div>
      </Part>
      <Part name="Point card">
        <PointCard id="sample-points" title="What your assistant can reach">
          <Point icon={User} title="Nothing of yours" text="It can't see or change your plans." />
          <Point icon={Lock} title="No account" text="There is no key to copy." />
        </PointCard>
      </Part>
      <Part name="See also">
        <SeeAlso
          i18n={EN}
          links={[
            ["/data", "Data status"],
            ["/faq", "Questions and answers"],
          ]}
        />
      </Part>
      <div className="lg:col-span-2">
        <Part name="Example cards: one card on a phone">
          <ExampleCards
            examples={[
              { title: "Find courses", qs: ["5 ECTS courses taught in English", "Courses with no classes on Friday"], short: 1 },
              { title: "Compare", qs: ["Which has the better rating?"] },
              { title: "Prerequisites", qs: ["What do I need first?"] },
              { title: "Times", qs: ["Which courses run on Tuesday?"] },
            ]}
          />
        </Part>
      </div>
      <Part name="Bottom action: only below 1024 px">
        <BottomAction>
          <Button size="lg">Add to plan</Button>
        </BottomAction>
      </Part>
    </div>
  );
}
