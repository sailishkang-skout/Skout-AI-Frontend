import { PageSkeleton } from "@/components/layout/page-skeleton";

/** Shown inside the shell the moment a link is clicked, until the next page's code is ready. */
export default function DashboardLoading() {
  return <PageSkeleton />;
}
