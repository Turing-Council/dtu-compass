"use client";

import { Component, type ReactNode, useEffect } from "react";
import { PAGE_BODY } from "@/components/page-body";
import { Signal } from "@/components/signal";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { usePlannerState } from "./planner-context";
import { downloadPlan } from "./use-share";

/**
 * Stands around the views of the planner: when one of them breaks while it is drawn, the page says so (`BrokenPlan`) instead
 * of the site's "not available". It tries again by itself when the plan is another one (`of`): after an Undo, say.
 */
export class PlanBoundary extends Component<{ of: unknown; importing: boolean; children: ReactNode }, { error: unknown; of: unknown }> {
  state = { error: null, of: this.props.of };
  static getDerivedStateFromError = (error: unknown) => ({ error: error ?? true });
  static getDerivedStateFromProps = (props: { of: unknown }, state: { of: unknown }) => (props.of === state.of ? null : { error: null, of: props.of });
  render() {
    return this.state.error ? <BrokenPlan error={this.state.error} importing={this.props.importing} onRetry={() => this.setState({ error: null })} /> : this.props.children;
  }
}

/** Where the plan is, and ways out that do not have to draw it. */
function BrokenPlan({ error, importing, onRetry }: { error: unknown; importing: boolean; onRetry: () => void }) {
  const { s, prefix, plan, account, canUndo, undo } = usePlannerState();
  // The boundary keeps the error from the site's error page, so it is reported from here (OPS-03).
  useEffect(() => void import("@/lib/report-error").then((m) => m.reportError(error)), [error]);
  const own = !importing && plan;
  return (
    <div role="alert" className={`${PAGE_BODY} flex flex-col items-start gap-2`}>
      <Signal kind="warning" />
      <h1 className="text-title [overflow-wrap:anywhere]">{s.broken}</h1>
      <p className="text-body text-muted-foreground">{!own ? s.brokenImport : account?.open ? s.brokenAccount : s.brokenText}</p>
      <div className="flex flex-wrap gap-2.5 pt-3">
        <Button onClick={onRetry}>{s.tryAgain}</Button>
        {own && canUndo && (
          <Button variant="secondary" onClick={undo}>
            {s.brokenUndo}
          </Button>
        )}
        <a href={`${prefix}/plans`} className={buttonVariants({ variant: "secondary" })}>
          {s.myPlans}
        </a>
        {own && (
          <Button variant="secondary" onClick={() => downloadPlan(plan)}>
            {s.downloadPlan}
          </Button>
        )}
      </div>
    </div>
  );
}
