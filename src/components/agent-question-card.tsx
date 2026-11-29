"use client";

import { Button, cn, Textarea } from "@nerdneuron/ui-react";
import { CheckIcon, CircleHelpIcon, PencilLineIcon } from "lucide-react";
import * as React from "react";

import { humanizeLabel } from "../label";
import type { AgentQuestion, QuestionAnswer, QuestionAnswers, QuestionsBlock } from "../types";

/** The pseudo-label the free-text choice is filed under while answering. */
const OTHER = "__other__";

export interface AgentQuestionCardProps {
  block: QuestionsBlock;
  /**
   * Submit the collected answers. Omit (or pass `readOnly`) to render the card as
   * a record of what was asked — which is what an already-answered card, or an
   * older one further up the transcript, is.
   */
  onSubmit?: (answers: QuestionAnswers) => void;
  /** Show the questions without letting them be answered. */
  readOnly?: boolean;
}

/** An option the card already provides. Two "Other" rows means one that does nothing. */
const REDUNDANT_OTHER = /^(other|something else|none of (these|the above)|custom)\b/i;

/**
 * The questions as a person should read them: labels rewritten out of
 * `snake_case`, the model's own duplicate "Other" dropped, sentence-cased text.
 */
function forReading(questions: AgentQuestion[]): AgentQuestion[] {
  return questions.map((question) => ({
    ...question,
    header: humanizeLabel(question.header ?? ""),
    options: (question.options ?? [])
      .filter((option) => !REDUNDANT_OTHER.test(option.label ?? ""))
      .map((option) => ({ ...option, label: humanizeLabel(option.label ?? "") })),
    question: question.question ? question.question[0].toUpperCase() + question.question.slice(1) : "",
  }));
}

/** Human summary of one answer, for the answered state. */
function describeAnswer(answer: QuestionAnswer | undefined): string {
  if (!answer) return "—";
  const parts = [...(answer.selected ?? [])];
  if (answer.other?.trim()) parts.push(answer.other.trim());
  return parts.length ? parts.join(", ") : "—";
}

/** Whether a question has enough picked to move on. */
function isAnswered(answer: QuestionAnswer | undefined, otherText: string, otherPicked: boolean): boolean {
  if (otherPicked) return otherText.trim().length > 0;
  return Boolean(answer?.selected?.length);
}

/** One option row: the whole row is the hit target, the box/dot only shows state. */
function OptionRow({
  checked,
  description,
  label,
  multi,
  onClick,
}: {
  checked: boolean;
  description?: string;
  label: React.ReactNode;
  multi: boolean;
  onClick: () => void;
}) {
  return (
    <button
      aria-pressed={checked}
      className={cn(
        "flex w-full cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-colors",
        checked ? "border-primary/60 bg-primary/8" : "border-border/72 hover:bg-muted/60",
      )}
      onClick={onClick}
      type="button"
    >
      {/* The indicators are drawn, not real inputs: the row itself is the control,
          and the kit's Checkbox/Radio are buttons — nesting one inside this button
          is invalid HTML (Base UI warns about it) and steals the click. */}
      <span
        aria-hidden
        className={cn(
          "mt-0.5 flex size-4 shrink-0 items-center justify-center border",
          multi ? "rounded-[4px]" : "rounded-full",
          checked ? "border-primary bg-primary" : "border-input",
        )}
      >
        {checked ? (
          multi ? (
            <CheckIcon className="size-3 text-primary-foreground" strokeWidth={3} />
          ) : (
            <span className="size-1.5 rounded-full bg-primary-foreground" />
          )
        ) : null}
      </span>
      <span className="min-w-0">
        <span className="block font-medium text-sm leading-snug">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-muted-foreground text-xs leading-snug">{description}</span>
        ) : null}
      </span>
    </button>
  );
}

