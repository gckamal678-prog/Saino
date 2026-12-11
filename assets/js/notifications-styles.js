
/* Saino — Notification UI styles */
(function (global) {
  "use strict";

  if (global.SainoNotificationStyles) return;

  function inject() {
    if (
      document.getElementById(
        "saino-notification-styles"
      )
    ) {
      return;
    }

    const style = document.createElement("style");

    style.id = "saino-notification-styles";

    style.textContent = `
      .saino-notification-wrap {
        position: relative;
        display: inline-flex;
      }

      .saino-notification-button {
        position: relative;
        width: 40px;
        height: 40px;
        border: 0;
        border-radius: 50%;
        background: transparent;
        color: inherit;
        cursor: pointer;
        font-size: 21px;
      }

      .saino-notification-button:hover {
        background: var(
          --saino-hover,
          rgba(127,127,127,.12)
        );
      }

      .saino-notification-count {
        position: absolute;
        top: 1px;
        right: 0;
        min-width: 17px;
        height: 17px;
        padding: 0 4px;
        border-radius: 12px;
        background: #e53935;
        color: #fff;
        font: 700 10px/17px Arial,sans-serif;
        text-align: center;
      }

      .saino-notification-panel {
        position: absolute;
        z-index: 1000;
        top: 48px;
        right: 0;
        width: min(360px, calc(100vw - 24px));
        max-height: min(520px, 72vh);
        display: none;
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--saino-border, #ddd);
        border-radius: 14px;
        background: var(--saino-card, #fff);
        color: var(--saino-text, #222);
        box-shadow: 0 12px 36px rgba(0,0,0,.18);
      }

      .saino-notification-wrap.is-open
      .saino-notification-panel {
        display: flex;
      }

      .saino-notification-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 14px;
        border-bottom: 1px solid var(--saino-border, #ddd);
      }

      .saino-notification-head strong {
        font-size: 15px;
      }

      .saino-notification-head button,
      .saino-notification-delete,
      .saino-notification-retry {
        border: 0;
        background: transparent;
        color: var(--saino-primary, #087e70);
        cursor: pointer;
        font: inherit;
      }

      .saino-notification-head button:disabled,
      .saino-notification-delete:disabled {
        opacity: .45;
        cursor: default;
      }

      .saino-notification-list {
        overflow-y: auto;
        overscroll-behavior: contain;
      }

      .saino-notification-item {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 12px 14px;
        border-bottom: 1px solid var(--saino-border, #eee);
      }

      .saino-notification-item.unread {
        background: var(
          --saino-hover,
          rgba(8,126,112,.08)
        );
      }

      .saino-notification-dot {
        flex: 0 0 9px;
        width: 9px;
        height: 9px;
        margin-top: 7px;
        border-radius: 50%;
        background: #0b9b82;
      }

      .saino-notification-item:not(.unread)
      .saino-notification-dot {
        background: transparent;
      }

      .saino-notification-main {
        display: block;
        min-width: 0;
        flex: 1;
        padding: 0;
        border: 0;
        background: transparent;
        color: inherit;
        text-align: left;
        cursor: pointer;
      }

      .saino-notification-main:focus-visible,
      .saino-notification-delete:focus-visible,
      .saino-notification-button:focus-visible {
        outline: 2px solid var(--saino-primary, #087e70);
        outline-offset: 2px;
      }

      .saino-notification-body {
        min-width: 0;
        flex: 1;
      }

      .saino-notification-text {
        font-size: 13px;
        line-height: 1.45;
        overflow-wrap: anywhere;
      }

      .saino-notification-time {
        display: block;
        margin-top: 4px;
        color: var(--saino-text-muted, #777);
        font-size: 11px;
      }

      .saino-notification-delete {
        padding: 3px 0 3px 6px;
        color: var(--saino-text-muted, #777);
        font-size: 17px;
      }

      .saino-notification-empty {
        padding: 28px 16px;
        color: var(--saino-text-muted, #777);
        text-align: center;
        font-size: 13px;
      }

      .saino-notification-error {
        color: var(--saino-danger, #c62828);
      }

      .saino-notification-retry {
        display: block;
        margin: 8px auto 0;
      }

      @media (max-width: 520px) {
        .saino-notification-panel {
          position: fixed;
          top: 66px;
          right: 10px;
          width: calc(100vw - 20px);
          max-height: calc(100dvh - 86px);
        }
      }
    `;

    document.head.appendChild(style);
  }

  global.SainoNotificationStyles = Object.freeze({ inject });
})(window);
