import { humanizeLabel } from "./label";
import type { AgentQuestion } from "./types";

/** An option the card already provides. Two "Other" rows means one that does nothing. */
const REDUNDANT_OTHER = /^(other|something else|none of (these|the above)|custom)\b/i;

/**
 * The questions as a person should read them: labels rewritten out of
 * `snake_case`, the model's own duplicate "Other" dropped, sentence-cased text.
 */
export function forReading(questions: AgentQuestion[]): AgentQuestion[] {
  return questions.map((question) => ({
    ...question,
    header: humanizeLabel(question.header ?? ""),
    options: (question.options ?? [])
      .filter((option) => !REDUNDANT_OTHER.test(option.label ?? ""))
      .map((option) => ({ ...option, label: humanizeLabel(option.label ?? "") })),
    question: question.question ? question.question[0].toUpperCase() + question.question.slice(1) : "",
  }));
}

