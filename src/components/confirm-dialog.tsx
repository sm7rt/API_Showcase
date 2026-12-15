"use client";

/**
 * CORE-5.5, 5.6: confirm a write or destructive action before it runs.
 * A destructive action on a production environment also needs the
 * environment id typed in (design §6, "Confirmation").
 */
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionKind, ProviderRequest } from "@/core/provider";
import { RequestPreview } from "./request-preview";

export function needsConfirmation(kind: ActionKind): boolean {
  return kind !== "read";
}

/** The word to type before Run is enabled, or undefined when none is needed. */
export function confirmWord(kind: ActionKind, environment: { id: string; production: boolean }): string | undefined {
  return kind === "destructive" && environment.production ? environment.id : undefined;
}

export interface ConfirmDialogProps {
  open: boolean;
  actionName: string;
  kind: ActionKind;
  request: ProviderRequest;
  environment: { id: string; label: string; production: boolean };
  onConfirm(): void;
  onCancel(): void;
}

export function ConfirmDialog(props: ConfirmDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={(open) => !open && props.onCancel()}>
      {/* Remounts the body each time it opens, so the typed word starts empty. */}
      {props.open && <ConfirmBody {...props} />}
    </Dialog>
  );
}

function ConfirmBody({ actionName, kind, request, environment, onConfirm, onCancel }: ConfirmDialogProps) {
  const word = confirmWord(kind, environment);
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const destructive = kind === "destructive";
  const ready = word === undefined || typed.trim() === word;

  return (
    <DialogContent className={destructive ? "ring-2 ring-destructive sm:max-w-lg" : "sm:max-w-lg"}>
      <DialogHeader>
        <DialogTitle className={destructive ? "text-destructive" : undefined}>Run “{actionName}”?</DialogTitle>
        <DialogDescription>
          {destructive
            ? `This action is destructive and cannot be undone. It runs against ${environment.label}.`
            : `This action changes data in ${environment.label}.`}
        </DialogDescription>
      </DialogHeader>
      <RequestPreview request={request} />
      {word !== undefined && (
        <div className="flex flex-col gap-2">
          <Label htmlFor={inputId}>
            Type <code className="font-mono font-semibold">{word}</code> to confirm
          </Label>
          <Input
            id={inputId}
            value={typed}
            autoComplete="off"
            autoFocus
            onChange={(e) => setTyped(e.target.value)}
          />
        </div>
      )}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant={destructive ? "destructive" : "default"} disabled={!ready} onClick={onConfirm}>
          Run
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
