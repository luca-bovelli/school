/** A host-provided storage port; document and graph code never access browser storage directly. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
