export type FakeAction = "delete" | "create" | "select";
export type FakeQueueItem = { id: string; action: FakeAction; path: string; status: string; message: string; operation_ids: string[]; created_at?: string; finished_at?: string | null };
export type FakeQueueSnapshot<T> = { items: FakeQueueItem[]; limit: number; active_count: number; network: T | null };
type Api = <T>(path: string, options?: RequestInit) => Promise<T>;
export const fakeQueueActive = (item: FakeQueueItem) => !["completed", "failed", "cancelled"].includes(item.status);
export const normalizedFakePath = (path: string) => "/" + path.trim().replace(/^\/+|\/+$/g, "") + (path.trim().endsWith("/") ? "/" : "");

/** Local submissions are immediate; only the short enqueue requests are serialized. */
export class FakeMainQueue<T> {
  server: FakeQueueSnapshot<T> = { items: [], limit: 10, active_count: 0, network: null };
  pending = new Map<string, FakeQueueItem>();
  error = "";
  private listeners = new Set<() => void>();
  private sending = false;
  private reading = false;
  private epoch = 0;
  private networkBusy = false;
  private outbox: string[] = [];
  private cancelled = new Map<string, FakeQueueItem>();
  private attempts = new Map<string, { count: number; retryAt: number }>();
  private siteId: string;
  private api: Api;
  private now: () => number;
  private requestTimeoutMs: number;
  constructor(siteId: string, api: Api, now = Date.now, requestTimeoutMs = 10000) { this.siteId = siteId; this.api = api; this.now = now; this.requestTimeoutMs = requestTimeoutMs; }
  private async request<R>(path: string, options?: RequestInit): Promise<R> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.api<R>(path, { ...options, signal: controller.signal }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { reject(new Error("Сервер не ответил вовремя. Проверяем состояние очереди.")); controller.abort(); }, this.requestTimeoutMs);
          (timer as unknown as { unref?: () => void }).unref?.();
        }),
      ]);
    } finally { if (timer !== undefined) clearTimeout(timer); }
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private emit() { for (const listener of this.listeners) listener(); }
  get items() { return [...this.pending.values(), ...this.server.items.filter(item => !this.pending.has(item.id))]; }
  get count() { return this.items.filter(fakeQueueActive).length; }
  busyPath(path: string) { return this.items.some(item => item.path === normalizedFakePath(path) && fakeQueueActive(item)); }
  setNetworkBusy(busy: boolean) {
    if (busy !== this.networkBusy) { this.epoch++; this.networkBusy = busy; this.server = { ...this.server, network: null }; }
  }
  private accept(snapshot: FakeQueueSnapshot<T>) {
    snapshot = { ...snapshot, items: snapshot.items.map(item => this.cancelled.get(item.id) || item) };
    this.server = this.networkBusy ? { ...snapshot, network: null } : snapshot;
    for (const item of snapshot.items) { this.pending.delete(item.id); this.attempts.delete(item.id); }
    this.emit();
  }
  async refresh() {
    if (this.reading || this.sending) return;
    this.reading = true; const epoch = this.epoch;
    try {
      const snapshot = await this.request<FakeQueueSnapshot<T>>(`/sites/${this.siteId}/network/fake-main-queue`);
      if (epoch === this.epoch && !this.sending) {
        this.error = ""; this.accept(snapshot);
        // A request interrupted before the server received it has no receipt
        // to poll. Retry the SAME id only after a successful queue read.
        for (const item of this.pending.values()) {
          if (item.status === "unconfirmed" && this.now() >= (this.attempts.get(item.id)?.retryAt || 0)) this.retry(item.id);
        }
      }
    } catch (error) { this.error = error instanceof Error ? error.message : "Не удалось проверить очередь"; this.emit(); }
    finally { this.reading = false; }
  }
  enqueue(action: FakeAction, rawPath: string) {
    const path = normalizedFakePath(rawPath);
    if (this.busyPath(path)) return false;
    if (this.count >= this.server.limit) { this.error = "В очереди уже 10 страниц."; this.emit(); return false; }
    const id = crypto.randomUUID();
    this.pending.set(id, { id, action, path, status: "submitting", message: "Добавляем в очередь…", created_at: new Date().toISOString(), operation_ids: [id] });
    this.outbox.push(id); this.epoch++; this.error = ""; this.emit(); void this.send();
    return true;
  }
  retry(id: string) {
    const item = this.pending.get(id);
    if (!item || item.status !== "unconfirmed") return;
    this.pending.set(id, { ...item, status: "submitting", message: "Проверяем постановку в очередь…" });
    this.outbox.push(id); this.epoch++; this.emit(); void this.send();
  }
  async cancel(id: string) {
    const item = this.items.find(item => item.id === id);
    if (!item || !fakeQueueActive(item) || item.status === "cancelling") return;
    this.outbox = this.outbox.filter(value => value !== id);
    this.pending.set(id, { ...item, status: "cancelling", message: "Удаляем отправку…" });
    this.epoch++; this.error = ""; this.emit();
    try {
      const snapshot = await this.request<FakeQueueSnapshot<T>>(`/sites/${this.siteId}/network/fake-main-queue/cancel`, {
        method: "POST", body: JSON.stringify({ request_id: id, action: item.action, path: item.path }),
      });
      const result = snapshot.items.find(item => item.id === id);
      if (result && !fakeQueueActive(result)) this.cancelled.set(id, result);
      this.accept(snapshot);
    } catch (error) {
      this.pending.set(id, item);
      this.error = error instanceof Error ? error.message : "Не удалось удалить отправку";
      this.emit();
    }
  }
  private async send() {
    if (this.sending) return;
    this.sending = true;
    try {
      while (this.outbox.length) {
        const id = this.outbox.shift()!; const item = this.pending.get(id);
        if (!item) continue;
        const epoch = this.epoch;
        try {
          const snapshot = await this.request<FakeQueueSnapshot<T>>(`/sites/${this.siteId}/network/fake-main-queue`, {
            method: "POST", body: JSON.stringify({ request_id: id, action: item.action, path: item.path }),
          });
          this.pending.delete(id); this.accept(epoch === this.epoch ? snapshot : { ...snapshot, network: null });
        } catch (error) {
          if (this.cancelled.has(id) || this.pending.get(id)?.status === "cancelling") continue;
          const status = (error as { statusCode?: number })?.statusCode;
          const rejected = !!status && status >= 400 && status < 500;
          const count = (this.attempts.get(id)?.count || 0) + 1;
          this.attempts.set(id, { count, retryAt: this.now() + (count === 1 ? 0 : Math.min(30000, 1000 * 2 ** Math.min(count, 5))) });
          this.pending.set(id, { ...item, status: rejected ? "failed" : "unconfirmed", message:
            rejected ? (error instanceof Error ? error.message : "Не удалось добавить задачу") : "Нет подтверждения сервера. Проверим очередь и автоматически повторим отправку…" });
          this.emit();
        }
      }
    } finally { this.sending = false; }
  }
}
