// Keep the analysis scope while dropping source-view pagination and sorting.
export function monitoringStudentsUrl(
  hope: boolean,
  params: URLSearchParams,
  classId: number,
) {
  const query = new URLSearchParams(params);
  ["page", "sort", "search", "studentId", "report"].forEach((key) =>
    query.delete(key),
  );
  if (
    !["Absent", "Unrecorded", "MissingWork"].includes(
      query.get("problem") ?? "",
    )
  )
    query.delete("problem");
  query.set("classId", String(classId));
  return `${hope ? "/hope-school-rep" : "/coordinator"}/monitoring/students?${query}`;
}
