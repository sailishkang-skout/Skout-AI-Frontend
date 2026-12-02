import { describe, expect, it } from "vitest";
import { initials } from "./integration-card";

describe("initials", () => {
  it.each([
    ["HubSpot", "HS"],
    ["Google Calendar", "GC"],
    ["Apollo.io", "A"],
    ["Pipedrive", "P"],
    ["Unipile (LinkedIn)", "UL"],
    ["hunter", "H"],
  ])("%s is %s", (name, mark) => expect(initials(name)).toBe(mark));
});
