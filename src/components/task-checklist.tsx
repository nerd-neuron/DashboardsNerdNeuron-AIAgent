"use client";

import { Checkbox, cn, Spinner } from "@nerdneuron/ui-react";
import { ListChecksIcon } from "lucide-react";
import * as React from "react";

import type { TaskItem } from "../types";

/**
 * A read-only checklist of the steps the agent is working through (Claude-style
 * to-dos). The user cannot toggle items — the agent drives the state via the
 * `update_tasks` tool.
 */
export function TaskChecklist({ tasks }: { tasks: TaskItem[] }) {
  if (!tasks || tasks.length === 0) return null;
  const done = tasks.filter((task) => task.status === "done").length;

  return (
    <div className="w-full max-w-full rounded-2xl border border-border bg-card p-3.5 shadow-soft">
      <div className="mb-2 flex items-center gap-1.5 font-medium text-sm">
        <ListChecksIcon className="size-4 text-muted-foreground" />
        Tasks
        <span className="ml-auto text-muted-foreground text-xs">
          {done}/{tasks.length}
        </span>
      </div>
      <ul className="flex flex-col gap-1.5">
        {tasks.map((task, index) => (
          <li className="flex items-center gap-2 text-sm" key={`${index}-${task.title}`}>
            {task.status === "in_progress" ? (
              <span className="flex size-4 shrink-0 items-center justify-center [&_svg]:size-3.5">
                <Spinner />
              </span>
            ) : (
              <Checkbox
                aria-hidden
                checked={task.status === "done"}
                className="pointer-events-none shrink-0"
                readOnly
                tabIndex={-1}
              />
            )}
            <span
              className={cn(
                "min-w-0",
                task.status === "done" && "text-muted-foreground line-through",
                task.status === "in_progress" && "font-medium",
              )}
            >
              {task.title}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
