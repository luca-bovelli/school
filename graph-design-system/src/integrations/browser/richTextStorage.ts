import type { DocumentJSON } from "../../document/types";

const open = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("graph-notes-rich-text", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("notes");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
async function access(mode: IDBTransactionMode, document?: DocumentJSON) {
  const database = await open();
  try {
    return await new Promise<DocumentJSON | undefined>((resolve, reject) => {
      const transaction = database.transaction("notes", mode);
      const store = transaction.objectStore("notes");
      const request =
        mode === "readonly"
          ? store.get("prototype")
          : store.put(document, "prototype");
      transaction.oncomplete = () =>
        resolve(mode === "readonly" ? request.result : undefined);
      transaction.onabort = transaction.onerror = () =>
        reject(transaction.error || Error("Device storage is unavailable."));
    });
  } finally {
    database.close();
  }
}
export const loadRichTextNote = () => access("readonly");
export const saveRichTextNote = async (
  document: DocumentJSON,
): Promise<void> => {
  await access("readwrite", document);
};
