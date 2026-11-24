import { useAuth } from "@/features/auth/AuthContext";

/**
 * Deleting a program, a course or a class together with everything under it is open to Admin and Coordinator
 * (unlike deleting an unused record, which stays Admin only), and a Coordinator may delete any of them, not only
 * the ones they run. The server enforces the same roles; this only decides whether the action is offered.
 */
export function useCanDeleteWithContents(): boolean {
  const role = useAuth().role;
  return role === "Admin" || role === "Coordinator";
}

/**
 * The "delete with all content" action is offered when the record has content, and also to anyone who cannot use
 * the plain delete of an unused record, so no one is left without a way to delete a record they may delete.
 */
export function offersDeleteWithContents(
  canDeleteWithContents: boolean,
  canHardDelete: boolean,
  hasContent: boolean,
): boolean {
  return canDeleteWithContents && (hasContent || !canHardDelete);
}
