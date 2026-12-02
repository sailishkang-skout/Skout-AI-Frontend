import { useNarrowScreen, FULL_GRID_WIDTH } from "./use-narrow-screen";
import { useWorkbookPermissions } from "./workbook-permissions";

export const SMALL_SCREEN_EDITING = `Editing needs a screen ${FULL_GRID_WIDTH}px or wider.`;

/**
 * What Workbooks V2 offers right now: what the person may do (`mayEdit`, `mayRun`), and what this screen lets them do
 * (`canEdit`, `canRun`). Below the full width workbooks are view-only (Workbooks PRD UX-6). That is a matter of layout,
 * not of access: the API decides permission on every request, whatever the screen.
 */
export function useWorkbookAccess() {
  const { canEdit, canRun, known } = useWorkbookPermissions();
  const viewOnly = useNarrowScreen();
  return { known, viewOnly, mayEdit: canEdit, mayRun: canRun, canEdit: canEdit && !viewOnly, canRun: canRun && !viewOnly };
}

/** Why something can't be changed here: the screen if it is too narrow, otherwise what is said about permission. */
export function useEditHint(permission: string): string {
  return useNarrowScreen() ? SMALL_SCREEN_EDITING : permission;
}
