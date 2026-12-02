import Link from "next/link";
import { CircleHelp } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";

/** Opens the Workbooks V2 help guide in a new tab, so a workbook on screen is not lost. */
export function HelpLink() {
  return (
    <Link href="/guides/workbooks-v2" target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm", className: "gap-1.5" })}>
      <CircleHelp aria-hidden className="h-4 w-4" />
      Help
      <span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}
