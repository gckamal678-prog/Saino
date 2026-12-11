/* =========================================================
   SAINO — STORY UPLOAD MODULE
   Upload Modal • File Preview • Upload Process
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoStoryUpload) return;

  function create(context) {
    const previewUrls = new WeakMap();

    const IMAGE_TYPES = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif"
    ];

    const VIDEO_TYPES = [
      "video/mp4",
      "video/webm"
    ];

    const page = () => context.currentPage();
    const api = () => context.api();
    const T = context.T;
    const tr = context.tr;
    const notify = context.notify;

    function clearPreview(modal) {
      if (!modal) return;

      const url = previewUrls.get(modal);

      if (url) {
        URL.revokeObjectURL(url);
        previewUrls.delete(modal);
      }
    }

    function closeUpload(targetModal = null) {
      const modals = targetModal
        ? [targetModal]
        : [...(page()?.querySelectorAll(
            ".saino-story-upload-modal"
          ) || [])];

      modals.forEach(modal => {
        clearPreview(modal);
        modal.remove();
      });
    }

    function openUpload() {
      if (!context.userId()) {
        notify(T.login(), "error");
        return;
      }

      closeUpload();

      const panel = page();
      if (!panel) return;

      const modal = document.createElement("div");
      modal.className = "saino-story-upload-modal";

      modal.innerHTML = `
        <div
          class="saino-story-modal-backdrop"
          data-story-action="close-upload"
        ></div>

        <form
          class="saino-story-upload-form"
          data-story-upload-form
        >
          <header>
            <h2>${T.add()}</h2>
            <button
              type="button"
              data-story-action="close-upload"
              aria-label="${T.close()}"
            >×</button>
          </header>

          <label class="saino-story-file-label">
            <span class="saino-story-file-icon">▧</span>
            <strong>${T.choose()}</strong>
            <small>JPG, PNG, WebP, GIF, MP4 / WebM</small>

            <input
              type="file"
              name="media"
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
              required
            >
          </label>

          <div
            class="saino-story-upload-preview"
            data-story-preview
            hidden
          ></div>

          <textarea
            name="caption"
            maxlength="500"
            rows="3"
            placeholder="${T.caption()}"
          ></textarea>

          <div class="saino-story-upload-actions">
            <button
              type="button"
              class="saino-story-secondary"
              data-story-action="close-upload"
            >${T.cancel()}</button>

            <button
              type="submit"
              class="saino-story-primary"
            >${T.upload()}</button>
          </div>

          <p
            class="saino-story-upload-status"
            data-story-upload-status
            role="status"
          ></p>
        </form>
      `;

      panel.appendChild(modal);
    }

    function validateFile(file) {
      if (!file || !file.type) return null;

      const type = String(file.type).toLowerCase();
      const isImage = IMAGE_TYPES.includes(type);
      const isVideo = VIDEO_TYPES.includes(type);

      if (!isImage && !isVideo) return null;
      if (file.size <= 0) return null;

      const maxSize = isVideo
        ? 50 * 1024 * 1024
        : 15 * 1024 * 1024;

      if (file.size > maxSize) return null;

      return {
        isVideo,
        isImage
      };
    }

    function showPreview(file, modal) {
      const preview = modal.querySelector("[data-story-preview]");
      const input = modal.querySelector('input[name="media"]');

      if (!preview) return;

      clearPreview(modal);

      if (!file) {
        preview.hidden = true;
        preview.innerHTML = "";
        return;
      }

      const validation = validateFile(file);

      if (!validation) {
        notify(
          tr(
            "यो फाइल प्रकार वा आकार स्वीकार्य छैन।",
            "This file type or size is not supported."
          ),
          "error"
        );

        preview.hidden = true;
        preview.innerHTML = "";

        if (input) input.value = "";

        return;
      }

      const url = URL.createObjectURL(file);
      previewUrls.set(modal, url);

      preview.hidden = false;

      preview.innerHTML = validation.isVideo
        ? `<video src="${url}" controls playsinline muted></video>`
        : `<img src="${url}" alt="Story preview">`;
    }

    async function uploadStory(form) {
      if (form.dataset.uploading === "true") return;

      const modal = form.closest(".saino-story-upload-modal");

      const file = form.querySelector('[name="media"]')?.files?.[0];
      const caption =
        form.querySelector('[name="caption"]')?.value || "";

      const validation = validateFile(file);

      if (!validation) {
        notify(T.invalid(), "error");
        return;
      }

      const button = form.querySelector('[type="submit"]');
      const status = form.querySelector("[data-story-upload-status]");

      if (!button) return;

      form.dataset.uploading = "true";
      button.disabled = true;
      button.textContent = T.uploading();

      if (status) {
        status.textContent = tr(
          "कृपया पर्खनुहोस्...",
          "Please wait..."
        );
      }

      try {
        const result = await api().createStory({
          file,
          caption: caption.trim()
        });

        context.resultData(result);

        closeUpload(modal);
        notify(T.uploaded(), "success");

        // Upload पूरा हुँदा Story पेज बन्द भइसकेको छ भने
        // loadStories() ले नयाँ पेज सिर्जना गर्न पाउँदैन।
        if (context.currentPage()) {
          await context.loadStories();
        }
      } catch (error) {
        console.error("Story upload:", error);
        notify(error.message || T.error(), "error");

        if (status?.isConnected) {
          status.textContent = error.message || T.error();
        }

        if (button.isConnected) {
          button.disabled = false;
          button.textContent = T.upload();
          delete form.dataset.uploading;
        }
      }
    }

    function handleChange(event) {
      const input = event.target;

      if (
        !input.matches('input[name="media"]') ||
        !input.closest(".saino-story-upload-modal")
      ) {
        return;
      }

      showPreview(
        input.files?.[0],
        input.closest(".saino-story-upload-modal")
      );
    }

    function handleSubmit(event) {
      const form = event.target.closest("[data-story-upload-form]");
      if (!form) return;

      event.preventDefault();
      uploadStory(form);
    }

    return Object.freeze({
      openUpload,
      closeUpload,
      handleChange,
      handleSubmit,
      isOpen: () => Boolean(
        page()?.querySelector(".saino-story-upload-modal")
      )
    });
  }

  global.SainoStoryUpload = Object.freeze({ create });

})(window);
