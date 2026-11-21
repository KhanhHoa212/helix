import { createContext, useContext, useMemo, type ReactNode } from "react";
import {
  buildAcademicRoutes,
  type AcademicRouteBase,
  type AcademicRoutes,
} from "./routes";

const AcademicRoutesContext = createContext<AcademicRoutes>(
  buildAcademicRoutes("/coordinator"),
);

export function AcademicRoutesProvider({
  base,
  children,
}: {
  base: AcademicRouteBase;
  children: ReactNode;
}) {
  const value = useMemo(() => buildAcademicRoutes(base), [base]);
  return (
    <AcademicRoutesContext.Provider value={value}>
      {children}
    </AcademicRoutesContext.Provider>
  );
}

export const useAcademicRoutes = () => useContext(AcademicRoutesContext);
