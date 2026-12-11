/* =========================================================
   SAINO — STORY VIEWER MODULE
   Viewer • Navigation • Caption Edit • Delete • Viewers
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoStoryViewer) return;

  function create(context) {
    let activeGroup = 0;
    let activeStory = 0;
    let advanceTimer = null;
    let viewerToken = 0;

    const groups = () => context.getGroups();
    const page = () => context.currentPage();
    const api = () => context.api();
    const tr = context.tr;
    const T = context.T;
    const notify = context.notify;
    const escapeHTML = context.escapeHTML;
    const avatarHTML = context.avatarHTML;
    const timeAgo = context.timeAgo;

    function clearTimer() {
      if (advanceTimer !== null) {
        global.clearTimeout(advanceTimer);
        advanceTimer = null;
      }
    }

    function isOpen() {
      return Boolean(page()?.querySelector(".saino-story-viewer"));
    }

    function isViewersOpen() {
      return Boolean(page()?.querySelector(".saino-story-viewers-modal"));
    }

    async function openGroup(userId) {
      const list = groups();
      const index = list.findIndex(
        group => String(group.user.id) === String(userId)
      );

      if (index < 0) {
        await context.loadStories();
        return;
      }

      activeGroup = index;
      activeStory = 0;

      await showStory();
    }

    async function showStory() {
      // अघिल्लो Story को Timer तुरुन्त बन्द गर्ने।
      // Signed URL ढिलो आउँदा पुरानो Timer ले नयाँ Story Skip नगरोस्।
      clearTimer();

      const list = groups();
      const group = list[activeGroup];
      const story = group?.stories[activeStory];

      if (!group || !story) {
        closeViewer();
        return;
      }

      const panel = page();
      if (!panel) return;

      const token = ++viewerToken;
      let mediaUrl = story.mediaUrl;

      try {
        if (!mediaUrl && story.mediaPath) {
          mediaUrl = await api().getSignedMediaUrl(story.mediaPath);
        }
      } catch (error) {
        console.warn("Story media URL:", error);
      }

      if (token !== viewerToken || !page()) return;

      if (!mediaUrl) {
        notify(T.failed(), "error");
        nextStory();
        return;
      }

      const own = group.user.id === context.userId();
      const isVideo =
        story.mediaType === "video" ||
        /\.(mp4|webm)(\?|$)/i.test(story.mediaPath || mediaUrl);

      const progress = group.stories.map((item, index) => `
        <span class="saino-story-progress-track">
          <i class="${
            index < activeStory
              ? "is-done"
              : index === activeStory
              ? "is-active is-timed"
              : ""
          }"></i>
        </span>
      `).join("");

      const viewer = document.createElement("section");
      viewer.className = "saino-story-viewer";
      viewer.setAttribute("role", "dialog");
      viewer.setAttribute("aria-modal", "true");

      viewer.innerHTML = `
        <div class="saino-story-viewer-backdrop"></div>

        <div class="saino-story-viewer-panel">
          <div class="saino-story-progress">${progress}</div>

          <header class="saino-story-viewer-header">
            <span class="saino-story-viewer-avatar">
              ${avatarHTML(group.user)}
            </span>

            <span
              class="saino-story-viewer-user"
              data-story-profile="${escapeHTML(group.user.id)}"
              role="button"
              tabindex="0"
            >
              <strong>${escapeHTML(group.user.name)}</strong>
              <small>${timeAgo(story.createdAt)}</small>
            </span>

            ${
              own
                ? `
                  <button
                    type="button"
                    data-story-action="edit"
                    data-story-id="${escapeHTML(story.id)}"
                  >${T.edit()}</button>

                  <button
                    type="button"
                    data-story-action="delete"
                    data-story-id="${escapeHTML(story.id)}"
                  >${T.delete()}</button>
                `
                : ""
            }

            <button
              type="button"
              data-story-action="close-viewer"
              aria-label="${T.close()}"
            >×</button>
          </header>

          <button
            type="button"
            class="saino-story-viewer-prev"
            data-story-action="previous"
            aria-label="${T.previous()}"
          >‹</button>

          <div class="saino-story-media-wrap">
            ${
              isVideo
                ? `<video class="saino-story-viewer-media" src="${escapeHTML(mediaUrl)}" autoplay playsinline controls></video>`
                : `<img class="saino-story-viewer-media" src="${escapeHTML(mediaUrl)}" alt="${escapeHTML(group.user.name)}">`
            }
          </div>

          <button
            type="button"
            class="saino-story-viewer-next"
            data-story-action="next"
            aria-label="${T.next()}"
          >›</button>

          <footer class="saino-story-viewer-footer">
            ${story.caption ? `<p>${escapeHTML(story.caption)}</p>` : ""}

            ${
              own
                ? `
                  <button
                    type="button"
                    class="saino-story-viewer-views"
                    data-story-action="viewers"
                    data-story-id="${escapeHTML(story.id)}"
                  >◉ ${T.viewers()} · ${story.viewCount}</button>
                `
                : ""
            }
          </footer>
        </div>
      `;

      panel.querySelector(".saino-story-viewer")?.remove();
      panel.appendChild(viewer);

      if (isVideo) {
        viewer.querySelector("video")?.addEventListener(
          "error",
          () => {
            if (viewer.isConnected) notify(T.failed(), "error");
          },
          { once: true }
        );
      }

      advanceTimer = global.setTimeout(() => {
        advanceTimer = null;
        if (viewer.isConnected) nextStory();
      }, 15000);

      if (!own && api()?.recordView) {
        try {
          const result = await api().recordView(story.id);

          context.resultData(result);
          context.markViewed(story.id);

        } catch (error) {
          console.warn("Story view record:", error);
        }
      }
    }

    function closeViewer() {
      viewerToken++;
      clearTimer();

      const viewer = page()?.querySelector(".saino-story-viewer");
      const video = viewer?.querySelector("video");

      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }

      viewer?.remove();
    }

    function nextStory() {
      const list = groups();
      const group = list[activeGroup];

      if (!group) return;

      if (activeStory < group.stories.length - 1) {
        activeStory++;
        showStory();
        return;
      }

      if (activeGroup < list.length - 1) {
        activeGroup++;
        activeStory = 0;
        showStory();
        return;
      }

      closeViewer();
      context.loadStories();
    }

    function previousStory() {
      if (activeStory > 0) {
        activeStory--;
        showStory();
        return;
      }

      if (activeGroup > 0) {
        activeGroup--;
        const list = groups();
        activeStory = Math.max(
          0,
          list[activeGroup].stories.length - 1
        );
        showStory();
      }
    }

    async function editStory(storyId) {
      const group = groups().find(item =>
        item.stories.some(story => String(story.id) === String(storyId))
      );

      const story = group?.stories.find(
        item => String(item.id) === String(storyId)
      );

      if (!story || group.user.id !== context.userId()) return;

      const caption = await global.SainoDialog.prompt(
        tr("नयाँ Caption लेख्नुहोस्:", "Enter a new caption:"),
        {
          defaultValue: story.caption || "",
          placeholder: tr("Caption लेख्नुहोस्...", "Enter caption..."),
          confirmText: tr("Save", "सुरक्षित गर्नुहोस्"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (caption === null) return;

      try {
        const result = await api().updateStory(storyId, {
          caption: caption.trim()
        });

        context.resultData(result);
        context.updateStory(storyId, {
          caption: caption.trim()
        });

        notify(T.edited(), "success");
        await showStory();
      } catch (error) {
        notify(error.message || T.error(), "error");
      }
    }

    async function deleteStory(storyId) {
      const confirmed = await global.SainoDialog.confirm(
        T.confirmDelete(),
        {
          danger: true,
          confirmText: tr("Delete", "मेटाउनुहोस्"),
          cancelText: tr("Cancel", "रद्द गर्नुहोस्")
        }
      );

      if (!confirmed) return;

      try {
        const result = await api().deleteStory(storyId);
        const data = context.resultData(result);

        closeViewer();

        if (data?.mediaDeleted === false) {
          notify(
            result.message || tr(
              "स्टोरी मेटियो, तर Media सफा गर्न बाँकी छ।",
              "Story deleted, but media cleanup is still pending."
            ),
            "warning"
          );
        } else {
          notify(T.deleted(), "success");
        }

        await context.loadStories();
      } catch (error) {
        console.error("Story delete:", error);
        notify(error.message || T.error(), "error");
      }
    }

    async function showViewers(storyId) {
      try {
        const result = await api().getStoryViewers(storyId);
        const data = context.resultData(result);

        const viewers = Array.isArray(data)
          ? data
          : data?.viewers || [];

        closeViewers();

        const panel = page();
        if (!panel) return;

        const modal = document.createElement("div");
        modal.className = "saino-story-viewers-modal";

        modal.innerHTML = `
          <div
            class="saino-story-modal-backdrop"
            data-story-action="close-viewers"
          ></div>

          <section
            class="saino-story-viewers-panel"
            role="dialog"
            aria-modal="true"
          >
            <header>
              <h2>${T.viewers()} (${viewers.length})</h2>
              <button
                type="button"
                data-story-action="close-viewers"
              >×</button>
            </header>

            <div class="saino-story-viewers-list">
              ${
                viewers.length
                  ? viewers.map(viewer => {
                      const person =
                        viewer.user || viewer.profile || viewer;

                      const name =
                        person.name ||
                        person.full_name ||
                        person.first_name ||
                        tr("प्रयोगकर्ता", "User");

                      const avatar =
                        person.avatar ||
                        person.avatarUrl ||
                        person.avatar_url ||
                        "";

                      return `
                        <div class="saino-story-viewer-row">
                          ${avatarHTML({ name, avatar })}
                          <strong>${escapeHTML(name)}</strong>
                          <small>${timeAgo(
                            viewer.viewedAt || viewer.viewed_at
                          )}</small>
                        </div>
                      `;
                    }).join("")
                  : `<p class="saino-story-no-viewers">${T.noViewers()}</p>`
              }
            </div>
          </section>
        `;

        panel.appendChild(modal);
      } catch (error) {
        notify(error.message || T.error(), "error");
      }
    }

    function closeViewers() {
      page()?.querySelector(".saino-story-viewers-modal")?.remove();
    }

    function openProfile(userId) {
      const id = String(userId || "").trim();
      if (!id) return;

      const profileUI = global.SainoPublicProfileUI;

      if (typeof profileUI?.open !== "function") {
        notify(
          "Public Profile उपलब्ध छैन। कृपया एप Refresh गर्नुहोस्।",
          "error"
        );
        return;
      }

      closeViewer();
      profileUI.open(id);
    }

    function handleKeydown(event) {
      if (!isOpen()) return;

      if (event.key === "ArrowRight") nextStory();
      if (event.key === "ArrowLeft") previousStory();
    }

    return Object.freeze({
      openGroup,
      closeViewer,
      nextStory,
      previousStory,
      editStory,
      deleteStory,
      showViewers,
      closeViewers,
      openProfile,
      handleKeydown,
      isOpen,
      isViewersOpen
    });
  }

  global.SainoStoryViewer = Object.freeze({ create });

})(window);