/**
 * The agent's questions, asked the way Claude Code asks them: one at a time, with
 * tappable options — a single choice or checkboxes — and an "Other" the user can
 * type into when none of the options is what they meant. Answering one moves to
 * the next; the last one submits everything together.
 *
 * Once submitted the card locks and shows what was chosen, so the transcript keeps
 * a record of what the agent asked and what it was told (design: questions are
 * part of the conversation, not a modal that vanishes).
 */
export function AgentQuestionCard({ block, onSubmit, readOnly = false }: AgentQuestionCardProps) {
  // Read the questions as a person would see them, not as the model typed them.
  // Done here so the wording shown IS the wording sent back as the answer.
  const questions = React.useMemo(() => forReading(block.questions ?? []), [block.questions]);
  const submitted = Boolean(block.answers);
  const locked = readOnly || submitted || !onSubmit;

  const [index, setIndex] = React.useState(0);
  const [answers, setAnswers] = React.useState<QuestionAnswers>({});
  // "Other" is per-question local state until submit: it is a choice *and* a text.
  const [otherPicked, setOtherPicked] = React.useState<Record<string, boolean>>({});
  const [otherText, setOtherText] = React.useState<Record<string, string>>({});
  // What was submitted, kept so the locked card shows the real answers straight
  // away — including free-text ones, which live outside `answers` until collected.
  const [collected, setCollected] = React.useState<QuestionAnswers | null>(null);
  const sent = collected !== null;

  if (questions.length === 0) return null;

  // ---- answered / read-only: the record of the exchange -------------------
  if (locked || sent) {
    const stored = block.answers ?? collected ?? answers;
    return (
      <div className="w-full max-w-full rounded-2xl border border-border bg-card p-3.5 shadow-soft">
        <div className="mb-2 flex items-center gap-1.5 font-medium text-sm">
          <CircleHelpIcon className="size-4 text-muted-foreground" />
          {submitted || sent ? "Your answers" : "Questions"}
        </div>
        <dl className="flex flex-col gap-1.5">
          {questions.map((question) => (
            <div className="flex flex-col gap-0.5" key={question.id}>
              <dt className="text-muted-foreground text-xs">{question.question}</dt>
              <dd className="flex items-start gap-1.5 text-sm">
                {submitted || sent ? <CheckIcon className="mt-0.5 size-3.5 shrink-0 text-success" /> : null}
                <span className="min-w-0 break-words">
                  {submitted || sent
                    ? describeAnswer(stored[question.id])
                    : question.options.map((option) => option.label).join(" · ")}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  // ---- interactive: one question at a time --------------------------------
  const question: AgentQuestion = questions[Math.min(index, questions.length - 1)];
  const multi = Boolean(question.multi_select);
  // A question with no options is an open one — the box is the answer, not a
  // choice the user has to unlock by picking "Other" first.
  const freeText = question.options.length === 0;
  const allowOther = question.allow_other !== false && !freeText;
  const current = answers[question.id];
  const pickedOther = freeText || Boolean(otherPicked[question.id]);
  const text = otherText[question.id] ?? "";
  const ready = isAnswered(current, text, pickedOther);
  const isLast = index === questions.length - 1;

  const toggle = (label: string) => {
    setAnswers((prev) => {
      const selected = prev[question.id]?.selected ?? [];
      if (multi) {
        const next = selected.includes(label)
          ? selected.filter((entry) => entry !== label)
          : [...selected, label];
        return { ...prev, [question.id]: { ...prev[question.id], selected: next } };
      }
      return { ...prev, [question.id]: { ...prev[question.id], selected: [label] } };
    });
    // Picking a listed option in a single-choice question means they are no longer
    // answering in their own words.
    if (!multi) setOtherPicked((prev) => ({ ...prev, [question.id]: false }));
  };

  const toggleOther = () => {
    setOtherPicked((prev) => {
      const next = !prev[question.id];
      // Single choice: "Other" replaces the selection, as any other option would.
      if (next && !multi) setAnswers((a) => ({ ...a, [question.id]: { ...a[question.id], selected: [] } }));
      return { ...prev, [question.id]: next };
    });
  };

  /** Collect everything into the wire shape: picked labels + typed text. */
  const collect = (): QuestionAnswers => {
    const result: QuestionAnswers = {};
    for (const item of questions) {
      const selected = answers[item.id]?.selected ?? [];
      const typed = (otherText[item.id] ?? "").trim();
      const entry: QuestionAnswer = { selected };
      if ((otherPicked[item.id] || item.options.length === 0) && typed) entry.other = typed;
      result[item.id] = entry;
    }
    return result;
  };

  const advance = () => {
    if (!ready) return;
    if (!isLast) {
      setIndex((value) => value + 1);
      return;
    }
    const result = collect();
    setCollected(result); // locks at once — a second submit would post twice
    onSubmit?.(result);
  };

  return (
    <div className="w-full max-w-full rounded-2xl border border-border bg-card p-3.5 shadow-soft">
      <div className="mb-2 flex items-center gap-1.5">
        <CircleHelpIcon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 truncate rounded-full bg-muted px-2 py-0.5 font-medium text-[11px] text-foreground/80">
          {question.header}
        </span>
        {questions.length > 1 ? (
          <span className="ml-auto shrink-0 text-muted-foreground text-xs">
            {index + 1}/{questions.length}
          </span>
        ) : null}
      </div>

      <p className="mb-2 font-medium text-sm leading-snug">{question.question}</p>
      {multi ? <p className="mb-2 text-muted-foreground text-xs">Pick as many as apply.</p> : null}

      <div className="flex flex-col gap-1.5">
        {freeText ? (
          <Textarea
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            aria-label="Your answer"
            className="min-h-16 text-sm"
            onChange={(event) => setOtherText((prev) => ({ ...prev, [question.id]: event.target.value }))}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                advance();
              }
            }}
            placeholder="Type your answer…"
            value={text}
          />
        ) : null}
        {question.options.map((option) => (
          <OptionRow
            checked={(current?.selected ?? []).includes(option.label)}
            description={option.description}
            key={option.label}
            label={option.label}
            multi={multi}
            onClick={() => toggle(option.label)}
          />
        ))}
        {allowOther ? (
          <>
            <OptionRow
              checked={pickedOther}
              label={
                <span className="inline-flex items-center gap-1.5">
                  <PencilLineIcon className="size-3.5 text-muted-foreground" />
                  Other
                </span>
              }
              multi={multi}
              onClick={toggleOther}
            />
            {pickedOther ? (
              <Textarea
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                aria-label="Your answer"
                className="min-h-16 text-sm"
                onChange={(event) => setOtherText((prev) => ({ ...prev, [question.id]: event.target.value }))}
                onKeyDown={(event) => {
                  // ⌘/Ctrl+Enter moves on, plain Enter keeps making paragraphs.
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    advance();
                  }
                }}
                placeholder="Tell me what you mean…"
                value={text}
              />
            ) : null}
          </>
        ) : null}
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        {index > 0 ? (
          <Button onClick={() => setIndex((value) => value - 1)} size="sm" variant="ghost">
            Back
          </Button>
        ) : (
          <span />
        )}
        <Button disabled={!ready} onClick={advance} size="sm">
          {isLast ? "Submit" : "Next"}
        </Button>
      </div>
    </div>
  );
}

/** One line of "Header: what they picked" — how the answers reach the agent. */
export function formatQuestionAnswers(block: QuestionsBlock, answers: QuestionAnswers): string {
  const lines = forReading(block.questions ?? []).map((question) => {
    const answer = answers[question.id];
    const parts = [...(answer?.selected ?? [])];
    if (answer?.other?.trim()) parts.push(answer.other.trim());
    return `${question.header}: ${parts.length ? parts.join(", ") : "no preference"}`;
  });
  return lines.join("\n");
}
