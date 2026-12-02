import type { ReactNode } from "react";
import { SmallScreenNotice } from "@/components/workbooks-v2/small-screen-notice";

/** Every Workbooks V2 page says so when the screen is narrower than the grid is designed for (WB2-081). */
export default function WorkbooksV2Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <SmallScreenNotice />
      {children}
    </>
  );
}
