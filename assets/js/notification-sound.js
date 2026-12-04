
/* Saino — Incoming Notification Sound */
(function (global) {
  "use strict";

  if (global.SainoNotificationSound) return;

  const state = {
    audio: null,
    unlocked: false,
    recent: new Map(),
    enabled: true
  };

  function getUserId() {
    return String(
      global.KSKSupabaseAuth?.getUser?.()?.id || ""
    );
  }

  function unlockAudio() {
    const AudioContext =
      global.AudioContext ||
      global.webkitAudioContext;

    if (!AudioContext) return;

    try {
      if (!state.audio) {
        state.audio = new AudioContext();
      }

      if (state.audio.state === "suspended") {
        state.audio.resume().then(() => {
          state.unlocked = state.audio.state === "running";
        }).catch(() => {});
      } else {
        state.unlocked = state.audio.state === "running";
      }
    } catch (error) {
      console.warn("Saino audio unlock:", error);
    }
  }

  function playTone(frequency, start, duration, volume) {
    const context = state.audio;
    if (!context || context.state !== "running") return;

    const oscillator = context.createOscillator();
    const gain = context.createGain();

    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(
      frequency,
      context.currentTime + start
    );

    gain.gain.setValueAtTime(
      0.0001,
      context.currentTime + start
    );

    gain.gain.exponentialRampToValueAtTime(
      volume,
      context.currentTime + start + 0.025
    );

    gain.gain.exponentialRampToValueAtTime(
      0.0001,
      context.currentTime + start + duration
    );

    oscillator.connect(gain);
    gain.connect(context.destination);

    oscillator.start(context.currentTime + start);
    oscillator.stop(
      context.currentTime + start + duration + 0.03
    );
  }

  function playNotificationSound() {
    if (!state.enabled || !state.unlocked) return;

    if (
      !state.audio ||
      state.audio.state !== "running"
    ) {
      return;
    }

    try {
      playTone(880, 0, 0.16, 0.12);
      playTone(1174.66, 0.13, 0.20, 0.10);
    } catch (error) {
      console.warn("Saino notification sound:", error);
    }
  }

  function handleNotification(event) {
    const detail = event.detail || {};

    if (
      detail.collection !== "user_notifications" ||
      detail.action !== "add"
    ) {
      return;
    }

    const item = detail.item;
    if (!item?.id) return;

    const currentUserId = getUserId();

    if (!currentUserId) return;

    if (
      item.recipientId &&
      String(item.recipientId) !== currentUserId
    ) {
      return;
    }

    // आफ्नै गतिविधिबाट बनेको सूचनामा आवाज नबजाउने।
    if (
      item.actorId &&
      String(item.actorId) === currentUserId
    ) {
      return;
    }

    const id = String(item.id);

    // एउटै सूचनामा दोहोरो आवाज रोक्ने।
    if (state.recent.has(id)) return;

    state.recent.set(id, Date.now());

    // पुराना ID हरू सीमित राख्ने।
    if (state.recent.size > 300) {
      const oldest = state.recent.keys().next().value;
      state.recent.delete(oldest);
    }

    playNotificationSound();
  }

  function enableFromInteraction() {
    unlockAudio();
  }

  document.addEventListener(
    "pointerdown",
    enableFromInteraction,
    { passive: true }
  );

  document.addEventListener(
    "keydown",
    enableFromInteraction
  );

  document.addEventListener(
    "touchstart",
    enableFromInteraction,
    { passive: true }
  );

  global.addEventListener(
    "ksk:notification-cloud-change",
    handleNotification
  );

  global.SainoNotificationSound = Object.freeze({
    enable: () => {
      state.enabled = true;
      unlockAudio();
    },

    disable: () => {
      state.enabled = false;
    },

    playTest: () => {
      unlockAudio();

      if (state.audio?.state === "running") {
        playNotificationSound();
        return true;
      }

      return false;
    },

    isEnabled: () => state.enabled
  });

})(window);
