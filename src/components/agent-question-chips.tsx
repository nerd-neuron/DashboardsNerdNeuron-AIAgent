"use client";

import { cn, Input } from "@momentumworld/ui-react";
import { ArrowRightIcon, PlusIcon } from "lucide-react";
import * as React from "react";

import type { AgentQuestion, QuestionAnswers } from "../types";
import { ReplyChips } from "./reply-chips";

export interface AgentQuestionChipsProps {
  /** Already rewritten for reading (`forReading`). */
  questions: AgentQuestion[];
  onSubmit: (answers: QuestionAnswers) => void;
}

/** One question, one answer, a handful of short options: a reply rather than a form. */
export function isReplyQuestion(questions: AgentQuestion[]): boolean {
  if (questions.length !== 1) return false;
  const [question] = questions;
  return (
    !question.multi_select &&
    question.options.length > 0 &&
    question.options.length <= 4 &&
    question.options.every((option) => !option.description && option.label.length <= 48)
  );
}

function Chip({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-foreground hover:bg-accent",
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

/**
 * The agent's questions in the `persona` look, the way the demo asks them: every
 * question at once, each answered by tapping a chip, "+ Add" for an answer of one's
 * own, and one button that sends them all. A single short question is simply a set
 * of replies. The answers reach the agent in the same shape the classic card sends.
 */
export function AgentQuestionChips({ onSubmit, questions }: AgentQuestionChipsProps) {
  const [picked, setPicked] = React.useState<Record<string, string[]>>({});
  const [other, setOther] = React.useState<Record<string, string>>({});
  const [adding, setAdding] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const send = (answers: QuestionAnswers) => {
    if (sent) return;
    setSent(true);
    onSubmit(answers);
  };

  if (isReplyQuestion(questions)) {
    const [question] = questions;
    const typed = (other[question.id] ?? "").trim();
    const labelId = `agent-reply-${question.id}`;
    return (
      <div
        aria-labelledby={labelId}
        className="flex w-full flex-col items-end gap-2"
        data-slot="agent-question-chips"
        role="group"
      >
        <p
          className="w-full rounded-2xl border border-border bg-card px-4 py-3 text-foreground text-sm leading-relaxed shadow-xs"
          id={labelId}
        >
          {question.question}
        </p>
        <ReplyChips
          disabled={sent}
          onPick={(label) => send({ [question.id]: { selected: [label] } })}
          options={question.options.map((option) => option.label)}
        />
        {question.allow_other !== false ? (
          adding === question.id ? (
            <form
              className="flex w-full max-w-xs items-center gap-1.5"
              onSubmit={(event) => {
                event.preventDefault();
                if (typed) send({ [question.id]: { selected: [], other: typed } });
              }}
            >
              <Input
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                aria-label="Your answer"
                className="flex-1"
                onChange={(event) => setOther((prev) => ({ ...prev, [question.id]: event.target.value }))}
                placeholder="Say it your way…"
                value={other[question.id] ?? ""}
              />
              <button
                aria-label="Send answer"
                className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
                disabled={!typed || sent}
                type="submit"
              >
                <ArrowRightIcon className="size-4" />
              </button>
            </form>
          ) : (
            <button
              className="cursor-pointer text-muted-foreground text-xs underline-offset-2 hover:text-foreground hover:underline"
              disabled={sent}
              onClick={() => setAdding(question.id)}
              type="button"
            >
              Something else
            </button>
          )
        ) : null}
      </div>
    );
  }

  const toggle = (question: AgentQuestion, label: string) => {
    setPicked((prev) => {
      const current = prev[question.id] ?? [];
      if (question.multi_select) {
        return {
          ...prev,
          [question.id]: current.includes(label) ? current.filter((entry) => entry !== label) : [...current, label],
        };
      }
      return { ...prev, [question.id]: current[0] === label ? [] : [label] };
    });
    if (!question.multi_select) setOther((prev) => ({ ...prev, [question.id]: "" }));
  };

  const answered = (question: AgentQuestion) =>
    (picked[question.id]?.length ?? 0) > 0 || (other[question.id] ?? "").trim().length > 0;
  const ready = questions.every(answered);

  const collect = (): QuestionAnswers => {
    const result: QuestionAnswers = {};
    for (const question of questions) {
      const typed = (other[question.id] ?? "").trim();
      result[question.id] = typed ? { selected: picked[question.id] ?? [], other: typed } : { selected: picked[question.id] ?? [] };
    }
    return result;
  };

  return (
    <div className="flex w-full flex-col items-end gap-3" data-slot="agent-question-chips">
      <div className="grid w-full gap-4 rounded-2xl border border-border bg-card p-4 shadow-xs @md/agent:grid-cols-2">
        {questions.map((question) => {
          const typed = other[question.id] ?? "";
          const freeText = question.options.length === 0;
          return (
            <fieldset className="min-w-0 space-y-2" key={question.id}>
              <legend className="mb-2 font-medium text-foreground text-sm leading-snug">{question.question}</legend>
              {freeText ? (
                <Input
                  aria-label={question.question}
                  onChange={(event) => setOther((prev) => ({ ...prev, [question.id]: event.target.value }))}
                  placeholder="Type your answer…"
                  value={typed}
                />
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {question.options.map((option) => (
                    <Chip
                      active={(picked[question.id] ?? []).includes(option.label)}
                      key={option.label}
                      onClick={() => toggle(question, option.label)}
                    >
                      {option.label}
                    </Chip>
                  ))}
                  {question.allow_other !== false ? (
                    adding === question.id || typed ? (
                      <Input
                        // eslint-disable-next-line jsx-a11y/no-autofocus
                        autoFocus={adding === question.id}
                        aria-label={`${question.question} — your own answer`}
                        className="h-8 w-40"
                        onBlur={() => setAdding(null)}
                        onChange={(event) => {
                          const value = event.target.value;
                          setOther((prev) => ({ ...prev, [question.id]: value }));
                          if (value && !question.multi_select) setPicked((prev) => ({ ...prev, [question.id]: [] }));
                        }}
                        placeholder="Your answer"
                        value={typed}
                      />
                    ) : (
                      <button
                        className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-1.5 text-muted-foreground text-sm hover:text-foreground"
                        onClick={() => setAdding(question.id)}
                        type="button"
                      >
                        <PlusIcon className="size-3.5" />
                        Add
                      </button>
                    )
                  ) : null}
                </div>
              )}
            </fieldset>
          );
        })}
      </div>
      <button
        className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-primary px-4 py-2.5 font-semibold text-primary-foreground text-sm shadow-xs transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        disabled={!ready || sent}
        onClick={() => send(collect())}
        type="button"
      >
        Continue
        <ArrowRightIcon aria-hidden className="size-4" />
      </button>
    </div>
  );
}
