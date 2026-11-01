import { createContext, useContext } from "react";
import type { ComponentProps, ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { createMonitoringApi } from "./api";
const coordinator = {
  audience: "Coordinator",
  hope: false,
  api: createMonitoringApi(),
};
const school = {
  audience: "HopeSchool",
  hope: true,
  api: createMonitoringApi(true),
};
const Context = createContext(coordinator);
export const useMonitoring = () => useContext(Context);
export function MonitoringProvider({
  hope,
  children,
}: {
  hope: boolean;
  children: ReactNode;
}) {
  return (
    <Context.Provider value={hope ? school : coordinator}>
      {children}
    </Context.Provider>
  );
}
export const monitoringRoutes = {
  program: (id: number) => `/coordinator/programs/${id}`,
  course: (id: number) => `/coordinator/courses/${id}`,
  class: (id: number) => `/coordinator/classes/${id}`,
  classStudents: (id: number) => `/coordinator/classes/${id}/students`,
  classSetup: (id: number) => `/coordinator/classes/${id}/settings`,
};
export function MonitoringEntityLink(props: ComponentProps<typeof Link>) {
  const { hope } = useMonitoring();
  const location = useLocation();
  if (hope) return <span className={props.className}>{props.children}</span>;
  return (
    <Link {...props} state={{ backTo: location.pathname + location.search }} />
  );
}
