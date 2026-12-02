import {fakeQueueActive, type FakeQueueItem} from "./fakeMainQueue";

type Snapshot = {
  fake_main_enabled?: boolean; fake_main_current?: string; fake_main_paths?: string[];
  operations: {action: string; status: string; created_at: string}[];
};

export function fakeSaveFeedback(items: FakeQueueItem[], snapshot: Snapshot) {
  const latest = [...items].sort((a,b) => (b.created_at || "").localeCompare(a.created_at || ""))[0];
  const item = items.find(fakeQueueActive) || latest;
  if (!item || item.status === "cancelled") return {state: "idle" as const, version: ""};
  if (fakeQueueActive(item)) return {state: "saving" as const, version: item.id};
  if (item.status === "failed") {
    const confirmedLater = (actions: string[]) => snapshot.operations.some(operation => operation.status === "confirmed"
      && actions.includes(operation.action)
      && Date.parse(operation.created_at) > Date.parse(item.finished_at || item.created_at || ""));
    const matches = item.action === "delete" ? !snapshot.fake_main_paths?.includes(item.path)
      : snapshot.fake_main_enabled && snapshot.fake_main_current === item.path && snapshot.fake_main_paths?.includes(item.path);
    const correctedLater = matches && confirmedLater(["create_fake_main", "select_fake_main", "alternates"]);
    // A real page may deliberately replace a configured synthetic route. Once a
    // later fake-settings change is confirmed with dynamic routes off, its old
    // rejected create is no longer an error in the current disabled settings.
    const retiredRealPageConflict = item.action === "create"
      && item.message.trim() === "По этому пути уже есть обычная страница. Выберите другой путь."
      && snapshot.fake_main_enabled === false
      && snapshot.fake_main_current === item.path && snapshot.fake_main_paths?.includes(item.path)
      && confirmedLater(["select_fake_main"]);
    // Keep the failed attempt in history. A later confirmed manual correction is
    // current state, not retroactive success of that failed request.
    if (correctedLater || retiredRealPageConflict) return {state: "idle" as const, version: item.id};
    return {state: "error" as const, version: item.id, error: item.message};
  }
  return {state: "saved" as const, version: item.id};
}
