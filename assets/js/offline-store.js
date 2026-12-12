
/* =========================================================
   SAINO — OFFLINE DATA STORE
   Version: 1.0.0

   PURPOSE:
   - User-specific IndexedDB storage
   - Offline data persistence
   - Feature-based data separation
   - Account isolation
   - Optional record expiration

   SECURITY:
   - Never store passwords or authentication tokens.
   - Every record belongs to one authenticated user.
   - Signed media URLs should not be treated as permanent.
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoOfflineStore) return;

  const DB_NAME = "saino-offline-data";
  const DB_VERSION = 1;
  const STORE_NAME = "records";

  const FEATURES = new Set([
    "chat",
    "friends",
    "feed",
    "stories",
    "profile",
    "settings"
  ]);

  let databasePromise = null;
  let activeUserId;

  function normalize(value) {
    return String(value || "").trim();
  }

  function getUserId() {
    if (activeUserId !== undefined) {
      return activeUserId;
    }

    return normalize(
      global.KSKSupabaseAuth?.getUser?.()?.id
    ) || null;
  }

  function makeId(userId, feature, recordKey) {
    return [
      userId,
      feature,
      recordKey
    ].join("::");
  }

  function validate(feature, recordKey) {
    if (!FEATURES.has(feature)) {
      throw new Error(
        "Invalid Saino offline feature."
      );
    }

    if (
      !recordKey ||
      recordKey.length > 250
    ) {
      throw new Error(
        "Invalid offline record key."
      );
    }
  }

  /* =====================================================
     DATABASE
  ===================================================== */

  function openDatabase() {
    if (!global.indexedDB) {
      return Promise.reject(
        new Error("IndexedDB is not supported.")
      );
    }

    if (databasePromise) {
      return databasePromise;
    }

    databasePromise = new Promise((resolve, reject) => {
      const request = global.indexedDB.open(
        DB_NAME,
        DB_VERSION
      );

      request.onupgradeneeded = event => {
        const db = event.target.result;

        let store;

        if (!db.objectStoreNames.contains(STORE_NAME)) {
          store = db.createObjectStore(
            STORE_NAME,
            { keyPath: "id" }
          );
        } else {
          store = event.target.transaction
            .objectStore(STORE_NAME);
        }

        if (!store.indexNames.contains("userId")) {
          store.createIndex(
            "userId",
            "userId",
            { unique: false }
          );
        }

        if (!store.indexNames.contains("userFeature")) {
          store.createIndex(
            "userFeature",
            "userFeature",
            { unique: false }
          );
        }
      };

      request.onsuccess = () => {
        const db = request.result;

        db.onversionchange = () => {
          db.close();
          databasePromise = null;
        };

        resolve(db);
      };

      request.onerror = () => {
        databasePromise = null;
        reject(request.error);
      };

      request.onblocked = () => {
        console.warn(
          "Saino Offline Store: database upgrade is blocked."
        );
      };
    });

    return databasePromise;
  }

  /* =====================================================
     TRANSACTION HELPER
  ===================================================== */

  async function transact(mode, callback) {
    const db = await openDatabase();

    return new Promise((resolve, reject) => {
      let transaction;
      let request;

      try {
        transaction = db.transaction(
          STORE_NAME,
          mode
        );

        const store = transaction.objectStore(
          STORE_NAME
        );

        request = callback(store);

      } catch (error) {
        reject(error);
        return;
      }

      transaction.oncomplete = () => {
        resolve(
          request && "result" in request
            ? request.result
            : true
        );
      };

      transaction.onerror = () => {
        reject(
          transaction.error ||
          new Error("Offline database transaction failed.")
        );
      };

      transaction.onabort = () => {
        reject(
          transaction.error ||
          new Error("Offline database transaction aborted.")
        );
      };
    });
  }

  /* =====================================================
     SAVE RECORD
  ===================================================== */

  async function put(feature, recordKey, data, options = {}) {
    try {
      const userId = getUserId();
      const key = normalize(recordKey);

      if (!userId) return false;

      validate(feature, key);

      if (data === undefined) return false;

      const now = Date.now();
      const ttl = Number(options.ttl);

      const expiresAt =
        Number.isFinite(ttl) && ttl > 0
          ? now + ttl
          : null;

      await transact("readwrite", store => {
        return store.put({
          id: makeId(userId, feature, key),
          userId,
          feature,
          recordKey: key,
          userFeature: userId + "::" + feature,
          data,
          savedAt: now,
          expiresAt
        });
      });

      return true;

    } catch (error) {
      console.warn(
        "Saino Offline Store: save failed.",
        error
      );

      return false;
    }
  }

  /* =====================================================
     READ ONE RECORD
  ===================================================== */

  async function get(feature, recordKey) {
    try {
      const userId = getUserId();
      const key = normalize(recordKey);

      if (!userId) return null;

      validate(feature, key);

      const record = await transact(
        "readonly",
        store => store.get(
          makeId(userId, feature, key)
        )
      );

      if (!record) return null;

      if (
        record.expiresAt &&
        Date.now() >= record.expiresAt
      ) {
        await remove(feature, key);
        return null;
      }

      return record.data;

    } catch (error) {
      console.warn(
        "Saino Offline Store: read failed.",
        error
      );

      return null;
    }
  }

  /* =====================================================
     READ ALL RECORDS OF A FEATURE
  ===================================================== */

  async function getAll(feature) {
    try {
      const userId = getUserId();

      if (!userId) return [];

      validate(feature, "all");

      const records = await transact(
        "readonly",
        store => store.index("userFeature").getAll(
          userId + "::" + feature
        )
      );

      const now = Date.now();
      const valid = [];

      for (const record of records || []) {
        if (
          record.expiresAt &&
          now >= record.expiresAt
        ) {
          await remove(feature, record.recordKey);
          continue;
        }

        valid.push({
          key: record.recordKey,
          data: record.data,
          savedAt: record.savedAt
        });
      }

      return valid;

    } catch (error) {
      console.warn(
        "Saino Offline Store: list failed.",
        error
      );

      return [];
    }
  }

  /* =====================================================
     REMOVE ONE RECORD
  ===================================================== */

  async function remove(feature, recordKey) {
    try {
      const userId = getUserId();
      const key = normalize(recordKey);

      if (!userId) return false;

      validate(feature, key);

      await transact("readwrite", store => {
        return store.delete(
          makeId(userId, feature, key)
        );
      });

      return true;

    } catch (error) {
      console.warn(
        "Saino Offline Store: remove failed.",
        error
      );

      return false;
    }
  }

  /* =====================================================
     CLEAR ONE FEATURE FOR CURRENT USER
  ===================================================== */

  async function clearFeature(feature) {
    try {
      const userId = getUserId();

      if (!userId) return false;

      validate(feature, "all");

      await transact("readwrite", store => {
        const request = store.index("userFeature").openCursor(
          userId + "::" + feature
        );

        request.onsuccess = () => {
          const cursor = request.result;

          if (!cursor) return;

          cursor.delete();
          cursor.continue();
        };

        return request;
      });

      return true;

    } catch (error) {
      console.warn(
        "Saino Offline Store: feature cleanup failed.",
        error
      );

      return false;
    }
  }

  /* =====================================================
     CLEAR ALL DATA FOR A SPECIFIC USER
     Intended for confirmed account deletion.
  ===================================================== */

  async function clearUser(userId) {
    try {
      const id = normalize(userId);

      if (!id) return false;

      await transact("readwrite", store => {
        const request = store.index("userId").openCursor(id);

        request.onsuccess = () => {
          const cursor = request.result;

          if (!cursor) return;

          cursor.delete();
          cursor.continue();
        };

        return request;
      });

      return true;

    } catch (error) {
      console.warn(
        "Saino Offline Store: user cleanup failed.",
        error
      );

      return false;
    }
  }

  /* =====================================================
     AUTHENTICATION ISOLATION
  ===================================================== */

  global.addEventListener("ksk:auth-change", event => {
    const user = event.detail?.user || null;

    activeUserId = user?.id
      ? normalize(user.id)
      : null;
  });

  /* =====================================================
     PUBLIC API
  ===================================================== */

  global.SainoOfflineStore = Object.freeze({
    put,
    get,
    getAll,
    remove,
    clearFeature,
    clearUser,

    getActiveUserId() {
      return getUserId();
    },

    isAvailable() {
      return Boolean(global.indexedDB);
    }
  });

})(window);
