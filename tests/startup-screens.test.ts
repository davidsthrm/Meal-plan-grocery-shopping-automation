import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STARTUP_SCREENS, startupImages } from "@/lib/startup-screens";

describe("the start pictures of the installed app", () => {
  it("has a drawn picture for every screen it names (npm run icons:build)", () => {
    const missing = startupImages()
      .map((image) => `public${image.url}`)
      .filter((file) => !existsSync(file));
    expect(missing).toEqual([]);
  });

  it("names an iPad's screen upright and across, a phone's upright only", () => {
    const images = startupImages();
    const turning = STARTUP_SCREENS.filter((screen) => screen.turns).length;
    expect(images).toHaveLength(STARTUP_SCREENS.length + turning);
    const mini = images.filter((image) => image.media.includes("device-width: 744px"));
    expect(mini).toEqual([
      {
        url: "/startup/1488x2266.png",
        media:
          "(device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)",
      },
      {
        url: "/startup/2266x1488.png",
        media:
          "(device-width: 744px) and (device-height: 1133px) and (-webkit-device-pixel-ratio: 2) and (orientation: landscape)",
      },
    ]);
  });
});
