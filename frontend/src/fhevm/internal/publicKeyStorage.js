import { openDB } from "idb";

let __dbPromise = undefined;

async function _getDB() {
  if (__dbPromise) return __dbPromise;
  if (typeof window === "undefined") return undefined;
  __dbPromise = openDB("fhevm", 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("paramsStore")) {
        db.createObjectStore("paramsStore", { keyPath: "acl" });
      }
      if (!db.objectStoreNames.contains("publicKeyStore")) {
        db.createObjectStore("publicKeyStore", { keyPath: "acl" });
      }
    },
  });
  return __dbPromise;
}

export async function publicKeyStorageGet(aclAddress) {
  const db = await _getDB();
  if (!db) return { publicParams: null };
  let storedPublicKey = null;
  try {
    const pk = await db.get("publicKeyStore", aclAddress);
    if (pk?.value) storedPublicKey = pk.value;
  } catch {}
  let storedPublicParams = null;
  try {
    const pp = await db.get("paramsStore", aclAddress);
    if (pp?.value) storedPublicParams = pp.value;
  } catch {}
  const publicKeyData = storedPublicKey?.publicKey;
  const publicKeyId = storedPublicKey?.publicKeyId;
  const publicParams = storedPublicParams ? { "2048": storedPublicParams } : null;
  let publicKey = undefined;
  if (publicKeyId && publicKeyData) {
    publicKey = { id: publicKeyId, data: publicKeyData };
  }
  return { ...(publicKey !== undefined && { publicKey }), publicParams };
}

export async function publicKeyStorageSet(aclAddress, publicKey, publicParams) {
  const db = await _getDB();
  if (!db) return;
  if (publicKey) {
    await db.put("publicKeyStore", { acl: aclAddress, value: publicKey });
  }
  if (publicParams) {
    await db.put("paramsStore", { acl: aclAddress, value: publicParams });
  }
}


