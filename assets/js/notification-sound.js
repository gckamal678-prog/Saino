
/* Saino — Separate Message and Other Notification Sounds */
(function (global) {
  "use strict";

  if (global.SainoNotificationSound) return;

  const MODE_KEY = "saino.notification.mode";
  const DB_NAME = "saino-notification-preferences";
  const DB_STORE = "audio";
  const MAX_CUSTOM_BYTES = 5 * 1024 * 1024;
  const TABLE = "user_notifications";

  const CATEGORIES = ["message", "other"];

  const SOUND_OPTIONS = Object.freeze({
    "water-drop": {
      label: "Water Drop",
      url: "/assets/sounds/Water%20Drop.mp3"
    },
    whistle: {
      label: "Whistle",
      url: "/assets/sounds/Whistle.mp3"
    },
    eagle: {
      label: "Eagle",
      url: "/assets/sounds/Eagle.mp3"
    },
    "oh-no": {
      label: "Oh No",
      url: "/assets/sounds/Oh%20No.mp3"
    }
  });

  const state = {
    mode: "sound",
    sounds: {
      message: "water-drop",
      other: "water-drop"
    },
    unlocked: false,
    audio: null,
    audioCategory: "",
    customBlobs: {
      message: null,
      other: null
    },
    customUrls: {
      message: "",
      other: ""
    },
    recent: new Map(),
    dbPromise: null
  };

  const soundKey = category =>
    `saino.notification.sound.${category}`;

  function validCategory(value) {
    return CATEGORIES.includes(value) ? value : "other";
  }

  function validMode(value) {
    return ["sound", "vibration", "silent"].includes(value)
      ? value
      : "sound";
  }

  function validSound(value) {
    return (
      Object.prototype.hasOwnProperty.call(SOUND_OPTIONS, value) ||
      value === "custom"
    );
  }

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
      console.warn("Saino sound preference could not be saved:", error);
      return false;
    }
  }

  function openDatabase() {
    if (state.dbPromise) return state.dbPromise;

    state.dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error("यो ब्राउजरमा अडियो सुरक्षित गर्ने सुविधा छैन।"));
        return;
      }

      const request = global.indexedDB.open(DB_NAME, 1);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(DB_STORE)) {
          db.createObjectStore(DB_STORE, { keyPath: "id" });
        }
      };

      request.onsuccess = () => resolve(request.result);

      request.onerror = () => reject(
        request.error || new Error("Sound storage खोल्न सकिएन।")
      );

      request.onblocked = () => reject(
        new Error("Sound storage अर्को tab मा व्यस्त छ।")
      );
    });

    return state.dbPromise;
  }

  function customId(category) {
    return `custom-sound-${validCategory(category)}`;
  }

  async function readCustomSound(category) {
    category = validCategory(category);

    if (state.customBlobs[category]) {
      return state.customBlobs[category];
    }

    try {
      const db = await openDatabase();

      const record = await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readonly");
        const request = tx.objectStore(DB_STORE).get(customId(category));

        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => reject(request.error);
      });

      state.customBlobs[category] = record?.blob || null;
      return state.customBlobs[category];
    } catch (error) {
      console.warn("Saino custom sound could not be loaded:", error);
      return null;
    }
  }

  function clearAudio() {
    if (state.audio) {
      try {
        state.audio.pause();
        state.audio.currentTime = 0;
      } catch (_) {}
    }

    state.audio = null;
    state.audioCategory = "";
  }

  function clearCustomUrl(category) {
    category = validCategory(category);

    const url = state.customUrls[category];

    if (url) {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    }

    state.customUrls[category] = "";

    if (state.audioCategory === category) {
      clearAudio();
    }
  }

  async function persistCustomSound(file, category = "other") {
    category = validCategory(category);

    if (!(file instanceof Blob) || !file.size) {
      throw new Error("मान्य अडियो फाइल छान्नुहोस्।");
    }

    if (file.size > MAX_CUSTOM_BYTES) {
      throw new Error("आफ्नो आवाजको फाइल 5 MB भन्दा सानो हुनुपर्छ।");
    }

    const name = String(file.name || "").toLowerCase();
    const type = String(file.type || "").toLowerCase();

    const allowedType =
      /^audio\/(mpeg|mp3|wav|x-wav|ogg|aac|mp4|webm|3gpp|flac)$/i.test(type);

    const allowedExt =
      /\.(mp3|wav|ogg|aac|m4a|webm|3gp|flac)$/i.test(name);

    if (!allowedType && !allowedExt) {
      throw new Error("MP3, WAV, OGG, M4A वा AAC अडियो फाइल मात्र राख्न मिल्छ।");
    }

    const db = await openDatabase();

    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");

      tx.objectStore(DB_STORE).put({
        id: customId(category),
        category,
        blob: file,
        name: String(file.name || "My sound").slice(0, 100),
        type: type || "audio/mpeg",
        updatedAt: Date.now()
      });

      tx.oncomplete = resolve;
      tx.onerror = () => reject(
        tx.error || new Error("आफ्नो आवाज सुरक्षित गर्न सकिएन।")
      );
      tx.onabort = () => reject(
        tx.error || new Error("आवाज सुरक्षित गर्ने काम रद्द भयो।")
      );
    });

    state.customBlobs[category] = file;
    state.sounds[category] = "custom";

    writeStorage(soundKey(category), "custom");
    clearCustomUrl(category);
    notifyPreferenceChange();

    return getSettings(category);
  }

  async function getAudioSource(category) {
    category = validCategory(category);

    const selected = state.sounds[category];

    if (selected === "custom") {
      const blob = await readCustomSound(category);

      if (!blob) {
        throw new Error("आफ्नो आवाज भेटिएन। फेरि फाइल छान्नुहोस्।");
      }

      if (!state.customUrls[category]) {
        state.customUrls[category] = URL.createObjectURL(blob);
      }

      return state.customUrls[category];
    }

    return (SOUND_OPTIONS[selected] || SOUND_OPTIONS["water-drop"]).url;
  }

  async function unlock() {
    state.unlocked = true;
    return true;
  }

  async function play(category = "other") {
    category = validCategory(category);

    if (state.mode !== "sound" || !state.unlocked) {
      return false;
    }

    try {
      const source = await getAudioSource(category);

      if (state.mode !== "sound" || !state.unlocked) {
        return false;
      }

      clearAudio();

      const audio = new Audio(source);

      state.audio = audio;
      state.audioCategory = category;
      audio.preload = "auto";
      audio.volume = 0.72;

      audio.addEventListener("ended", () => {
        if (state.audio === audio) {
          state.audio = null;
          state.audioCategory = "";
        }
      }, { once: true });

      await audio.play();
      return true;
    } catch (error) {
      console.warn("Saino notification sound could not play:", error);
      return false;
    }
  }

  function vibrate() {
    if (state.mode !== "vibration") return false;

    try {
      if (typeof global.navigator?.vibrate === "function") {
        return global.navigator.vibrate([180, 90, 180]);
      }
    } catch (error) {
      console.warn("Saino notification vibration failed:", error);
    }

    return false;
  }

  function getSettings(category) {
    const selectedCategory = validCategory(category);

    const settings = {
      mode: state.mode,
      message: {
        sound: state.sounds.message,
        customSoundAvailable: Boolean(state.customBlobs.message)
      },
      other: {
        sound: state.sounds.other,
        customSoundAvailable: Boolean(state.customBlobs.other)
      },
      soundOptions: Object.keys(SOUND_OPTIONS).map(id => ({
        id,
        label: SOUND_OPTIONS[id].label
      }))
    };

    // Backward-compatible fields for older settings UI.
    settings.sound = state.sounds[selectedCategory];
    settings.customSoundAvailable =
      Boolean(state.customBlobs[selectedCategory]);

    return Object.freeze(settings);
  }

  function notifyPreferenceChange() {
    global.dispatchEvent(new CustomEvent(
      "saino:notification-preferences-change",
      { detail: getSettings() }
    ));
  }

  function setMode(mode) {
    state.mode = validMode(String(mode || ""));
    writeStorage(MODE_KEY, state.mode);

    if (state.mode !== "sound") {
      clearAudio();
    }

    notifyPreferenceChange();
    return getSettings();
  }

  function setSound(sound, category = "other") {
    category = validCategory(category);
    const value = String(sound || "");

    if (!validSound(value)) {
      throw new Error("छानिएको आवाज उपलब्ध छैन।");
    }

    if (value === "custom" && !state.customBlobs[category]) {
      throw new Error("पहिले यो प्रकारको आफ्नै आवाज अपलोड गर्नुहोस्।");
    }

    state.sounds[category] = value;
    writeStorage(soundKey(category), value);
    clearAudio();
    notifyPreferenceChange();

    return getSettings(category);
  }

  async function removeCustomSound(category = "other") {
    category = validCategory(category);

    try {
      const db = await openDatabase();

      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).delete(customId(category));

        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch (error) {
      console.warn("Saino custom sound could not be removed:", error);
    }

    state.customBlobs[category] = null;

    if (state.sounds[category] === "custom") {
      state.sounds[category] = "water-drop";
    }

    writeStorage(soundKey(category), state.sounds[category]);
    clearCustomUrl(category);
    notifyPreferenceChange();

    return getSettings(category);
  }

  async function preview(category = "other") {
    category = validCategory(category);

    if (state.mode === "silent") return false;

    await unlock();

    if (state.mode === "vibration") {
      return vibrate();
    }

    return play(category);
  }

  function isMessageType(type) {
    return /message|chat|messenger/i.test(String(type || ""));
  }

  function rememberEvent(id) {
    id = String(id || "");
    if (!id || state.recent.has(id)) return false;

    state.recent.set(id, Date.now());

    while (state.recent.size > 400) {
      state.recent.delete(state.recent.keys().next().value);
    }

    return true;
  }

  function handleOtherNotification(event) {
    const detail = event?.detail || {};

    if (
      detail.collection !== TABLE ||
      detail.action !== "add"
    ) {
      return;
    }

    const item = detail.item;
    if (!item?.id || isMessageType(item.type)) return;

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

    if (!rememberEvent(`notification:${item.id}`)) return;

    if (state.mode === "sound") {
      play("other");
    } else if (state.mode === "vibration") {
      vibrate();
    }
  }

  function handleIncomingMessage(event) {
    const detail = event?.detail || {};

    // Only a newly inserted message is an incoming message alert.
    // UPDATE events (edit) and DELETE events must never play a sound.
    if (
      detail.action !== "realtime-message" ||
      detail.eventType !== "INSERT"
    ) {
      return;
    }

    const message = detail.message || detail.messageData || {};
    const currentUserId = String(
      global.KSKSupabaseAuth?.getUser?.()?.id || ""
    );

    const senderId = String(
      message.senderId ||
      message.sender_id ||
      message.userId ||
      ""
    );

    if (!currentUserId || !senderId || senderId === currentUserId) {
      return;
    }

    const messageId = message.id;
    if (!rememberEvent(`message:${messageId}`)) return;

    if (state.mode === "sound") {
      play("message");
    } else if (state.mode === "vibration") {
      vibrate();
    }
  }

  function onFirstInteraction() {
    unlock();
  }

  state.mode = validMode(readStorage(MODE_KEY, "sound"));

  // Migrate the previous single-sound preference to Other Notifications.
  const oldSound = readStorage("saino.notification.sound", "water-drop");

  for (const category of CATEGORIES) {
    const saved = readStorage(
      soundKey(category),
      category === "other" ? oldSound : "water-drop"
    );

    state.sounds[category] = validSound(saved)
      ? saved
      : "water-drop";
  }

  // Load each custom file independently.
  readCustomSound("message");
  readCustomSound("other");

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
    handleOtherNotification
  );

  global.addEventListener(
    "ksk:messages-cloud-change",
    handleIncomingMessage
  );

  global.SainoNotificationSound = Object.freeze({
    getSettings,
    setMode,
    setSound,
    setCustomSound: persistCustomSound,
    removeCustomSound,
    unlock,
    preview,
    play,
    test: () => preview("other"),
    playTest: () => preview("other")
  });

})(window);
