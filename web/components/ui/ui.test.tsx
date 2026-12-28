import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Segmented } from "./segmented";
import { StatusTag } from "./status-tag";
import { Tabs } from "./tabs";

describe("StatusTag", () => {
  it("shows a word and a shape, not colour alone", () => {
    const { container } = render(<StatusTag status="overdue" label="Overdue" />);
    expect(screen.getByText("Overdue")).toBeDefined();
    expect(container.querySelector("svg")).not.toBeNull();
  });
});

describe("Segmented", () => {
  it("marks the chosen option and reports a new choice", () => {
    const onChange = vi.fn();
    const options = [
      { value: "a", label: "Andhra" },
      { value: "o", label: "Odisha" },
    ];
    render(<Segmented label="Region" options={options} value="a" onChange={onChange} />);
    expect(screen.getByText("Andhra").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(screen.getByText("Odisha"));
    expect(onChange).toHaveBeenCalledWith("o");
  });
});

describe("Tabs", () => {
  it("moves with the arrow keys and wraps around", () => {
    render(
      <Tabs
        label="Case"
        tabs={[
          { id: "case", label: "Case", content: "first panel" },
          { id: "plan", label: "Plan", content: "second panel" },
        ]}
      />,
    );
    const list = screen.getByRole("tablist");
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    expect(screen.getByRole("tabpanel").textContent).toBe("second panel");
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(screen.getByRole("tabpanel").textContent).toBe("first panel");
  });
});
