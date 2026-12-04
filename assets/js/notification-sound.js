
/* Saino — notification sound, vibration and per-device sound preferences */
(function (global) {
  "use strict";

  if (global.SainoNotificationSound) return;

  const MODE_KEY = "saino.notification.mode";
  const SOUND_KEY = "saino.notification.sound";
  const DB_NAME = "saino-notification-preferences";
  const DB_STORE = "audio";
  const CUSTOM_SOUND_ID = "custom-sound";
  const MAX_CUSTOM_BYTES = 5 * 1024 * 1024;
  const TABLE = "user_notifications";

  const SOUNDS = Object.freeze({
    "water-drop": {
      label: "Water Drop",
      url: "assets/sounds/Water%20Drop.mp3"
    },
    whistle: {
      label: "Whistle",
      url: "assets/sounds/Whistle.mp3"
    },
    eagle: {
      label: "Eagle",
      url: "assets/sounds/Eagle.mp3"
    },
    "oh-no": {
      label: "Oh No",
      url: "assets/sounds/Oh%20No.mp3"
    }
  });

  const state = {
    mode: "sound",
    sound: "water-drop",
    unlocked: false,
    audio: null,
    customBlob: null,
    customUrl: "",
    recent: new Map(),
    dbPromise: null
  };

  function readStorage(key, fallback) {
    try {
      return global.localStorage.getItem(key) || fallback;
    } catch (_) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      global.localStorage.setItem(key, value);
      return true;
    } catch (error) {
      console.warn(
        "Saino notification preference could not be saved:",
        error
      );
      return false;
    }
  }

  function validMode(value) {
    return ["sound", "vibration", "silent"].includes(value)
      ? value
      : "sound";
  }

  function validSound(value) {
    return (
      Object.prototype.hasOwnProperty.call(SOUNDS, value) ||
      value === "custom"
    );
  }

  function openDatabase() {
    if (state.dbPromise) return state.dbPromise;

    state.dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(
          new Error(
            "यो ब्राउजरमा custom sound सुरक्षित गर्ने सुविधा छैन।"
          )
        );
        return;
      }

      const request = global.indexedDB.open(DB_NAME, 1);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, {
            keyPath: "id"
          });
        }
      };

      request.onsuccess = () => resolve(request.result);

      request.onerror = () => reject(
        request.error ||
        new Error("Sound storage खोल्न सकिएन।")
      );

      request.onblocked = () => reject(
        new Error("Sound storage अर्को tab मा व्यस्त छ।")
      );
    });

    return state.dbPromise;
  }

  async function readCustomSound() {
    if (state.customBlob) return state.customBlob;

    try {
      const db = await openDatabase();

      const record = await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const request = tx
          .objectStore(DB_STORE)
          .get(CUSTOM_SOUND_ID);

        request.onsuccess = () => resolve(
          request.result || null
        );

        request.onerror = () => reject(request.error);
      });

      state.customBlob = record?.blob || null;

      return state.customBlob;

    } catch (error) {
      console.warn(
        "Saino custom sound could not be loaded:",
        error
      );

      return null;
    }
  }

  async function persistCustomSound(file) {
    if (!(file instanceof Blob) || !file.size) {
      throw new Error("मान्य अडियो फाइल छान्नुहोस्।");
    }

    if (file.size > MAX_CUSTOM_BYTES) {
      throw new Error(
        "Custom sound 5 MB भन्दा सानो हुनुपर्छ।"
      );
    }

    const name = String(file.name || "").toLowerCase();
    const type = String(file.type || "").toLowerCase();

    const allowedType =
      /^audio\/(mpeg|mp3|wav|x-wav|ogg|aac|mp4|webm|3gpp|flac)$/i
        .test(type);

    const allowedExt =
      /\.(mp3|wav|ogg|aac|m4a|webm|3gp|flac)$/i
        .test(name);

    if (!allowedType && !allowedExt) {
      throw new Error(
        "MP3, WAV, OGG, M4A वा AAC अडियो फाइल मात्र राख्न मिल्छ।"
      );
    }

    const db = await openDatabase();

    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");

      tx.objectStore(DB_STORE).put({
        id: CUSTOM_SOUND_ID,
        blob: file,
        name: String(file.name || "My sound").slice(0, 100),
        type: type || "audio/mpeg",
        updatedAt: Date.now()
      });

      tx.oncomplete = resolve;

      tx.onerror = () => reject(
        tx.error ||
        new Error("Custom sound सुरक्षित गर्न सकिएन।")
      );

      tx.onabort = () => reject(
        tx.error ||
        new Error("Custom sound सुरक्षित गर्ने काम रद्द भयो।")
      );
    });

    state.customBlob = file;
    state.sound = "custom";

    writeStorage(SOUND_KEY, "custom");

    clearCustomUrl();

    return getSettings();
  }

  function clearCustomUrl() {
    if (state.customUrl) {
      try {
        URL.revokeObjectURL(state.customUrl);
      } catch (_) {}
    }

    state.customUrl = "";

    if (state.audio) {
      state.audio.pause();
      state.audio = null;
    }
  }

  function notifyPreferenceChange() {
    global.dispatchEvent(
      new CustomEvent(
        "saino:notification-preferences-change",
        {
          detail: getSettings()
        }
      )
    );
  }

  function getSettings() {
    return Object.freeze({
      mode: state.mode,
      sound: state.sound,
      customSoundAvailable: Boolean(state.customBlob),
      soundOptions: Object.keys(SOUNDS).map(id => ({
        id,
        label: SOUNDS[id].label
      }))
    });
  }

  async function getAudioSource() {
    if (state.sound === "custom") {
      const blob = await readCustomSound();

      if (!blob) {
        throw new Error(
          "Custom sound भेटिएन। फेरि अपलोड गर्नुहोस्।"
        );
      }

      if (!state.customUrl) {
        state.customUrl = URL.createObjectURL(blob);
      }

      return state.customUrl;
    }

    const sound =
      SOUNDS[state.sound] || SOUNDS["water-drop"];

    return sound.url;
  }

  async function unlock() {
    state.unlocked = true;
    return true;
  }

  async function play() {
    if (state.mode !== "sound" || !state.unlocked) {
      return false;
    }

    try {
      const source = await getAudioSource();

      if (!state.unlocked || state.mode !== "sound") {
        return false;
      }

      if (state.audio) {
        state.audio.pause();
        state.audio.currentTime = 0;
      }

      const audio = new Audio(source);

      state.audio = audio;
      audio.preload = "auto";
      audio.volume = 0.72;

      await audio.play();

      return true;

    } catch (error) {
      console.warn(
        "Saino notification sound could not play:",
        error
      );

      return false;
    }
  }

  function vibrate() {
    if (state.mode !== "vibration") return false;

    try {
      if (
        typeof global.navigator?.vibrate === "function"
      ) {
        return global.navigator.vibrate([
          180, 90, 180
        ]);
      }
    } catch (error) {
      console.warn(
        "Saino notification vibration failed:",
        error
      );
    }

    return false;
  }

  function handleNotification(event) {
    const detail = event?.detail || {};

    if (
      detail.collection !== TABLE ||
      detail.action !== "add"
    ) {
      return;
    }

    const item = detail.item;

    if (!item?.id) return;

    const currentUserId = String(
      global.KSKSupabaseAuth?.getUser?.()?.id || ""
    );

    if (!currentUserId) return;

    if (
      item.recipientId &&
      String(item.recipientId) !== currentUserId
    ) {
      return;
    }

    if (
      item.actorId &&
      String(item.actorId) === currentUserId
    ) {
      return;
    }

    const id = String(item.id);

    if (state.recent.has(id)) return;

    state.recent.set(id, Date.now());

    while (state.recent.size > 300) {
      state.recent.delete(
        state.recent.keys().next().value
      );
    }

    if (state.mode === "sound") {
      play();
    } else if (state.mode === "vibration") {
      vibrate();
    }
  }

  function setMode(mode) {
    state.mode = validMode(String(mode || ""));

    writeStorage(MODE_KEY, state.mode);

    if (state.mode !== "sound" && state.audio) {
      state.audio.pause();
      state.audio = null;
    }

    notifyPreferenceChange();

    return getSettings();
  }

  function setSound(sound) {
    const value = String(sound || "");

    if (!validSound(value)) {
      throw new Error("छानिएको sound उपलब्ध छैन।");
    }

    if (value === "custom" && !state.customBlob) {
      throw new Error(
        "पहिले आफ्नो sound फाइल अपलोड गर्नुहोस्।"
      );
    }

    state.sound = value;

    writeStorage(SOUND_KEY, value);

    clearCustomUrl();
    notifyPreferenceChange();

    return getSettings();
  }

  async function removeCustomSound() {
    try {
      const db = await openDatabase();

      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readwrite");

        tx.objectStore(DB_STORE).delete(CUSTOM_SOUND_ID);

        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });

    } catch (error) {
      console.warn(
        "Saino custom sound could not be removed:",
        error
      );
    }

    state.customBlob = null;

    if (state.sound === "custom") {
      state.sound = "water-drop";
    }

    writeStorage(SOUND_KEY, state.sound);

    clearCustomUrl();
    notifyPreferenceChange();

    return getSettings();
  }

  async function test() {
    if (state.mode === "silent") return false;

    await unlock();

    if (state.mode === "vibration") {
      return vibrate();
    }

    return play();
  }

  function onFirstInteraction() {
    unlock();
  }

  state.mode = validMode(
    readStorage(MODE_KEY, "sound")
  );

  const savedSound = readStorage(
    SOUND_KEY,
    "water-drop"
  );

  state.sound = validSound(savedSound)
    ? savedSound
    : "water-drop";

  if (state.sound === "custom") {
    readCustomSound();
  }

  document.addEventListener(
    "pointerdown",
    onFirstInteraction,
    { passive: true, once: true }
  );

  document.addEventListener(
    "keydown",
    onFirstInteraction,
    { once: true }
  );

  global.addEventListener(
    "ksk:notification-cloud-change",
    handleNotification
  );

  global.SainoNotificationSound = Object.freeze({
    getSettings,
    setMode,
    setSound,
    setCustomSound: persistCustomSound,
    removeCustomSound,
    unlock,
    test,
    playTest: test
  });

})(window);
