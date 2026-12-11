
/* =========================================================
   SAINO — SHARED DIALOG SYSTEM
   Confirm | Alert | Prompt | Select
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoDialog) return;

  const queue = [];
  let active = false;

  const english = () =>
    global.KSKLanguage?.getLanguage?.() === "en";

  const t = (en, ne) => english() ? en : ne;

  function addStyles() {
    if (document.getElementById("saino-dialog-styles")) return;

    const style = document.createElement("style");
    style.id = "saino-dialog-styles";

    style.textContent = `
      .saino-dialog {
        width: min(420px, calc(100vw - 32px));
        max-width: 100%;
        max-height: calc(100vh - 40px);
        padding: 0;
        overflow: auto;
        border: 1px solid var(--saino-border);
        border-radius: 20px;
        background: var(--saino-surface);
        color: var(--saino-text);
        box-shadow: 0 20px 70px rgba(0,0,0,.28);
      }

      .saino-dialog::backdrop {
        background: rgba(0,0,0,.58);
        backdrop-filter: blur(3px);
      }

      .saino-dialog-box {
        padding: 24px;
      }

      .saino-dialog-title {
        margin: 0 0 12px;
        font-size: 19px;
        font-weight: 700;
      }

      .saino-dialog-message {
        margin: 0;
        color: var(--saino-text-muted);
        font-size: 15px;
        line-height: 1.6;
        overflow-wrap: anywhere;
      }

      .saino-dialog-input,
      .saino-dialog-select {
        display: block;
        box-sizing: border-box;
        width: 100%;
        min-height: 48px;
        margin-top: 18px;
        padding: 11px 13px;
        border: 1px solid var(--saino-border);
        border-radius: 11px;
        outline: none;
        background: var(--saino-bg);
        color: var(--saino-text);
        font: inherit;
      }

      .saino-dialog-input:focus,
      .saino-dialog-select:focus {
        border-color: var(--saino-primary);
      }

      .saino-dialog-actions {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 26px;
      }

      .saino-dialog-actions button {
        min-width: 88px;
        min-height: 42px;
        padding: 9px 17px;
        border: 0;
        border-radius: 10px;
        font-weight: 650;
        cursor: pointer;
      }

      .saino-dialog-cancel {
        background: var(--saino-surface-muted);
        color: var(--saino-text);
      }

      .saino-dialog-confirm {
        background: var(--saino-primary);
        color: white;
      }

      .saino-dialog-danger {
        background: var(--saino-danger);
        color: white;
      }

      .saino-dialog-actions button:disabled {
        opacity: .55;
        cursor: not-allowed;
      }

      @media (max-width: 480px) {
        .saino-dialog-box {
          padding: 21px;
        }
      }
    `;

    document.head.appendChild(style);
  }

  function createDialog(options) {
    return new Promise(resolve => {
      queue.push({ options, resolve });
      processQueue();
    });
  }

  function processQueue() {
    if (active || !queue.length) return;

    active = true;

    const item = queue.shift();
    const options = item.options;

    addStyles();

    const dialog = document.createElement("dialog");
    dialog.className = "saino-dialog";

    const box = document.createElement("div");
    box.className = "saino-dialog-box";

    const title = document.createElement("h2");
    title.className = "saino-dialog-title";
    title.textContent = options.title || t("Saino", "साइनो");

    const message = document.createElement("p");
    message.className = "saino-dialog-message";
    message.textContent = options.message || "";

    box.append(title, message);

    let input = null;
    let select = null;

    if (options.type === "prompt") {
      input = document.createElement("input");
      input.className = "saino-dialog-input";
      input.type = "text";
      input.value = options.defaultValue ?? "";
      input.placeholder = options.placeholder || "";
      input.autocomplete = "off";
      input.maxLength = Number(options.maxLength) > 0
        ? Number(options.maxLength)
        : 500;

      box.appendChild(input);
    }

    if (options.type === "select") {
      select = document.createElement("select");
      select.className = "saino-dialog-select";
      select.setAttribute(
        "aria-label",
        options.selectLabel || options.title || t("Choose an option", "विकल्प छान्नुहोस्")
      );

      const choices = Array.isArray(options.options)
        ? options.options
        : [];

      choices.forEach(choice => {
        if (
          !choice ||
          choice.value === undefined ||
          choice.value === null
        ) return;

        const option = document.createElement("option");
        option.value = String(choice.value);
        option.textContent = String(choice.label ?? choice.value);

        if (
          String(choice.value) ===
          String(options.selectedValue ?? "")
        ) {
          option.selected = true;
        }

        select.appendChild(option);
      });

      if (!select.options.length) {
        active = false;
        item.resolve(null);
        dialog.remove();
        queueMicrotask(processQueue);
        return;
      }

      box.appendChild(select);
    }

    const actions = document.createElement("div");
    actions.className = "saino-dialog-actions";

    let settled = false;

    const finish = value => {
      if (settled) return;
      settled = true;

      if (dialog.open) dialog.close();

      dialog.remove();
      item.resolve(value);

      active = false;
      queueMicrotask(processQueue);
    };

    if (options.type !== "alert") {
      const cancel = document.createElement("button");
      cancel.type = "button";
      cancel.className = "saino-dialog-cancel";
      cancel.textContent = options.cancelText ||
        t("Cancel", "रद्द गर्नुहोस्");

      cancel.addEventListener("click", () => {
        finish(
          options.type === "prompt" ||
          options.type === "select"
            ? null
            : false
        );
      });

      actions.appendChild(cancel);
    }

    const confirm = document.createElement("button");
    confirm.type = "button";
    confirm.className =
      options.danger
        ? "saino-dialog-danger"
        : "saino-dialog-confirm";

    confirm.textContent = options.confirmText ||
      (options.type === "alert"
        ? t("OK", "ठीक छ")
        : t("Confirm", "पुष्टि गर्नुहोस्"));

    confirm.addEventListener("click", () => {
      if (options.type === "prompt") {
        finish(input.value);
        return;
      }

      if (options.type === "select") {
        finish(select.value);
        return;
      }

      finish(true);
    });

    actions.appendChild(confirm);
    box.appendChild(actions);
    dialog.appendChild(box);

    dialog.addEventListener("cancel", event => {
      event.preventDefault();

      finish(
        options.type === "prompt" ||
        options.type === "select"
          ? null
          : false
      );
    });

    dialog.addEventListener("click", event => {
      if (event.target === dialog) {
        finish(
          options.type === "prompt" ||
          options.type === "select"
            ? null
            : false
        );
      }
    });

    document.body.appendChild(dialog);

    if (typeof dialog.showModal === "function") {
      dialog.showModal();
    } else {
      dialog.setAttribute("open", "");
    }

    if (input) {
      input.focus();
      input.select();
    } else if (select) {
      select.focus();
    } else {
      confirm.focus();
    }
  }

  global.SainoDialog = Object.freeze({
    confirm(message, options = {}) {
      return createDialog({
        ...options,
        type: "confirm",
        message
      });
    },

    alert(message, options = {}) {
      return createDialog({
        ...options,
        type: "alert",
        message
      });
    },

    prompt(message, options = {}) {
      return createDialog({
        ...options,
        type: "prompt",
        message
      });
    },

    select(message, options = {}) {
      return createDialog({
        ...options,
        type: "select",
        message
      });
    }
  });

})(window);
