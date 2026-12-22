// Read-only bridge for files created before the Supabase deployment.
const databaseName = 'ag-study-studio-editors';
export async function hasOldEditorStore() {
  if (!globalThis.indexedDB) return false;
  if (!indexedDB.databases) return true;
  return (await indexedDB.databases()).some(item => item.name === databaseName);
}

export async function readWorkspace(tool) {
  if (!await hasOldEditorStore()) return undefined;
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(databaseName);
    open.onupgradeneeded = () => { open.transaction.abort(); resolve(undefined); };
    open.onerror = () => reject(open.error);
    open.onblocked = () => reject(new Error('Close other copies of the previous editor and retry.'));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const read = db.transaction('workspaces', 'readonly').objectStore('workspaces').get(tool);
        read.onsuccess = () => resolve(read.result);
        read.onerror = () => reject(read.error);
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}
