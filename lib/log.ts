type Event =
  | "db_connection_lost"
  | "guard_lost"
  | "request_failed"
  | "submit_failed"
  | "worker_cycle_failed"
  | "delivery_exhausted"
  | "unexpected_forwarding"
  | "health_failed";
// Never serialize exceptions, request data, addresses, tokens or mail payloads.
export function logFailure(event: Event) {
  console.error(JSON.stringify({ time: new Date().toISOString(), level: "error", event }));
}
