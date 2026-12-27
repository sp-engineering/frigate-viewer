export const PAGE_SIZE = 100;

// Each refresh owns a separate cursor and set of IDs, including deleted rows.
export class EventPager<T extends {id: string; start_time: number}> {
  private readonly seen = new Set<string>();
  private before?: number;
  private busy = false;
  private finished = false;

  async next(fetchPage: (before?: number) => Promise<T[]>) {
    // FlatList can call onEndReached again before React commits an update.
    if (this.busy || this.finished) {
      return;
    }

    this.busy = true;
    try {
      const before = this.before;
      const page = await fetchPage(before);
      if (
        !Array.isArray(page) ||
        page.some(item => !item?.id || !Number.isFinite(item.start_time))
      ) {
        throw new Error('Invalid events response');
      }

      const fresh = page
        .filter(item => {
          if (
            this.seen.has(item.id) ||
            (before !== undefined && item.start_time >= before)
          ) {
            return false;
          }
          this.seen.add(item.id);
          return true;
        })
        .sort((a, b) => b.start_time - a.start_time);

      this.finished = page.length < PAGE_SIZE || fresh.length === 0;
      if (fresh.length) {
        this.before = fresh[fresh.length - 1].start_time;
      }
      return fresh;
    } finally {
      this.busy = false;
    }
  }
}
