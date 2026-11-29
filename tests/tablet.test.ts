import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TABLET_MEDIA } from "@/lib/tablet";

describe("the line between a phone and a screen to plan on", () => {
  it("is the same for the server's cookie and the stylesheet's `tablet`", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    expect(css).toContain(`@custom-variant tablet (@media ${TABLET_MEDIA});`);
  });
});
