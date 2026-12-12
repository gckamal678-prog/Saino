
/* =========================================================
   SAINO — NOTIFICATION STYLES
   Shared Design System | Responsive | Light and Dark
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
      #saino-app .saino-notification-wrap {
        position: relative;
        display: inline-flex;
        align-items: center;
      }

      #saino-app .saino-notification-button {
        position: relative;
        display: inline-grid;
        width: 42px;
        height: 42px;
        place-items: center;
        padding: 0;
        border: 1px solid transparent;
        border-radius: var(--saino-radius-md);
        background: transparent;
        color: var(--saino-text);
        font-family: inherit;
        font-size: 21px;
        cursor: pointer;
        transition: var(--saino-transition);
        -webkit-tap-highlight-color: transparent;
      }

      #saino-app .saino-notification-button:hover {
        border-color: var(--saino-border);
        background: var(--saino-primary-soft);
      }

      #saino-app .saino-notification-button:active {
        transform: scale(.94);
      }

      #saino-app .saino-notification-button:focus-visible {
        outline: 2px solid var(--saino-primary);
        outline-offset: 3px;
      }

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
        border: 2px solid var(--saino-surface);
        border-radius: var(--saino-radius-full);
        background: var(--saino-primary);
        color: var(--saino-text-inverse);
        font-family: var(--saino-font-english);
        font-size: 9px;
        font-weight: 800;
        line-height: 1;
        text-align: center;
        font-variant-numeric: tabular-nums;
      }

      #saino-app .saino-notification-count[hidden] {
        display: none !important;
      }

      #saino-app .saino-notification-panel {
        position: absolute;
        z-index: 1000;
        top: calc(100% + var(--saino-space-2));
        right: 0;
        display: none;
        width: min(370px, calc(100vw - 24px));
        max-height: min(540px, 74vh);
        flex-direction: column;
        overflow: hidden;
        border: 1px solid var(--saino-border);
        border-radius: var(--saino-radius-lg);
        background: var(--saino-surface);
        color: var(--saino-text);
        box-shadow: var(--saino-shadow-lg);
        transform-origin: top right;
        animation: saino-notification-enter var(--saino-transition);
      }

      #saino-app .saino-notification-wrap.is-open
      .saino-notification-panel {
        display: flex;
      }

      #saino-app .saino-notification-head {
        display: flex;
        min-height: 56px;
        flex: 0 0 auto;
        align-items: center;
        justify-content: space-between;
        gap: var(--saino-space-3);
        padding: var(--saino-space-3) var(--saino-space-4);
        border-bottom: 1px solid var(--saino-border);
        background: var(--saino-surface);
      }

      #saino-app .saino-notification-head strong {
        color: var(--saino-text);
        font-family: var(--saino-font-nepali);
        font-size: 15px;
        font-weight: 750;
        line-height: 1.5;
      }

      #saino-app .saino-notification-head button {
        min-height: 34px;
        padding: 6px 10px;
        border: 1px solid var(--saino-primary-soft);
        border-radius: var(--saino-radius-sm);
        background: var(--saino-primary-soft);
        color: var(--saino-primary);
        font-family: var(--saino-font-nepali);
        font-size: 11px;
        font-weight: 650;
        cursor: pointer;
        transition: var(--saino-transition);
      }

      #saino-app .saino-notification-head button:hover:not(:disabled) {
        border-color: var(--saino-primary);
      }

      #saino-app .saino-notification-head button:disabled,
      #saino-app .saino-notification-delete:disabled {
        opacity: .45;
        cursor: not-allowed;
      }

      #saino-app .saino-notification-list {
        min-height: 70px;
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: var(--saino-border) transparent;
      }

      #saino-app .saino-notification-list::-webkit-scrollbar {
        width: 5px;
      }

      #saino-app .saino-notification-list::-webkit-scrollbar-thumb {
        border-radius: var(--saino-radius-sm);
        background: var(--saino-border);
      }

      #saino-app .saino-notification-item {
        display: flex;
        align-items: flex-start;
        gap: var(--saino-space-3);
        padding: 13px var(--saino-space-4);
        border-bottom: 1px solid var(--saino-border);
        background: var(--saino-surface);
        transition: background var(--saino-transition);
      }

      #saino-app .saino-notification-item:last-child {
        border-bottom: 0;
      }

      #saino-app .saino-notification-item:hover {
        background: var(--saino-surface-muted);
      }

      #saino-app .saino-notification-item.unread,
      #saino-app .saino-notification-item.unread:hover {
        background: var(--saino-primary-soft);
      }

      #saino-app .saino-notification-dot {
        display: block;
        width: 9px;
        height: 9px;
        flex: 0 0 9px;
        margin-top: 6px;
        border-radius: var(--saino-radius-full);
        background: var(--saino-primary);
        box-shadow: 0 0 0 3px var(--saino-primary-soft);
      }

      #saino-app .saino-notification-item:not(.unread)
      .saino-notification-dot {
        background: transparent;
        box-shadow: none;
      }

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
        gap: var(--saino-space-1);
      }

      #saino-app .saino-notification-text {
        display: block;
        overflow-wrap: anywhere;
        color: var(--saino-text);
        font-family: var(--saino-font-nepali);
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
        color: var(--saino-text-muted);
        font-family: var(--saino-font-english);
        font-size: 10px;
        line-height: 1.5;
      }

      #saino-app .saino-notification-delete {
        display: grid;
        width: 30px;
        height: 30px;
        flex: 0 0 30px;
        place-items: center;
        padding: 0;
        border: 1px solid transparent;
        border-radius: var(--saino-radius-sm);
        background: transparent;
        color: var(--saino-text-muted);
        font-family: var(--saino-font-english);
        font-size: 19px;
        line-height: 1;
        cursor: pointer;
        transition: var(--saino-transition);
      }

      #saino-app .saino-notification-delete:hover:not(:disabled) {
        background: var(--saino-primary-soft);
        color: var(--saino-danger);
      }

      #saino-app .saino-notification-main:focus-visible,
      #saino-app .saino-notification-delete:focus-visible {
        outline: 2px solid var(--saino-primary);
        outline-offset: 3px;
        border-radius: var(--saino-radius-xs);
      }

      #saino-app .saino-notification-empty {
        padding: var(--saino-space-8) var(--saino-space-4);
        color: var(--saino-text-muted);
        font-family: var(--saino-font-nepali);
        font-size: 12px;
        line-height: 1.8;
        text-align: center;
      }

      #saino-app .saino-notification-error {
        color: var(--saino-danger);
      }

      #saino-app .saino-notification-retry {
        display: block;
        min-height: 36px;
        margin: var(--saino-space-3) auto 0;
        padding: 7px 15px;
        border: 1px solid var(--saino-primary);
        border-radius: var(--saino-radius-sm);
        background: var(--saino-primary-soft);
        color: var(--saino-primary);
        font-family: var(--saino-font-nepali);
        font-size: 12px;
        font-weight: 650;
        cursor: pointer;
      }

      #saino-app .saino-notification-retry:hover {
        background: var(--saino-primary);
        color: var(--saino-text-inverse);
      }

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

      @media (max-width: 520px) {
        #saino-app .saino-notification-panel {
          position: fixed;
          top: calc(var(--saino-header-height) + 2px);
          right: var(--saino-space-2);
          width: calc(100vw - 20px);
          max-height: calc(100dvh - 86px);
          border-radius: var(--saino-radius-lg);
          transform-origin: top right;
        }
      }

      @media (max-width: 360px) {
        #saino-app .saino-notification-head {
          padding: 10px var(--saino-space-3);
        }

        #saino-app .saino-notification-item {
          gap: var(--saino-space-2);
          padding: 11px 10px;
        }
      }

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
