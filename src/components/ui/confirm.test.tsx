import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfirmProvider, useConfirm, type ConfirmOptions } from "./confirm";

afterEach(() => cleanup());

function Ask({ options, onAnswer }: { options: ConfirmOptions; onAnswer: (v: string | null) => void }) {
  const confirm = useConfirm();
  return <button onClick={async () => onAnswer(await confirm(options))}>ask</button>;
}

function setup(options: ConfirmOptions) {
  const onAnswer = vi.fn();
  render(
    <ConfirmProvider>
      <Ask options={options} onAnswer={onAnswer} />
    </ConfirmProvider>
  );
  fireEvent.click(screen.getByText("ask"));
  return onAnswer;
}

describe("useConfirm", () => {
  it("answers only when the action is confirmed", async () => {
    const onAnswer = setup({ title: "Delete it?", confirmLabel: "Delete" });
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(""));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("treats Cancel and Escape as no", async () => {
    let onAnswer = setup({ title: "Sure?" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(null));
    cleanup();
    onAnswer = setup({ title: "Sure?" });
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith(null));
  });

  it("requires the text it asks for", async () => {
    const onAnswer = setup({ title: "Reject", confirmLabel: "Reject it", inputLabel: "Reason" });
    const button = screen.getByRole("button", { name: "Reject it" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reason"), { target: { value: " out of date " } });
    fireEvent.click(button);
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith("out of date"));
  });
});
