"use client";

import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  ChatToolChip,
  DataTablePaged,
  cn,
} from "@cntyclub/ui-react";
import { CheckIcon, ChevronDownIcon, CodeIcon } from "lucide-react";
import * as React from "react";

import { toDisplayTable } from "../table-format";
import { humanizeToolName, resolveToolPresentation } from "../tool-presentation";
import type { DescribeToolCall, MessageBlock, TableBlock } from "../types";
import type { ToolStep } from "../message-group";
import { DocumentCard } from "./document-card";
import { TaskChecklist } from "./task-checklist";

/** Renders the visible output blocks of a step (tables, documents, checklists). */
function StepBlocks({ blocks, stepKey }: { blocks: MessageBlock[] | undefined; stepKey: string }) {
  const visible = (blocks ?? []).filter(
    (block) => block.type === "table" || block.type === "document" || block.type === "tasks",
  );
  if (visible.length === 0) return null;
  return (
    <>
      {visible.map((block, index) => {
        const key = `${stepKey}-block-${index}`;
        if (block.type === "document") {
          return <DocumentCard block={block} key={key} />;
        }
        if (block.type === "tasks") {
          return <TaskChecklist key={key} tasks={block.tasks} />;
        }
        const table = block as TableBlock;
        const { columns, rows } = toDisplayTable(table);
        return (
          <div className="w-full max-w-full" key={key}>
            <DataTablePaged
              columns={columns}
              pageSize={8}
              rows={rows}
              totalCount={
                typeof table.pagination?.count === "number" ? (table.pagination.count as number) : table.row_count
              }
            />
          </div>
        );
      })}
    </>
  );
}

function RawJsonDisclosure({ result }: { result: string }) {
  return (
    <Collapsible className="mt-1.5">
      <CollapsibleTrigger className="group flex items-center gap-1 text-muted-foreground text-xs hover:text-foreground">
        <CodeIcon className="size-3" />
        <span>Raw JSON</span>
        <ChevronDownIcon className="size-3 transition-transform group-data-[panel-open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <pre className="mt-1 max-h-64 overflow-auto rounded-lg bg-muted p-2 font-mono text-[11px] leading-snug text-muted-foreground">
          {result}
        </pre>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function StepDetail({
  describeToolCall,
  step,
}: {
  describeToolCall?: DescribeToolCall;
  step: ToolStep;
}) {
  const { details, summary, title } = resolveToolPresentation(describeToolCall, step.name, step.args);
  return (
    <div className="rounded-lg border border-border/72 bg-card p-2.5">
      <div className="flex items-center gap-1.5 font-medium text-sm">
        {step.status === "running" ? (
          <span className="size-1.5 animate-pulse rounded-full bg-warning" />
        ) : (
          <CheckIcon className="size-3.5 text-success" />
        )}
        {title}
      </div>
      {summary ? <p className="mt-0.5 text-muted-foreground text-xs">{summary}</p> : null}
      {details.length > 0 ? (
        <dl className="mt-1.5 space-y-0.5 text-xs">
          {details.map((detail) => (
            <div className="flex gap-2" key={detail.label}>
              <dt className="shrink-0 text-muted-foreground">{detail.label}</dt>
              <dd className="min-w-0 break-words">{detail.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {step.result ? <RawJsonDisclosure result={step.result} /> : null}
    </div>
  );
}

export interface ToolActivityGroupProps {
  steps: ToolStep[];
  describeToolCall?: DescribeToolCall;
}

/**
 * A collapsed run of tool activity. Normally shows just the latest step as a
 * chip with a disclosure toggle; expanding reveals every step in plain language
 * with a per-step raw-JSON dropdown. Result tables always render below so the
 * data the user asked for is never hidden behind the toggle.
 */
export function ToolActivityGroup({ describeToolCall, steps }: ToolActivityGroupProps) {
  const [open, setOpen] = React.useState(false);
  if (steps.length === 0) return null;

  const last = steps[steps.length - 1];
  const anyRunning = steps.some((step) => step.status === "running");
  const lastTitle =
    resolveToolPresentation(describeToolCall, last.name, last.args).title || humanizeToolName(last.name);
  const chipLabel = anyRunning ? `${lastTitle}…` : steps.length > 1 ? lastTitle : `${lastTitle} finished`;

  return (
    <div className="flex w-full flex-col gap-2">
      <Collapsible onOpenChange={setOpen} open={open}>
        <CollapsibleTrigger
          render={
            <ChatToolChip
              className="cursor-pointer pr-2 hover:bg-muted"
              icon={
                anyRunning ? (
                  <span className="size-1.5 animate-pulse rounded-full bg-warning" />
                ) : (
                  <CheckIcon />
                )
              }
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="truncate">{chipLabel}</span>
                {steps.length > 1 ? (
                  <span className="rounded-full bg-background px-1.5 text-[10px] text-foreground/72">
                    {steps.length} steps
                  </span>
                ) : null}
                <ChevronDownIcon className={cn("size-3 transition-transform", open && "rotate-180")} />
              </span>
            </ChatToolChip>
          }
        />
        <CollapsiblePanel>
          <div className="mt-2 flex flex-col gap-1.5">
            {steps.map((step) => (
              <StepDetail describeToolCall={describeToolCall} key={step.callId} step={step} />
            ))}
          </div>
        </CollapsiblePanel>
      </Collapsible>

      {steps.map((step) => (
        <StepBlocks blocks={step.blocks} key={`${step.callId}-blocks`} stepKey={step.callId} />
      ))}
    </div>
  );
}
