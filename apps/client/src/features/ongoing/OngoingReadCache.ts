/** 实例独享的有界读取缓存；失败后进入冷却期，避免每次对局轮询都重试。 */
export class OngoingReadCache<T> {
  private entries = new Map<string, { value: T; expiresAt: number } | { error: unknown; expiresAt: number }>();
  private pending = new Map<string, Promise<T>>();
  private generation = 0;

  constructor(private readonly capacity = 128, private readonly failureTtlMs = 30_000) {}

  clear(): void {
    this.generation += 1;
    this.entries.clear();
    this.pending.clear();
  }

  remember(key: string, value: T, ttlMs: number): void {
    this.save(key, { value, expiresAt: Date.now() + ttlMs });
  }

  private save(key: string, entry: { value: T; expiresAt: number } | { error: unknown; expiresAt: number }): void {
    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.entries.size > this.capacity) this.entries.delete(this.entries.keys().next().value!);
  }

  read(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const cached = this.entries.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return "value" in cached ? Promise.resolve(cached.value) : Promise.reject(cached.error);
    }
    this.entries.delete(key);
    const existing = this.pending.get(key);
    if (existing) return existing;
    const generation = this.generation;
    const save = (entry: { value: T; expiresAt: number } | { error: unknown; expiresAt: number }) => {
      if (generation !== this.generation) return;
      this.save(key, entry);
    };
    const request = Promise.resolve().then(() => {
      if (generation !== this.generation) throw new DOMException("Read scope was reset", "AbortError");
      return load();
    }).then(value => {
      save({ value, expiresAt: Date.now() + ttlMs });
      return value;
    }, error => {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        save({ error, expiresAt: Date.now() + this.failureTtlMs });
      }
      throw error;
    }).finally(() => {
      if (this.pending.get(key) === request) this.pending.delete(key);
    });
    this.pending.set(key, request);
    return request;
  }
}
