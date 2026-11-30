/**
 * The start screens of the installed app on an iPhone and an iPad: Android draws one from
 * the manifest (the icon on `background_color`), Apple's devices show a picture of exactly
 * their screen's size, or nothing: black for as long as the first page takes, three seconds
 * on a cold start (30 November 2026). One per screen: upright for a phone (the app is held
 * upright), both ways for an iPad, which turns. Drawn by `npm run icons:build` into
 * `public/startup/`, named by their size in pixels.
 */
export const STARTUP_SCREENS: readonly {
  width: number;
  height: number;
  ratio: number;
  /** An iPad: it is also held across, and needs a picture for that. */
  turns?: true;
}[] = [
  { width: 440, height: 956, ratio: 3 }, // 16 and 17 Pro Max
  { width: 420, height: 912, ratio: 3 }, // Air
  { width: 402, height: 874, ratio: 3 }, // 16 Pro, 17, 17 Pro
  { width: 430, height: 932, ratio: 3 }, // 14 Pro Max, 15 Plus and Pro Max, 16 Plus
  { width: 393, height: 852, ratio: 3 }, // 14 Pro, 15, 15 Pro, 16
  { width: 428, height: 926, ratio: 3 }, // 12 and 13 Pro Max, 14 Plus
  { width: 390, height: 844, ratio: 3 }, // 12, 13, 14, 16e
  { width: 375, height: 812, ratio: 3 }, // X, XS, 11 Pro, 12 and 13 mini
  { width: 414, height: 896, ratio: 3 }, // XS Max, 11 Pro Max
  { width: 414, height: 896, ratio: 2 }, // XR, 11
  { width: 414, height: 736, ratio: 3 }, // 6 to 8 Plus
  { width: 375, height: 667, ratio: 2 }, // 6 to 8, SE
  { width: 1032, height: 1376, ratio: 2, turns: true }, // iPad Pro 13" (M4)
  { width: 1024, height: 1366, ratio: 2, turns: true }, // iPad Pro 12.9", Air 13"
  { width: 834, height: 1210, ratio: 2, turns: true }, // iPad Pro 11" (M4)
  { width: 834, height: 1194, ratio: 2, turns: true }, // iPad Pro 11"
  { width: 820, height: 1180, ratio: 2, turns: true }, // iPad Air 10.9" and 11", iPad 10.9"
  { width: 834, height: 1112, ratio: 2, turns: true }, // iPad Air 10.5", Pro 10.5"
  { width: 810, height: 1080, ratio: 2, turns: true }, // iPad 10.2"
  { width: 768, height: 1024, ratio: 2, turns: true }, // iPad 9.7", mini 5
  { width: 744, height: 1133, ratio: 2, turns: true }, // iPad mini 6 and 7
];

/**
 * The picture's address and the screen it is for, as the page's metadata names them. A
 * device's width and height are those of the upright screen, also while it is held across.
 */
export function startupImages() {
  return STARTUP_SCREENS.flatMap(({ width, height, ratio, turns }) => {
    const screen = `(device-width: ${width}px) and (device-height: ${height}px) and (-webkit-device-pixel-ratio: ${ratio})`;
    const upright = {
      url: `/startup/${width * ratio}x${height * ratio}.png`,
      media: `${screen} and (orientation: portrait)`,
    };
    if (!turns) return [upright];
    const across = {
      url: `/startup/${height * ratio}x${width * ratio}.png`,
      media: `${screen} and (orientation: landscape)`,
    };
    return [upright, across];
  });
}
