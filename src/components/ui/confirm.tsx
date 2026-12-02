"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  /** Styles the confirm button as destructive. */
  destructive?: boolean;
  /** Asks for a line of text, which must not be empty. */
  inputLabel?: string;
}

/** Resolves to null when cancelled, otherwise the typed text ("" when none was asked for). */
type Confirm = (options: ConfirmOptions) => Promise<string | null>;

const ConfirmContext = createContext<Confirm | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [text, setText] = useState("");
  const resolver = useRef<((value: string | null) => void) | null>(null);

  const settle = useCallback((value: string | null) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }, []);
  const confirm = useCallback<Confirm>((next) => {
    resolver.current?.(null); // a second question cancels an unanswered one
    setText("");
    setOptions(next);
    return new Promise((resolve) => {
      resolver.current = resolve;
    });
  }, []);
  const cancel = useCallback(() => settle(null), [settle]);

  const value = options?.inputLabel ? text.trim() : "";
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {options && (
        <Dialog open onClose={cancel} title={options.title} description={options.description}>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!options.inputLabel || value) settle(value);
            }}
          >
            {options.inputLabel && (
              <label className="block space-y-1.5 text-sm font-medium">
                <span>{options.inputLabel}</span>
                <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={cancel} autoFocus={!options.inputLabel}>
                Cancel
              </Button>
              <Button type="submit" variant={options.destructive ? "destructive" : "default"} disabled={Boolean(options.inputLabel) && !value}>
                {options.confirmLabel ?? "Confirm"}
              </Button>
            </div>
          </form>
        </Dialog>
      )}
    </ConfirmContext.Provider>
  );
}

/** Without a provider (isolated tests), every question counts as cancelled: the safe answer. */
export function useConfirm(): Confirm {
  return useContext(ConfirmContext) ?? (async () => null);
}
