
/* =========================================================
   SAINO — STORY UPLOAD MODULE
   Upload Modal • File Preview • Upload Process
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoStoryUpload) return;

  function create(context) {
    let previewUrl = null;

    const page = () => context.currentPage();
    const api = () => context.api();
    const T = context.T;
    const tr = context.tr;
    const notify = context.notify;

    function clearPreview() {
      if (!previewUrl) return;

      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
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

    function showPreview(file, modal) {
      const preview = modal.querySelector("[data-story-preview]");
      if (!preview) return;

      clearPreview();

      if (!file) {
        preview.hidden = true;
        preview.innerHTML = "";
        return;
      }

      if (
        !file.type.startsWith("image/") &&
        !file.type.startsWith("video/")
      ) {
        notify(T.invalid(), "error");
        preview.hidden = true;
        preview.innerHTML = "";
        return;
      }

      previewUrl = URL.createObjectURL(file);
      preview.hidden = false;

      preview.innerHTML = file.type.startsWith("video/")
        ? `<video src="${previewUrl}" controls playsinline></video>`
        : `<img src="${previewUrl}" alt="Story preview">`;
    }

    function closeUpload() {
      page()?.querySelector(".saino-story-upload-modal")?.remove();
      clearPreview();
    }

    async function uploadStory(form) {
      if (form.dataset.uploading === "true") return;

      const file = form.querySelector('[name="media"]')?.files?.[0];
      const caption =
        form.querySelector('[name="caption"]')?.value || "";

      if (!file) {
        notify(T.invalid(), "error");
        return;
      }

      const isVideo = file.type.startsWith("video/");
      const isImage = file.type.startsWith("image/");

      if (!isVideo && !isImage) {
        notify(T.invalid(), "error");
        return;
      }

      if (file.size > (isVideo ? 50 : 15) * 1024 * 1024) {
        notify(
          tr("फाइलको आकार धेरै ठूलो छ।", "File is too large."),
          "error"
        );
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

        closeUpload();
        notify(T.uploaded(), "success");

        await context.loadStories();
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
