import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

// B-458: the founder diligence page's "complete" line matches the diligence-complete
// email ("All done" / "We're reviewing"). Source read, since the page is a client page.
const page = readFileSync(join(__dirname, "..", "..", "app/diligence/page.tsx"), "utf-8");

describe("diligence page complete wording", () => {
  it("uses the approved sentence (&apos; renders as a straight apostrophe)", () => {
    expect(page).toContain("All done. We&apos;re reviewing your documents and will be in touch soon.");
  });

  it("no longer has the old exclamation wording", () => {
    expect(page).not.toContain("All done!");
    expect(page).not.toContain("We are reviewing");
  });
});
