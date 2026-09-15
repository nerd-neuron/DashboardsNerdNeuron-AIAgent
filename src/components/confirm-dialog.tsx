"use client";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
  AlertDialogTrigger,
  Button,
} from "@momentumworld/ui-react";
import * as React from "react";

export interface ConfirmDialogProps {
  /** The element that opens the dialog (e.g. a trash button). Its own click is
   *  preserved and augmented — it just also opens the confirmation. */
  trigger: React.ReactElement;
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Destructive (red) confirm button. Default true — these are delete flows. */
  destructive?: boolean;
  onConfirm: () => void;
}

/**
 * A uikit AlertDialog confirmation wrapped around a trigger element, so a
 * destructive action (delete a conversation, delete a message) always asks first
 * instead of firing immediately or using the browser's native `confirm()`.
 * The confirm button closes the dialog and then runs `onConfirm`.
 */
export function ConfirmDialog({
  cancelLabel = "Cancel",
  confirmLabel = "Delete",
  description,
  destructive = true,
  onConfirm,
  title,
  trigger,
}: ConfirmDialogProps) {
  return (
    <AlertDialog>
      <AlertDialogTrigger render={trigger} />
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose render={<Button variant="outline" />}>{cancelLabel}</AlertDialogClose>
          <AlertDialogClose render={<Button onClick={onConfirm} variant={destructive ? "destructive" : "default"} />}>
            {confirmLabel}
          </AlertDialogClose>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
