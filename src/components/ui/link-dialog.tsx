"use client";

// B-481: the rich editor's link box. Replaces window.prompt, which showed the
// old address pre-filled in grey with no hint that clearing it removes the
// link. Same rules as before (src/lib/editor-link.ts): empty = remove the
// link, a schemeless address gets https://, anything else unusable shows
// LINK_ERROR_MESSAGE. The error now shows under the field and the box stays
// open, instead of a toast after the prompt has gone.

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { normaliseLinkInput, LINK_ERROR_MESSAGE } from "@/lib/editor-link";

export type LinkSave =
  | { kind: "set"; href: string }
  | { kind: "unlink" } // empty field while inside a link
  | { kind: "close" } // empty field and no link: nothing to do
  | { kind: "invalid" };

/** What Save does with the field's text. Pure, for tests. */
export function resolveLinkSave(raw: string, hasLink: boolean): LinkSave {
  const input = normaliseLinkInput(raw);
  if (input.kind === "cancel") return { kind: "close" }; // not reachable from a text field
  if (input.kind === "unlink") return hasLink ? { kind: "unlink" } : { kind: "close" };
  return input;
}

export interface LinkDialogActions {
  onSave: (href: string) => void;
  onRemove: () => void;
  onCancel: () => void;
  setError: (message: string | null) => void;
}

/** Runs Save: applies, removes, closes, or keeps the box open with the error. */
export function submitLink(raw: string, hasLink: boolean, actions: LinkDialogActions): void {
  const result = resolveLinkSave(raw, hasLink);
  if (result.kind === "set") actions.onSave(result.href);
  else if (result.kind === "unlink") actions.onRemove();
  else if (result.kind === "close") actions.onCancel();
  else actions.setError(LINK_ERROR_MESSAGE);
}

/** Focus the field with its text selected, so typing replaces the old address. */
export function focusAndSelect(el: Pick<HTMLInputElement, "focus" | "select"> | null): void {
  if (!el) return;
  el.focus();
  el.select();
}

export function LinkDialog({
  initialHref,
  hasLink,
  onSave,
  onRemove,
  onCancel,
  onClosed,
  initialError = null,
}: {
  /** The current link's address, or "" when the selection isn't in a link. */
  initialHref: string;
  /** True when the cursor or selection is inside an existing link: shows Remove link. */
  hasLink: boolean;
  onSave: (href: string) => void;
  onRemove: () => void;
  onCancel: () => void;
  /** Called instead of Radix's focus return, so the caller can refocus the editor. */
  onClosed?: () => void;
  /** Tests only: render with the error line showing. */
  initialError?: string | null;
}) {
  const [value, setValue] = useState(initialHref);
  const [error, setError] = useState<string | null>(initialError);
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent
        title="Link"
        size="sm"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          focusAndSelect(inputRef.current);
        }}
        onCloseAutoFocus={(e) => {
          if (!onClosed) return;
          e.preventDefault();
          onClosed();
        }}
      >
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submitLink(value, hasLink, { onSave, onRemove, onCancel, setError });
          }}
        >
          <DialogBody>
            <Input
              ref={inputRef}
              label="Web address"
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="https://example.com"
              value={value}
              error={error ?? undefined}
              onChange={(e) => {
                setValue(e.target.value);
                if (error) setError(null);
              }}
              // Phone: 44px like the neighbouring fields (the new look's 36px rule is unlayered, hence !).
              className="max-md:!h-11"
            />
          </DialogBody>
          <DialogFooter>
            {hasLink && (
              <Button type="button" variant="secondary" className="text-destructive sm:mr-auto" onClick={onRemove}>
                Remove link
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
