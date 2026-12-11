
/* =========================================================
   SAINO — NEPALI NOTIFICATION DESIGN
   Nepal Crimson • Himalayan Blue • Premium Minimal UI
   ========================================================= */

(function (global) {
  "use strict";

  if (global.SainoNotificationStyles) return;

  function inject() {
    if (document.getElementById("saino-notification-styles")) {
      return;
    }

    const style = document.createElement("style");
    style.id = "saino-notification-styles";

    style.textContent = `
      /* Notification wrapper */

      #saino-app .saino-notification-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      /* Bell button */

      #saino-app .saino-notification-button {
        position: relative;
        display: inline-grid;
        width: 42px;
        height: 42px;
        place-items: center;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 13px;
        background: transparent;
        color: var(--saino-text, #202938);
        font-family: inherit;
        font-size: 21px;
        cursor: pointer;
        transition:
          background 160ms ease,
          border-color 160ms ease,
          transform 160ms ease;
        -webkit-tap-highlight-color: transparent;
      }

      #saino-app .saino-notification-button:hover {
        border-color: var(--saino-border, #e2e6ec);
        background: var(--saino-primary-soft, #fce8ed);
      }

      #saino-app .saino-notification-button:active {
        transform: scale(.94);
      }

      #saino-app .saino-notification-button:focus-visible {
        outline: 2px solid var(--saino-primary, #dc143c);
        outline-offset: 3px;
      }

      /* Unread count */

      #saino-app .saino-notification-count {
        position: absolute;
        top: -2px;
        right: -3px;
        display: inline-flex;
        min-width: 18px;
        height: 18px;
        align-items: center;
        justify-content: center;
        padding: 0 5px;
        border: 2px solid var(--saino-surface, #fff);
        border-radius: 999px;
        background: var(--saino-primary, #dc143c);
        color: #fff;
        font-family: var(--saino-font-english, Inter, sans-serif);
        font-size: 9px;
        font-weight: 800;
        line-height: 1;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }

      #saino-app .saino-notification-count[hidden] {
        display: none !important;
      }

      /* Notification panel */

      #saino-app .saino-notification-panel {
        position: absolute;
        z-index: 1000;
        top: calc(100% + 10px);
        right: 0;
        display: none;
        width: min(370px, calc(100vw - 24px));
        max-height: min(540px, 74vh);
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--saino-border, #e2e6ec);
        border-radius: 17px;
        background: var(--saino-surface, #fff);
        color: var(--saino-text, #202938);
        box-shadow: var(
          --saino-shadow-lg,
          0 14px 38px rgba(20, 30, 45, .16)
        );
        transform-origin: top right;
        animation: saino-notification-enter 160ms ease-out;
      }

      #saino-app .saino-notification-wrap.is-open
      .saino-notification-panel {
        display: flex;
      }

      /* Panel heading */

      #saino-app .saino-notification-head {
        display: flex;
        min-height: 56px;
        flex: 0 0 auto;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 12px 15px;
        border-bottom: 1px solid var(--saino-border, #e2e6ec);
        background: var(--saino-surface, #fff);
      }

      #saino-app .saino-notification-head strong {
        color: var(--saino-text, #202938);
        font-family: var(--saino-font-nepali, "Noto Sans Devanagari", sans-serif);
        font-size: 15px;
        font-weight: 750;
        line-height: 1.5;
      }

      #saino-app .saino-notification-head button {
        min-height: 34px;
        padding: 6px 10px;
        border: 1px solid var(--saino-primary-soft, #f9dce2);
        border-radius: 9px;
        background: var(--saino-primary-soft, #f9dce2);
        color: var(--saino-primary, #dc143c);
        font-family: var(--saino-font-nepali, "Noto Sans Devanagari", sans-serif);
        font-size: 11px;
        font-weight: 650;
        cursor: pointer;
        transition: background 150ms ease, border-color 150ms ease;
      }

      #saino-app .saino-notification-head button:hover:not(:disabled) {
        border-color: var(--saino-primary, #dc143c);
      }

      #saino-app .saino-notification-head button:disabled,
      #saino-app .saino-notification-delete:disabled {
        opacity: .45;
        cursor: not-allowed;
      }

      /* Scrollable list */

      #saino-app .saino-notification-list {
        min-height: 70px;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: var(--saino-border, #d9dee6) transparent;
      }

      #saino-app .saino-notification-list::-webkit-scrollbar {
        width: 5px;
      }

      #saino-app .saino-notification-list::-webkit-scrollbar-thumb {
        border-radius: 8px;
        background: var(--saino-border, #d9dee6);
      }

      /* Notification item */

      #saino-app .saino-notification-item {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        padding: 13px 14px;
        border-bottom: 1px solid var(--saino-border, #e9edf2);
        background: var(--saino-surface, #fff);
        transition: background 150ms ease;
      }

      #saino-app .saino-notification-item:last-child {
        border-bottom: 0;
      }

      #saino-app .saino-notification-item:hover {
        background: var(--saino-surface-muted, #f5f6f8);
      }

      #saino-app .saino-notification-item.unread {
        background: var(--saino-primary-soft, #fff4f6);
      }

      #saino-app .saino-notification-item.unread:hover {
        background: var(--saino-primary-soft, #fce8ed);
      }

      /* Unread indicator */

      #saino-app .saino-notification-dot {
        display: block;
        width: 9px;
        height: 9px;
        flex: 0 0 9px;
        margin-top: 6px;
        border-radius: 50%;
        background: var(--saino-primary, #dc143c);
        box-shadow: 0 0 0 3px var(--saino-primary-soft, #fce8ed);
      }

      #saino-app .saino-notification-item:not(.unread)
      .saino-notification-dot {
        background: transparent;
        box-shadow: none;
      }

      /* Notification content */

      #saino-app .saino-notification-main {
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

      #saino-app .saino-notification-body {
        display: flex;
        min-width: 0;
        flex-direction: column;
        gap: 5px;
      }

      #saino-app .saino-notification-text {
        display: block;
        overflow-wrap: anywhere;
        color: var(--saino-text, #202938);
        font-family: var(--saino-font-nepali, "Noto Sans Devanagari", sans-serif);
        font-size: 12px;
        font-weight: 500;
        line-height: 1.7;
      }

      #saino-app .saino-notification-item.unread
      .saino-notification-text {
        font-weight: 650;
      }

      #saino-app .saino-notification-time {
        display: block;
        color: var(--saino-text-muted, #778292);
        font-family: var(--saino-font-english, Inter, sans-serif);
        font-size: 10px;
        line-height: 1.5;
      }

      /* Delete notification */

      #saino-app .saino-notification-delete {
        display: grid;
        width: 30px;
        height: 30px;
        flex: 0 0 30px;
        place-items: center;
        padding: 0;
        border: 1px solid transparent;
        border-radius: 9px;
        background: transparent;
        color: var(--saino-text-muted, #778292);
        font-family: var(--saino-font-english, Inter, sans-serif);
        font-size: 19px;
        line-height: 1;
        cursor: pointer;
        transition: background 150ms ease, color 150ms ease;
      }

      #saino-app .saino-notification-delete:hover:not(:disabled) {
        background: rgba(198, 40, 40, .09);
        color: var(--saino-danger, #c62828);
      }

      /* Focus accessibility */

      #saino-app .saino-notification-main:focus-visible,
      #saino-app .saino-notification-delete:focus-visible {
        outline: 2px solid var(--saino-primary, #dc143c);
        outline-offset: 3px;
        border-radius: 6px;
      }

      /* Empty, loading and error states */

      #saino-app .saino-notification-empty {
        padding: 30px 18px;
        color: var(--saino-text-muted, #778292);
        font-family: var(--saino-font-nepali, "Noto Sans Devanagari", sans-serif);
        font-size: 12px;
        line-height: 1.8;
        text-align: center;
      }

      #saino-app .saino-notification-error {
        color: var(--saino-danger, #c62828);
      }

      #saino-app .saino-notification-retry {
        display: block;
        min-height: 36px;
        margin: 10px auto 0;
        padding: 7px 15px;
        border: 1px solid var(--saino-primary, #dc143c);
        border-radius: 10px;
        background: var(--saino-primary-soft, #fce8ed);
        color: var(--saino-primary, #dc143c);
        font-family: var(--saino-font-nepali, "Noto Sans Devanagari", sans-serif);
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
      }

      #saino-app .saino-notification-retry:hover {
        background: var(--saino-primary, #dc143c);
        color: #fff;
      }

      /* Animation */

      @keyframes saino-notification-enter {
        from {
          opacity: 0;
          transform: translateY(-5px) scale(.985);
        }
        to {
          opacity: 1;
          transform: translateY(0) scale(1);
        }
      }

      /* Dark theme */

      html[data-theme="dark"] #saino-app .saino-notification-button,
      [data-theme="dark"] #saino-app .saino-notification-button,
      .dark #saino-app .saino-notification-button {
        color: var(--saino-text, #edf1f6);
      }

      html[data-theme="dark"] #saino-app .saino-notification-panel,
      [data-theme="dark"] #saino-app .saino-notification-panel,
      .dark #saino-app .saino-notification-panel {
        border-color: var(--saino-border, #344354);
        background: var(--saino-surface, #192431);
        color: var(--saino-text, #edf1f6);
      }

      html[data-theme="dark"] #saino-app .saino-notification-head,
      [data-theme="dark"] #saino-app .saino-notification-head,
      .dark #saino-app .saino-notification-head {
        border-bottom-color: var(--saino-border, #344354);
        background: var(--saino-surface, #192431);
      }

      html[data-theme="dark"] #saino-app .saino-notification-head strong,
      [data-theme="dark"] #saino-app .saino-notification-head strong,
      .dark #saino-app .saino-notification-head strong {
        color: var(--saino-text, #edf1f6);
      }

      html[data-theme="dark"] #saino-app .saino-notification-item,
      [data-theme="dark"] #saino-app .saino-notification-item,
      .dark #saino-app .saino-notification-item {
        border-bottom-color: var(--saino-border, #344354);
        background: var(--saino-surface, #192431);
      }

      html[data-theme="dark"] #saino-app .saino-notification-item:hover,
      [data-theme="dark"] #saino-app .saino-notification-item:hover,
      .dark #saino-app .saino-notification-item:hover {
        background: var(--saino-surface-muted, #222f3d);
      }

      html[data-theme="dark"] #saino-app .saino-notification-item.unread,
      [data-theme="dark"] #saino-app .saino-notification-item.unread,
      .dark #saino-app .saino-notification-item.unread {
        background: rgba(240, 68, 96, .10);
      }

      html[data-theme="dark"] #saino-app .saino-notification-text,
      [data-theme="dark"] #saino-app .saino-notification-text,
      .dark #saino-app .saino-notification-text {
        color: var(--saino-text, #edf1f6);
      }

      html[data-theme="dark"] #saino-app .saino-notification-time,
      [data-theme="dark"] #saino-app .saino-notification-time,
      .dark #saino-app .saino-notification-time {
        color: var(--saino-text-muted, #aeb9c8);
      }

      html[data-theme="dark"] #saino-app .saino-notification-empty,
      [data-theme="dark"] #saino-app .saino-notification-empty,
      .dark #saino-app .saino-notification-empty {
        color: var(--saino-text-muted, #aeb9c8);
      }

      html[data-theme="dark"] #saino-app .saino-notification-error,
      [data-theme="dark"] #saino-app .saino-notification-error,
      .dark #saino-app .saino-notification-error {
        color: var(--saino-danger, #ff7b83);
      }

      /* Mobile */

      @media (max-width: 520px) {
        #saino-app .saino-notification-panel {
          position: fixed;
          top: 66px;
          right: 10px;
          width: calc(100vw - 20px);
          max-height: calc(100dvh - 86px);
          border-radius: 16px;
          transform-origin: top right;
        }
      }

      @media (max-width: 360px) {
        #saino-app .saino-notification-head {
          padding: 10px 12px;
        }

        #saino-app .saino-notification-item {
          gap: 8px;
          padding: 11px 10px;
        }
      }

      /* Reduced motion */

      @media (prefers-reduced-motion: reduce) {
        #saino-app .saino-notification-button,
        #saino-app .saino-notification-item,
        #saino-app .saino-notification-delete {
          transition: none !important;
        }

        #saino-app .saino-notification-panel {
          animation: none !important;
        }
      }
    `;

    document.head.appendChild(style);
  }

  global.SainoNotificationStyles = Object.freeze({ inject });

})(window);
