/* =========================================================
   SAINO FEED POST EDITOR
   Create | Edit | Delete | Photo Preview | Crop
========================================================= */

(function (global) {
  "use strict";

  if (global.SainoFeedPostEditor) return;

  function create(context) {
    const {
      state,
      service,
      t,
      escape,
      toast,
      openDialog,
      closeDialog,
      confirmAction,
      loadFeed,
      renderFeed
    } = context;

    let cropURL = "";
    let cropImage = null;
    let cropZoom = 1;
    let cropX = 0;
    let cropY = 0;
    let cropRatio = "original";
    let drag = null;

    function clearPhoto() {
      state.selectedFile = null;

      const preview = document.querySelector(
        "[data-feed-selected-preview]"
      );

      const name = document.querySelector(
        "[data-feed-file-name]"
      );

      if (preview) {
        preview.innerHTML = "";
        preview.hidden = true;
      }

      if (name) name.textContent = "";

      const input = document.querySelector(
        '[data-feed-form] input[name="media"]'
      );

      if (input) input.value = "";
    }

    function showPreview() {
      const host = document.querySelector(
        "[data-feed-selected-preview]"
      );

      if (!host || !state.selectedFile) return;

      const url = URL.createObjectURL(state.selectedFile);

      host.hidden = false;

      host.innerHTML = `
        <img
          src="${escape(url)}"
          alt="${t("Photo preview", "फोटो पूर्वावलोकन")}"
        >

        <button
          type="button"
          data-feed-action="remove-photo"
        >
          ${t("Remove photo", "फोटो हटाउनुहोस्")}
        </button>
      `;

      const image = host.querySelector("img");

      image.onload = () => URL.revokeObjectURL(url);
      image.onerror = () => URL.revokeObjectURL(url);
    }

    function cleanupCrop() {
      if (cropURL) {
        URL.revokeObjectURL(cropURL);
        cropURL = "";
      }

      cropImage = null;
      cropZoom = 1;
      cropX = 0;
      cropY = 0;
      cropRatio = "original";
      drag = null;
    }

    function updateCrop(dialog) {
      if (
        !cropImage ||
        !cropImage.naturalWidth ||
        !cropImage.naturalHeight ||
        !dialog?.isConnected
      ) {
        return;
      }

      const viewport = dialog.querySelector(
        "[data-crop-window]"
      );

      const image = dialog.querySelector(
        "[data-crop-image]"
      );

      if (!viewport || !image) return;

      const ratio = cropRatio === "original"
        ? cropImage.naturalWidth / cropImage.naturalHeight
        : Number(cropRatio);

      if (!Number.isFinite(ratio) || ratio <= 0) return;

      const maxWidth = Math.max(
        1,
        Math.min(420, global.innerWidth - 48)
      );

      const maxHeight = Math.max(
        160,
        Math.min(520, global.innerHeight - 300)
      );

      let width = maxWidth;
      let height = width / ratio;

      if (height > maxHeight) {
        height = maxHeight;
        width = height * ratio;
      }

      viewport.style.width = `${width}px`;
      viewport.style.height = `${height}px`;

      const rect = viewport.getBoundingClientRect();

      if (!rect.width || !rect.height) return;

      const scale = Math.max(
        rect.width / cropImage.naturalWidth,
        rect.height / cropImage.naturalHeight
      ) * cropZoom;

      const renderedWidth = cropImage.naturalWidth * scale;
      const renderedHeight = cropImage.naturalHeight * scale;

      const maxX = Math.max(
        0,
        (renderedWidth - rect.width) / 2
      );

      const maxY = Math.max(
        0,
        (renderedHeight - rect.height) / 2
      );

      cropX = Math.max(-maxX, Math.min(maxX, cropX));
      cropY = Math.max(-maxY, Math.min(maxY, cropY));

      image.style.width = `${renderedWidth}px`;
      image.style.height = `${renderedHeight}px`;
      image.style.left = `calc(50% + ${cropX}px)`;
      image.style.top = `calc(50% + ${cropY}px)`;
      image.style.transform = "translate(-50%, -50%)";

      dialog.dataset.cropScale = String(scale);
    }

    function createCroppedFile(file, dialog) {
      return new Promise((resolve, reject) => {
        if (
          !cropImage ||
          !cropImage.naturalWidth ||
          !cropImage.naturalHeight
        ) {
          reject(new Error("फोटो तयार छैन।"));
          return;
        }

        const viewport = dialog.querySelector(
          "[data-crop-window]"
        );

        if (!viewport) {
          reject(new Error("Crop क्षेत्र भेटिएन।"));
          return;
        }

        const rect = viewport.getBoundingClientRect();
        const scale = Number(dialog.dataset.cropScale);

        if (!scale || !rect.width || !rect.height) {
          reject(new Error("Crop क्षेत्र तयार छैन।"));
          return;
        }

        const sourceWidth = rect.width / scale;
        const sourceHeight = rect.height / scale;

        const sx = Math.max(
          0,
          Math.min(
            cropImage.naturalWidth - sourceWidth,
            (cropImage.naturalWidth - sourceWidth) / 2 -
              cropX / scale
          )
        );

        const sy = Math.max(
          0,
          Math.min(
            cropImage.naturalHeight - sourceHeight,
            (cropImage.naturalHeight - sourceHeight) / 2 -
              cropY / scale
          )
        );

        const outputWidth = 1200;
        const outputHeight = Math.max(
          1,
          Math.round(
            outputWidth * rect.height / rect.width
          )
        );

        const canvas = document.createElement("canvas");

        canvas.width = outputWidth;
        canvas.height = outputHeight;

        const drawing = canvas.getContext("2d");

        if (!drawing) {
          reject(new Error("Photo editor उपलब्ध छैन।"));
          return;
        }

        try {
          drawing.drawImage(
            cropImage,
            sx,
            sy,
            sourceWidth,
            sourceHeight,
            0,
            0,
            outputWidth,
            outputHeight
          );
        } catch (error) {
          reject(error);
          return;
        }

        const requestedType = [
          "image/png",
          "image/webp"
        ].includes(file.type)
          ? file.type
          : "image/jpeg";

        canvas.toBlob(blob => {
          if (!blob && requestedType === "image/webp") {
            canvas.toBlob(
              fallback => finishBlob(fallback, "image/jpeg"),
              "image/jpeg",
              0.92
            );
            return;
          }

          finishBlob(blob, requestedType);
        }, requestedType, 0.92);

        function finishBlob(blob, fallbackType) {
          if (!blob) {
            reject(new Error("फोटो तयार गर्न सकिएन।"));
            return;
          }

          const type = blob.type || fallbackType;

          const extension = {
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp"
          }[type] || "jpg";

          try {
            resolve(new File(
              [blob],
              `saino-post-${Date.now()}.${extension}`,
              {
                type,
                lastModified: Date.now()
              }
            ));
          } catch (error) {
            reject(error);
          }
        }
      });
    }

    function openCrop(file) {
      if (!file) return;

      cleanupCrop();

      if (file.type === "image/gif") {
        state.selectedFile = file;
        showPreview();

        toast(
          t(
            "Animated GIF is ready to upload.",
            "GIF फोटो अपलोडका लागि तयार भयो।"
          )
        );

        return;
      }

      cropZoom = 1;
      cropX = 0;
      cropY = 0;
      cropRatio = "original";

      const dialog = openDialog(
        t("Adjust photo", "फोटो मिलाउनुहोस्"),

        `
          <div class="saino-crop-stage">
            <div
              class="saino-crop-window"
              data-crop-window
            >
              <img
                data-crop-image
                alt="${t("Crop photo", "फोटो Crop गर्नुहोस्")}"
                draggable="false"
              >
            </div>
          </div>

          <div class="saino-crop-controls">
            <label>
              ${t("Crop ratio", "फोटोको अनुपात")}

              <select data-crop-ratio>
                <option value="original">
                  ${t("Original", "मूल अनुपात")}
                </option>
                <option value="1">1 : 1</option>
                <option value="0.8">4 : 5</option>
                <option value="1.7777778">16 : 9</option>
              </select>
            </label>

            <label>
              ${t("Zoom", "जुम")}

              <input
                type="range"
                data-crop-zoom
                min="1"
                max="3"
                step="0.05"
                value="1"
              >
            </label>

            <p>
              ${t(
                "Drag the photo to adjust its position.",
                "फोटो तानेर आफ्नो चाहनाअनुसार मिलाउनुहोस्।"
              )}
            </p>
          </div>
        `,

        `
          <button
            type="button"
            class="secondary"
            data-crop-cancel
          >
            ${t("Cancel", "रद्द गर्नुहोस्")}
          </button>

          <button
            type="button"
            data-crop-save
          >
            ${t("Use photo", "फोटो राख्नुहोस्")}
          </button>
        `
      );

      const viewport = dialog.querySelector(
        "[data-crop-window]"
      );

      const image = dialog.querySelector(
        "[data-crop-image]"
      );

      const ratioSelect = dialog.querySelector(
        "[data-crop-ratio]"
      );

      const zoomInput = dialog.querySelector(
        "[data-crop-zoom]"
      );

      const saveButton = dialog.querySelector(
        "[data-crop-save]"
      );

      if (
        !viewport ||
        !image ||
        !ratioSelect ||
        !zoomInput ||
        !saveButton
      ) {
        closeDialog();
        cleanupCrop();

        toast(
          t(
            "Photo editor could not open.",
            "फोटो Crop खोल्न सकिएन।"
          ),
          true
        );

        return;
      }

      cropImage = image;
      cropURL = URL.createObjectURL(file);

      image.onload = () => {
        if (dialog.isConnected) updateCrop(dialog);
      };

      image.onerror = () => {
        closeDialog();
        cleanupCrop();

        toast(
          t(
            "Could not read this photo.",
            "यो फोटो पढ्न सकिएन।"
          ),
          true
        );
      };

      image.src = cropURL;

      ratioSelect.addEventListener("change", () => {
        cropRatio = ratioSelect.value;
        cropX = 0;
        cropY = 0;
        updateCrop(dialog);
      });

      zoomInput.addEventListener("input", () => {
        cropZoom = Number(zoomInput.value) || 1;
        updateCrop(dialog);
      });

      viewport.addEventListener("pointerdown", event => {
        if (!cropImage?.naturalWidth) return;

        event.preventDefault();

        drag = {
          x: event.clientX,
          y: event.clientY,
          startX: cropX,
          startY: cropY
        };

        viewport.setPointerCapture?.(event.pointerId);
      });

      viewport.addEventListener("pointermove", event => {
        if (!drag) return;

        event.preventDefault();

        cropX = drag.startX + (event.clientX - drag.x);
        cropY = drag.startY + (event.clientY - drag.y);

        updateCrop(dialog);
      });

      const stopDrag = () => {
        drag = null;
      };

      viewport.addEventListener("pointerup", stopDrag);
      viewport.addEventListener("pointercancel", stopDrag);
      viewport.addEventListener("lostpointercapture", stopDrag);

      dialog.querySelector(
        "[data-crop-cancel]"
      ).addEventListener("click", () => {
        closeDialog();
        cleanupCrop();
      });

      dialog.querySelector(
        "[data-dialog-close]"
      ).addEventListener("click", cleanupCrop);

      dialog.addEventListener("cancel", cleanupCrop);

      dialog.addEventListener("click", event => {
        if (event.target === dialog) cleanupCrop();
      });

      saveButton.addEventListener("click", async () => {
        if (!cropImage?.naturalWidth) {
          toast(
            t(
              "Photo is still loading.",
              "फोटो लोड हुँदैछ।"
            ),
            true
          );
          return;
        }

        saveButton.disabled = true;

        try {
          const croppedFile = await createCroppedFile(
            file,
            dialog
          );

          state.selectedFile = croppedFile;

          closeDialog();
          cleanupCrop();
          showPreview();

          toast(
            t("Photo is ready.", "फोटो तयार भयो।")
          );
        } catch (error) {
          toast(
            error?.message ||
              t(
                "Could not crop photo.",
                "फोटो Crop गर्न सकिएन।"
              ),
            true
          );

          saveButton.disabled = false;
        }
      });
    }

    async function publish(form) {
      if (state.creating) return;

      const content = String(
        form.elements.text.value || ""
      ).trim();

      const visibility = form.elements.visibility.value;
      const file = state.selectedFile;

      if (!content && !file) {
        toast(
          t(
            "Write something or add a photo.",
            "केही लेख्नुहोस् वा फोटो थप्नुहोस्।"
          ),
          true
        );
        return;
      }

      const button = form.querySelector(
        "[data-feed-submit]"
      );

      state.creating = true;

      if (button) button.disabled = true;

      try {
        const result = await service().createPost({
          text: content,
          media: file,
          visibility
        });

        if (!result?.ok) {
          throw new Error(
            result?.message ||
              t(
                "Post could not be published.",
                "पोस्ट प्रकाशित भएन।"
              )
          );
        }

        form.reset();
        clearPhoto();

        toast(
          result.message ||
            t(
              "Post published.",
              "पोस्ट प्रकाशित भयो।"
            )
        );

        await loadFeed();
      } catch (error) {
        toast(error.message, true);
      } finally {
        state.creating = false;

        if (button?.isConnected) {
          button.disabled = false;
        }
      }
    }

    async function editPost(id) {
      if (state.editing) return;

      const post = state.posts.find(
        item => String(item.id) === String(id)
      );

      if (!post) return;

      const dialog = openDialog(
        t("Edit post", "पोस्ट सम्पादन"),

        `
          <label>
            ${t("Post text", "पोस्ट विवरण")}

            <textarea
              name="edit-content"
              maxlength="10000"
              rows="5"
            >${escape(post.text || "")}</textarea>
          </label>

          <label>
            ${t(
              "Who can see this?",
              "यो पोस्ट कसले हेर्न सक्छ?"
            )}

            <select name="edit-visibility">
              <option
                value="public"
                ${post.visibility === "public" ? "selected" : ""}
              >
                ${t("Public", "सबैले")}
              </option>

              <option
                value="friends"
                ${post.visibility === "friends" ? "selected" : ""}
              >
                ${t("Friends", "साथीहरू")}
              </option>

              <option
                value="only_me"
                ${post.visibility === "only_me" ? "selected" : ""}
              >
                ${t("Only me", "मात्र म")}
              </option>
            </select>
          </label>
        `,

        `
          <button
            type="button"
            class="secondary"
            data-edit-cancel
          >
            ${t("Cancel", "रद्द गर्नुहोस्")}
          </button>

          <button
            type="button"
            data-edit-save
          >
            ${t("Save changes", "सुरक्षित गर्नुहोस्")}
          </button>
        `
      );

      dialog.querySelector(
        "[data-edit-cancel]"
      ).addEventListener("click", closeDialog);

      dialog.querySelector(
        "[data-edit-save]"
      ).addEventListener("click", async () => {
        const content = dialog.querySelector(
          "[name=edit-content]"
        ).value.trim();

        const visibility = dialog.querySelector(
          "[name=edit-visibility]"
        ).value;

        if (!content && !post.mediaUrl) {
          toast(
            t(
              "Post cannot be empty.",
              "पोस्ट खाली हुन मिल्दैन।"
            ),
            true
          );
          return;
        }

        state.editing = true;

        const button = dialog.querySelector(
          "[data-edit-save]"
        );

        button.disabled = true;

        try {
          const result = await service().updatePost(
            id,
            { text: content, visibility }
          );

          if (!result?.ok) {
            throw new Error(
              result?.message ||
                t(
                  "Post update failed.",
                  "पोस्ट अपडेट भएन।"
                )
            );
          }

          closeDialog();
          await loadFeed();

          toast(
            t(
              "Post updated.",
              "पोस्ट अपडेट भयो।"
            )
          );
        } catch (error) {
          toast(error.message, true);
          button.disabled = false;
        } finally {
          state.editing = false;
        }
      });
    }

    async function deletePost(id) {
      const post = state.posts.find(
        item => String(item.id) === String(id)
      );

      if (
        !post ||
        String(post.authorId) !== String(state.userId)
      ) {
        return;
      }

      const confirmed = await confirmAction(
        t(
          "Delete this post? This action cannot be undone.",
          "यो पोस्ट मेटाउने हो? मेटाएपछि फिर्ता ल्याउन सकिँदैन।"
        ),
        t("Delete post", "पोस्ट मेटाउनुहोस्")
      );

      if (!confirmed) return;

      try {
        const result = await service().deletePost(id);

        if (!result?.ok) {
          throw new Error(
            result?.message ||
              t(
                "Post could not be deleted.",
                "पोस्ट मेटाउन सकिएन।"
              )
          );
        }

        state.posts = state.posts.filter(
          item => String(item.id) !== String(id)
        );

        renderFeed();

        toast(
          t("Post deleted.", "पोस्ट मेटियो।")
        );
      } catch (error) {
        toast(error.message, true);
      }
    }

    return Object.freeze({
      clearPhoto,
      showPreview,
      openCrop,
      publish,
      editPost,
      deletePost,
      cleanupCrop
    });
  }

  global.SainoFeedPostEditor = Object.freeze({
    create
  });

})(window);
