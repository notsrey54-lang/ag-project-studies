const databaseName = 'ag-study-studio-editors';
const storeName = 'workspaces';

async function transact(mode, operation) {
  const database = await new Promise((resolve, reject) => {
    const open = indexedDB.open(databaseName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(storeName);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

export const readWorkspace = (tool) => transact('readonly', (store) => store.get(tool));
export const writeWorkspace = (tool, snapshot) => transact('readwrite', (store) => store.put(snapshot, tool));
