// Compose v2 can return JSON lines or a JSON array. Never forward raw output.
export function serviceFailures(output: string) {
  const services = ["db", "app", "worker", "maintenance", "scanner", "proxy"];
  const rows = output.trim().startsWith("[")
    ? JSON.parse(output)
    : output
        .trim()
        .split(/\r?\n/)
        .filter(Boolean)
        .map((line) => JSON.parse(line));
  if (!Array.isArray(rows)) throw Error("Invalid Compose status");
  return services.filter((name) => {
    const instances = rows.filter((row) => row.Service === name);
    return (
      !instances.length ||
      instances.some(
        (row) =>
          row.State !== "running" ||
          (["proxy", "scanner"].includes(name) && !row.Health ? false : row.Health !== "healthy"),
      )
    );
  });
}

export function notification(previous: string, current: string) {
  if (previous === current) return "";
  if (current) return "Check services: " + current;
  return "All monitored services have recovered.";
}

export function driveFresh(time: number, now = Date.now()) {
  return time > 0 && now >= time && now - time < 36 * 3600000;
}
