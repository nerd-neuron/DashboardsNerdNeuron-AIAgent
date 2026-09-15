"use client";

import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
  ChatToolChip,
  DataTablePaged,
  cn,
} from "@momentumworld/ui-react";
import { CheckIcon, ChevronDownIcon, CodeIcon } from "lucide-react";
import * as React from "react";

import { toDisplayTable } from "../table-format";
import { humanizeToolName, resolveToolPresentation } from "../tool-presentation";
import type {
  DescribeToolCall,
  MessageBlock,
  QuestionAnswers,
  QuestionsBlock,
  SpotlightBlock,
  TableBlock,
} from "../types";
import type { ToolStep } from "../message-group";
import { AgentQuestionCard } from "./agent-question-card";
import { AgentSpotlightCard } from "./agent-spotlight-card";
import { DocumentCard } from "./document-card";
import { TaskChecklist } from "./task-checklist";

/** Answers submitted on a question card, tagged with the message that asked. */
export type AnswerQuestions = (
  block: QuestionsBlock,
  answers: QuestionAnswers,
  messageId: string,
) => void;

/** "Show again" pressed on a spotlight card, tagged with the message that carried it. */
export type ReplaySpotlight = (block: SpotlightBlock, messageId: string) => void;

/** Renders the visible output blocks of a step (tables, documents, checklists, questions). */
function StepBlocks({
  activeQuestionsRequestId,
  blocks,
  messageId,
  onAnswerQuestions,
  onReplaySpotlight,
  stepKey,
}: {
  activeQuestionsRequestId?: string | null;
  blocks: MessageBlock[] | undefined;
  messageId?: string;
  onAnswerQuestions?: AnswerQuestions;
  onReplaySpotlight?: ReplaySpotlight;
  stepKey: string;
}) {
  const visible = (blocks ?? []).filter(
    (block) =>
      block.type === "table" ||
      block.type === "document" ||
      block.type === "tasks" ||
      block.type === "questions" ||
      block.type === "spotlight",
  );
  if (visible.length === 0) return null;
  return (
    <>
      {visible.map((block, index) => {
        const key = `${stepKey}-block-${index}`;
        if (block.type === "document") {
          return <DocumentCard block={block} key={key} />;
        }
        if (block.type === "spotlight") {
          return (
            <AgentSpotlightCard
              block={block}
              key={key}
              onReplay={
                onReplaySpotlight && messageId ? () => onReplaySpotlight(block, messageId) : undefined
              }
            />
          );
        }
        if (block.type === "tasks") {
          return <TaskChecklist key={key} tasks={block.tasks} />;
        }
        if (block.type === "questions") {
          // Only the newest ask is answerable: an older card in the scrollback is
          // a record of a question that has already moved on.
          const answerable =
            Boolean(onAnswerQuestions) &&
            Boolean(messageId) &&
            (!activeQuestionsRequestId || activeQuestionsRequestId === block.request_id);
          return (
            <AgentQuestionCard
              block={block}
              key={key}
              onSubmit={
                answerable && messageId
                  ? (answers) => onAnswerQuestions?.(block, answers, messageId)
                  : undefined
              }
              readOnly={!answerable}
            />
          );
        }
        const table = block as TableBlock;
        const { columns, rows } = toDisplayTable(table);
        const total =
          typeof table.pagination?.count === "number" ? (table.pagination.count as number) : table.row_count;
        // The block carries at most the first 100 rows. Saying so beats a table
        // that silently looks like the whole answer.
        const notShown = Math.max((total ?? rows.length) - rows.length, 0);
        return (
          <div className="w-full max-w-full" key={key}>
            <DataTablePaged columns={columns} pageSize={8} rows={rows} totalCount={total} />
            {notShown > 0 ? (
              <p className="mt-1 text-muted-foreground text-xs">
                +{notShown} more not shown — ask for the rest, or for the full set as a file.
              </p>
            ) : null}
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

/** Tools whose title is a finished sentence on its own (see the chip label below). */
const SELF_DESCRIBING = new Set([
  "ask_user_question",
  "create_document",
  "read_attachment",
  "show_on_screen",
  "update_tasks",
]);

export interface ToolActivityGroupProps {
  steps: ToolStep[];
  describeToolCall?: DescribeToolCall;
  /** Submit answers to a question card in this group. */
  onAnswerQuestions?: AnswerQuestions;
  /** `request_id` of the only question card still open (others render read-only). */
  activeQuestionsRequestId?: string | null;
  /** Replay a spotlight card's steps on the page ("Show again"). */
  onReplaySpotlight?: ReplaySpotlight;
}

/**
 * A collapsed run of tool activity. Normally shows just the latest step as a
 * chip with a disclosure toggle; expanding reveals every step in plain language
 * with a per-step raw-JSON dropdown. Result tables always render below so the
 * data the user asked for is never hidden behind the toggle.
 */
export function ToolActivityGroup({
  activeQuestionsRequestId,
  describeToolCall,
  onAnswerQuestions,
  onReplaySpotlight,
  steps,
}: ToolActivityGroupProps) {
  const [open, setOpen] = React.useState(false);
  if (steps.length === 0) return null;

  const last = steps[steps.length - 1];
  const anyRunning = steps.some((step) => step.status === "running");
  const lastTitle =
    resolveToolPresentation(describeToolCall, last.name, last.args).title || humanizeToolName(last.name);
  // The in-process tools already read as a complete statement ("Asked you a
  // question") — appending "finished" to those makes nonsense of them.
  const selfDescribing = SELF_DESCRIBING.has(last.name);
  const chipLabel =
    anyRunning ? `${lastTitle}…` : steps.length > 1 || selfDescribing ? lastTitle : `${lastTitle} finished`;

  return (
    <div className="flex w-full flex-col gap-2">
      <Collapsible onOpenChange={setOpen} open={open}>
        <CollapsibleTrigger
          // The chip is a styled div, not a <button> — say so, or Base UI logs a
          // console error about the trigger not being a native button.
          nativeButton={false}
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
        <StepBlocks
          activeQuestionsRequestId={activeQuestionsRequestId}
          blocks={step.blocks}
          key={`${step.callId}-blocks`}
          messageId={step.messageId}
          onAnswerQuestions={onAnswerQuestions}
          onReplaySpotlight={onReplaySpotlight}
          stepKey={step.callId}
        />
      ))}
    </div>
  );
}
