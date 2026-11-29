import { cookies } from "next/headers";
import { TABLET_COOKIE } from "@/lib/tablet";

/**
 * Whether the page is drawn for a screen to plan on (an iPad or a laptop), as the device
 * said in its cookie. Without the cookie it is a phone: the lean page is the one that is
 * never wrong to send.
 */
export async function onTablet(): Promise<boolean> {
  return (await cookies()).get(TABLET_COOKIE)?.value === "1";
}
