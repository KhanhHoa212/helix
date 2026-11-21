import { useAuth } from "@/features/auth/AuthContext";

/**
 * BR exception: only an Admin may permanently delete an unused Program, Course or
 * Class (e.g. one created by mistake). Coordinators archive instead. The server
 * enforces the same rule; this only decides whether the action is offered.
 */
export function useCanHardDeleteAcademic(): boolean {
  return useAuth().role === "Admin";
}
