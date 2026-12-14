
"use strict";

/*
 * SAINO — SUPABASE POSTS ADAPTER
 *
 * Responsibilities:
 * - Authenticated feed and own posts
 * - Saved posts from Supabase
 * - Public profile posts (RLS protected)
 * - Create, update and delete posts
 * - Post visibility: public, friends, only_me
 * - Private Storage image upload
 * - Short-lived signed media URLs
 * - Realtime post and comment changes
 */

(function (global) {
  "use strict";

  if (global.KSKSupabasePosts) return;

  const TABLE = "posts";
  const BUCKET = "posts-media";

  const MAX_CONTENT_LENGTH = 10000;
  const MAX_FILE_SIZE = 10 * 1024 * 1024;

  const SIGNED_URL_SECONDS = 300;
  const SIGNED_URL_REFRESH_MARGIN = 15000;

  const ALLOWED_VISIBILITY = [
    "public",
    "friends",
    "only_me"
  ];

  const ALLOWED_TYPES = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif"
  ];

  const SELECT_COLUMNS = [
    "id",
    "user_id",
    "content",
    "media_path",
    "media_mime_type",
    "author_name",
    "visibility",
    "created_at",
    "updated_at",
    "post_comments(count)"
  ].join(",");

  const SIGNED_URL_CACHE = new Map();

  let realtimeChannel = null;
  let realtimeUserId = "";
  let realtimeStarting = false;

  function getAuth() {
    return global.KSKSupabaseAuth || null;
  }

  function makeResult(ok, code, data = null, message = "") {
    return { ok, code, data, message };
  }

  function getErrorMessage(error) {
    return String(
      error?.message ||
      error?.details ||
      error?.hint ||
      "पोस्टसम्बन्धी काम पूरा गर्न सकिएन।"
    );
  }

  function dispatchPostChange(detail = {}) {
    global.dispatchEvent(
      new CustomEvent("ksk:posts-cloud-change", {
        detail
      })
    );
  }

  function clearSignedUrlCache() {
    SIGNED_URL_CACHE.clear();
  }

  async function getContext() {
    const auth = getAuth();

    if (!auth) {
      throw new Error("Supabase Authentication उपलब्ध छैन।");
    }

    if (typeof auth.initialize !== "function") {
      throw new Error("Supabase Auth Initialization उपलब्ध छैन।");
    }

    const initialized = await auth.initialize();

    if (!initialized) {
      throw new Error(
        "Supabase Authentication सुरु हुन सकेन। फेरि प्रयास गर्नुहोस्।"
      );
    }

    if (!auth.isAuthenticated?.()) {
      throw new Error("पहिले आफ्नो खातामा लगइन गर्नुहोस्।");
    }

    const client = auth.getClient?.();
    const user = auth.getUser?.();

    if (!client || !user?.id) {
      throw new Error(
        "लगइन Session प्राप्त भएन। फेरि प्रयास गर्नुहोस्।"
      );
    }

    return { client, user };
  }

  function cleanContent(value) {
    const content = String(value ?? "").trim();

    if (content.length > MAX_CONTENT_LENGTH) {
      throw new Error(
        `पोस्ट बढीमा ${MAX_CONTENT_LENGTH} अक्षरको हुनुपर्छ।`
      );
    }

    return content;
  }

  function cleanVisibility(value) {
    const visibility = String(value || "public")
      .trim()
      .toLowerCase();

    if (!ALLOWED_VISIBILITY.includes(visibility)) {
      throw new Error("पोस्टको Privacy विकल्प मान्य छैन।");
    }

    return visibility;
  }

  function getFileExtension(file) {
    const extensions = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif"
    };

    return extensions[
      String(file?.type || "").toLowerCase()
    ] || "";
  }

  function validateMedia(file) {
    if (!file) return true;

    if (!(file instanceof Blob)) {
      throw new Error("फोटो फाइल सही छैन।");
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      throw new Error(
        "JPEG, PNG, WebP वा GIF फोटो मात्र प्रयोग गर्न सकिन्छ।"
      );
    }

    if (file.size <= 0) {
      throw new Error("फोटो खाली छ।");
    }

    if (file.size > MAX_FILE_SIZE) {
      throw new Error(
        "फोटोको आकार 10 MB भन्दा बढी हुनुहुँदैन।"
      );
    }

    return true;
  }

  async function getAuthorProfile(user = null) {
  let profile = null;

  try {
    const profileAPI = global.KSKSupabaseProfile;

    if (profileAPI?.getMyProfile) {
      profile = await profileAPI.getMyProfile();
    }
  } catch (error) {
    console.warn(
      "Post author profile lookup failed; using account fallback:",
      error
    );
  }

  const metadata =
    user?.user_metadata ||
    user?.app_metadata ||
    {};

  const metadataName = [
    metadata.full_name,
    metadata.name,
    metadata.display_name,
    [metadata.first_name, metadata.last_name]
      .filter(Boolean)
      .join(" ")
  ].find(value => String(value || "").trim());

  const emailName = String(user?.email || "")
    .split("@")[0]
    .trim();

  const name = String(
    profile?.name ||
    metadataName ||
    emailName ||
    "Saino सदस्य"
  ).trim();

  return {
    name: name.slice(0, 120) || "Saino सदस्य"
  };
}

  function createId() {
    return global.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  async function uploadMedia(client, userId, file, postId) {
    if (!file) return null;

    validateMedia(file);

    const extension = getFileExtension(file);

    if (!extension) {
      throw new Error("फोटोको प्रकार पहिचान गर्न सकिएन।");
    }

    const path =
      `${userId}/${postId}/${createId()}.${extension}`;

    const { data, error } = await client
      .storage
      .from(BUCKET)
      .upload(path, file, {
        cacheControl: "300",
        contentType: file.type,
        upsert: false
      });

    if (error) throw error;

    return {
      path: data?.path || path,
      mimeType: file.type
    };
  }

  /*
   * BATCH SIGNED MEDIA URL LOOKUP
   *
   * Reuses unexpired URLs and signs all expired/missing paths in one
   * Storage request. This avoids one network request per feed photo.
   */
  async function getSignedMediaUrlMap(paths, clientOverride = null) {
    const uniquePaths = [
      ...new Set(
        (paths || [])
          .map(path => String(path || "").trim())
          .filter(Boolean)
      )
    ];

    const urlMap = new Map();
    const pathsToSign = [];
    const now = Date.now();

    uniquePaths.forEach(path => {
      const cached = SIGNED_URL_CACHE.get(path);

      if (
        cached &&
        cached.expiresAt > now + SIGNED_URL_REFRESH_MARGIN
      ) {
        urlMap.set(path, cached.url);
      } else {
        pathsToSign.push(path);
      }
    });

    if (!pathsToSign.length) return urlMap;

    let client = clientOverride;

    if (!client) {
      const context = await getContext();
      client = context.client;
    }

    try {
      const { data, error } = await client
        .storage
        .from(BUCKET)
        .createSignedUrls(pathsToSign, SIGNED_URL_SECONDS);

      if (error) throw error;

      const expiresAt = Date.now() + SIGNED_URL_SECONDS * 1000;

      (Array.isArray(data) ? data : []).forEach(item => {
        const path = String(item?.path || "").trim();
        const url = String(item?.signedUrl || "").trim();

        if (!path || !url || item?.error) return;

        SIGNED_URL_CACHE.set(path, {
          url,
          expiresAt
        });

        urlMap.set(path, url);
      });

    } catch (error) {
      // A Storage signing problem must not prevent text-only posts loading.
      console.warn("Batch post media signing failed:", error);
    }

    return urlMap;
  }

  async function getSignedMediaUrl(path, clientOverride = null) {
    const mediaPath = String(path || "").trim();

    if (!mediaPath) return "";

    const urlMap = await getSignedMediaUrlMap(
      [mediaPath],
      clientOverride
    );

    return urlMap.get(mediaPath) || "";
  }

  /* AUTHOR AVATAR LOOKUP */

  async function getAuthorAvatarMap(rows, client) {
    const userIds = [
      ...new Set(
        (rows || [])
          .map(row => String(row?.user_id || "").trim())
          .filter(Boolean)
      )
    ];

    const avatarMap = new Map();

    if (!userIds.length || !client) {
      return avatarMap;
    }

    const { data, error } = await client.rpc(
      "get_profile_cards",
      { p_user_ids: userIds }
    );

    if (error) {
      console.warn(
        "Privacy-filtered author avatar lookup failed:",
        error
      );
      return avatarMap;
    }

    (Array.isArray(data) ? data : []).forEach(profile => {
      const id = String(profile?.id || "").trim();
      const avatar = String(profile?.avatar_url || "").trim();

      if (id && avatar) {
        avatarMap.set(id, avatar);
      }
    });

    return avatarMap;
  }

  /* NORMALIZE SINGLE POST */

  function readEmbeddedCommentCount(row) {
    const relation = row?.post_comments;
    const stats = Array.isArray(relation)
      ? relation[0]
      : relation;

    return Math.max(0, Number(stats?.count) || 0);
  }

  async function normalizePost(
    row,
    client,
    avatarMap = null,
    commentCount = null,
    mediaUrlMap = null
  ) {
    if (!row) return null;

    const mediaPath = String(row.media_path || "").trim();
    let mediaUrl = "";

    if (mediaPath) {
      try {
        if (mediaUrlMap instanceof Map) {
          mediaUrl = mediaUrlMap.get(mediaPath) || "";
        } else {
          mediaUrl = await getSignedMediaUrl(mediaPath, client);
        }
      } catch (error) {
        console.warn(
          "Post media URL could not be created:",
          error
        );
      }
    }

    const authorId = String(row.user_id || "").trim();

    const effectiveAvatarMap = avatarMap instanceof Map
      ? avatarMap
      : await getAuthorAvatarMap([row], client);

    const currentAvatar = effectiveAvatarMap.get(authorId);

    // Historical post snapshots must never override current photo privacy.
    const authorAvatar = currentAvatar || "";

    const finalCommentCount = commentCount === null ||
      commentCount === undefined
      ? readEmbeddedCommentCount(row)
      : Number(commentCount) || 0;

    return {
      id: row.id,

      author: row.author_name || "सदस्य",
      authorId,
      authorAvatar,
      authorInitial: String(row.author_name || "स").charAt(0),

      text: row.content || "",

      mediaPath,
      mediaType: row.media_mime_type || "",
      mediaUrl,

      visibility: ALLOWED_VISIBILITY.includes(row.visibility)
        ? row.visibility
        : "public",

      createdAt: row.created_at || "",
      updatedAt: row.updated_at || "",

      likes: 0,
      liked: false,
      comments: [],

      commentCount: Math.max(0, finalCommentCount),

      reactionCounts: {}
    };
  }

  /*
   * NORMALIZE FEED ROWS
   *
   * post_comments(count) is returned as part of the posts query through
   * the verified post_comments_post_id_fkey relationship. This avoids
   * downloading every comment row and paging through the entire table.
   *
   * Author avatars and private media URLs are resolved in parallel.
   */
  async function normalizeRows(rows, client) {
    const sourceRows = Array.isArray(rows) ? rows : [];

    if (!sourceRows.length) return [];

    const mediaPaths = sourceRows
      .map(row => String(row?.media_path || "").trim())
      .filter(Boolean);

    const [avatarMap, mediaUrlMap] = await Promise.all([
      getAuthorAvatarMap(sourceRows, client),
      getSignedMediaUrlMap(mediaPaths, client)
    ]);

    return Promise.all(
      sourceRows.map(row =>
        normalizePost(
          row,
          client,
          avatarMap,
          null,
          mediaUrlMap
        )
      )
    );
  }

  /* REALTIME */

  async function stopRealtime() {
    const auth = getAuth();
    const client = auth?.getClient?.();
    const oldChannel = realtimeChannel;

    realtimeChannel = null;
    realtimeUserId = "";

    if (oldChannel && client?.removeChannel) {
      try {
        await client.removeChannel(oldChannel);
      } catch (error) {
        console.warn("Posts Realtime cleanup failed:", error);
      }
    }

    return true;
  }

  async function startRealtime() {
    if (realtimeStarting) return false;

    let context;

    try {
      context = await getContext();
    } catch (_) {
      await stopRealtime();
      return false;
    }

    const { client, user } = context;

    if (
      realtimeChannel &&
      realtimeUserId === user.id
    ) {
      return true;
    }

    realtimeStarting = true;

    try {
      await stopRealtime();

      const channel = client
        .channel("ksk-posts-live")

        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: TABLE
          },
          payload => {
            dispatchPostChange({
              action: "realtime",
              eventType: payload?.eventType || "",
              postId:
                payload?.new?.id ||
                payload?.old?.id ||
                ""
            });
          }
        )

        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "post_comments"
          },
          payload => {
            dispatchPostChange({
              action: "comment-realtime",
              eventType: payload?.eventType || "",
              postId:
                payload?.new?.post_id ||
                payload?.old?.post_id ||
                ""
            });
          }
        );

      realtimeChannel = channel;
      realtimeUserId = user.id;

      const result = await channel.subscribe(status => {
        if (status === "CHANNEL_ERROR") {
          console.warn("Posts Realtime channel error.");
        }

        if (status === "TIMED_OUT") {
          console.warn("Posts Realtime connection timed out.");
        }

        if (status === "SUBSCRIBED") {
          console.info("Posts Realtime connected.");
        }
      });

      return Boolean(result || realtimeChannel === channel);

    } catch (error) {
      console.warn("Posts Realtime could not start:", error);

      realtimeChannel = null;
      realtimeUserId = "";

      return false;

    } finally {
      realtimeStarting = false;
    }
  }

  /* INITIALIZE */

  async function initialize() {
    try {
      const context = await getContext();

      startRealtime().catch(error => {
        console.warn("Posts Realtime startup failed:", error);
      });

      return Boolean(context.client && context.user?.id);

    } catch (error) {
      console.error(
        "Supabase Posts initialization failed:",
        error
      );

      return false;
    }
  }

  /* READ FEED */

  async function getFeed(options = {}) {
    try {
      const { client } = await getContext();

      const requestedLimit = Number(options.limit || 50);

      const limit = Math.min(
        100,
        Math.max(
          1,
          Number.isFinite(requestedLimit) ? requestedLimit : 50
        )
      );

      let query = client
        .from(TABLE)
        .select(SELECT_COLUMNS)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit);

      if (options.before) {
        query = query.lt("created_at", options.before);
      }

      const { data, error } = await query;

      if (error) throw error;

      const posts = await normalizeRows(data, client);

      return makeResult(true, "FEED_LOADED", posts);

    } catch (error) {
      console.error("Supabase Feed Load Failed:", error);

      return makeResult(
        false,
        "FEED_LOAD_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /* READ SAVED POSTS */

  async function getSavedPosts(options = {}) {
    try {
      const { client, user } = await getContext();

      const { data: savedRows, error: savedError } = await client
        .from("saved_posts")
        .select("post_id,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });

      if (savedError) throw savedError;

      const savedIds = (Array.isArray(savedRows) ? savedRows : [])
        .map(row => String(row?.post_id || "").trim())
        .filter(Boolean);

      if (!savedIds.length) {
        return makeResult(true, "SAVED_POSTS_LOADED", []);
      }

      const uniqueIds = [...new Set(savedIds)];
      const posts = [];
      const batchSize = 100;

      for (let offset = 0; offset < uniqueIds.length; offset += batchSize) {
        const batch = uniqueIds.slice(offset, offset + batchSize);

        const { data, error } = await client
          .from(TABLE)
          .select(SELECT_COLUMNS)
          .in("id", batch);

        if (error) throw error;

        if (Array.isArray(data)) posts.push(...data);
      }

      const normalized = await normalizeRows(posts, client);

      const orderMap = new Map(
        uniqueIds.map((id, index) => [id, index])
      );

      normalized.sort((a, b) =>
        (orderMap.get(String(a?.id || "")) ?? Number.MAX_SAFE_INTEGER) -
        (orderMap.get(String(b?.id || "")) ?? Number.MAX_SAFE_INTEGER)
      );

      return makeResult(true, "SAVED_POSTS_LOADED", normalized);

    } catch (error) {
      console.error("Supabase Saved Posts Load Failed:", error);

      return makeResult(
        false,
        "SAVED_POSTS_LOAD_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /* READ MY POSTS */

  async function getMyPosts(options = {}) {
    try {
      const { client, user } = await getContext();

      const requestedLimit = Number(options.limit || 50);

      const limit = Math.min(
        100,
        Math.max(
          1,
          Number.isFinite(requestedLimit) ? requestedLimit : 50
        )
      );

      const { data, error } = await client
        .from(TABLE)
        .select(SELECT_COLUMNS)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit);

      if (error) throw error;

      const posts = await normalizeRows(data, client);

      return makeResult(true, "MY_POSTS_LOADED", posts);

    } catch (error) {
      console.error("My Posts Load Failed:", error);

      return makeResult(
        false,
        "MY_POSTS_LOAD_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /*
   * READ ANOTHER USER'S VISIBLE POSTS
   *
   * RLS enforces:
   * - public visibility;
   * - accepted friendship for friends-only posts;
   * - owner-only visibility for private posts;
   * - block restrictions in either direction.
   *
   * This function does not bypass database permissions.
   */

  async function getUserPosts(userId, options = {}) {
    try {
      const id = String(userId || "").trim();

      if (!id) {
        throw new Error("प्रयोगकर्ताको ID उपलब्ध छैन।");
      }

      const { client } = await getContext();

      const requestedLimit = Number(options.limit || 50);

      const limit = Math.min(
        100,
        Math.max(
          1,
          Number.isFinite(requestedLimit) ? requestedLimit : 50
        )
      );

      let query = client
        .from(TABLE)
        .select(SELECT_COLUMNS)
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(limit);

      if (options.before) {
        query = query.lt("created_at", options.before);
      }

      const { data, error } = await query;

      if (error) throw error;

      const posts = await normalizeRows(data, client);

      return makeResult(true, "USER_POSTS_LOADED", posts);

    } catch (error) {
      console.error("User Posts Load Failed:", error);

      return makeResult(
        false,
        "USER_POSTS_LOAD_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /* CREATE POST */

  async function createPost(input = {}) {
    let uploadedPath = "";
    let uploadClient = null;

    try {
      const { client, user } = await getContext();

      uploadClient = client;

      const content = cleanContent(input.text);
      const visibility = cleanVisibility(input.visibility);
      const file = input.media || null;

      validateMedia(file);

      if (!content && !file) {
        throw new Error("केही लेख्नुहोस् वा फोटो थप्नुहोस्।");
      }

    const profile = await getAuthorProfile(user);
      const postId = createId();

      let media = null;

      if (file) {
        media = await uploadMedia(
          client,
          user.id,
          file,
          postId
        );

        uploadedPath = media.path;
      }

      const payload = {
        id: postId,
        user_id: user.id,
        content,
        media_path: media?.path || null,
        media_mime_type: media?.mimeType || null,
        author_name: profile.name,
        visibility
      };

      const { data, error } = await client
        .from(TABLE)
        .insert(payload)
        .select(SELECT_COLUMNS)
        .single();

      if (error) throw error;

      const post = await normalizePost(data, client);

      dispatchPostChange({
        action: "create",
        post
      });

      return makeResult(
        true,
        "POST_CREATED",
        post,
        "पोस्ट सफलतापूर्वक प्रकाशित भयो।"
      );

    } catch (error) {
      if (uploadedPath && uploadClient) {
        try {
          const { error: cleanupError } = await uploadClient
            .storage
            .from(BUCKET)
            .remove([uploadedPath]);

          if (cleanupError) {
            console.warn(
              "Failed upload cleanup:",
              cleanupError
            );
          }

        } catch (cleanupError) {
          console.warn("Failed upload cleanup:", cleanupError);
        }

        SIGNED_URL_CACHE.delete(uploadedPath);
      }

      console.error("Post Creation Failed:", error);

      return makeResult(
        false,
        "POST_CREATE_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /* UPDATE POST */

  async function updatePost(postId, changes = {}) {
    try {
      const { client, user } = await getContext();

      const id = String(postId || "").trim();

      if (!id) {
        throw new Error("पोस्ट ID उपलब्ध छैन।");
      }

      const payload = {};

      if (
        Object.prototype.hasOwnProperty.call(changes, "text")
      ) {
        payload.content = cleanContent(changes.text);
      }

      if (
        Object.prototype.hasOwnProperty.call(changes, "visibility")
      ) {
        payload.visibility = cleanVisibility(changes.visibility);
      }

      if (!Object.keys(payload).length) {
        throw new Error("अपडेट गर्न कुनै विवरण प्राप्त भएन।");
      }

      payload.updated_at = new Date().toISOString();

      const { data, error } = await client
        .from(TABLE)
        .update(payload)
        .eq("id", id)
        .eq("user_id", user.id)
        .select(SELECT_COLUMNS)
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "पोस्ट भेटिएन वा सम्पादन गर्ने अनुमति छैन।"
        );
      }

      if (data.media_path) {
        SIGNED_URL_CACHE.delete(data.media_path);
      }

      const post = await normalizePost(data, client);

      dispatchPostChange({
        action: "update",
        post,
        postId: id
      });

      return makeResult(
        true,
        "POST_UPDATED",
        post,
        "पोस्ट अपडेट भयो।"
      );

    } catch (error) {
      console.error("Post Update Failed:", error);

      return makeResult(
        false,
        "POST_UPDATE_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /* DELETE POST */

  async function deletePost(postId) {
    try {
      const { client, user } = await getContext();

      const id = String(postId || "").trim();

      if (!id) {
        throw new Error("पोस्ट ID उपलब्ध छैन।");
      }

      const { data, error } = await client
        .from(TABLE)
        .delete()
        .eq("id", id)
        .eq("user_id", user.id)
        .select("id,media_path")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "पोस्ट भेटिएन वा मेटाउने अनुमति छैन।"
        );
      }

      if (data.media_path) {
        try {
          const { error: storageError } = await client
            .storage
            .from(BUCKET)
            .remove([data.media_path]);

          if (storageError) {
            console.warn(
              "Post deleted but media cleanup failed:",
              storageError
            );
          }

        } catch (cleanupError) {
          console.warn(
            "Post media cleanup failed:",
            cleanupError
          );
        }

        SIGNED_URL_CACHE.delete(data.media_path);
      }

      dispatchPostChange({
        action: "delete",
        postId: id
      });

      return makeResult(
        true,
        "POST_DELETED",
        { id },
        "पोस्ट मेटियो।"
      );

    } catch (error) {
      console.error("Post Delete Failed:", error);

      return makeResult(
        false,
        "POST_DELETE_FAILED",
        null,
        getErrorMessage(error)
      );
    }
  }

  /* AUTH CHANGE HANDLING */

  global.addEventListener("ksk:auth-change", event => {
    clearSignedUrlCache();

    const user = event.detail?.user;

    if (!user?.id) {
      stopRealtime();
      return;
    }

    startRealtime().catch(error => {
      console.warn("Posts Realtime restart failed:", error);
    });
  });

  global.addEventListener("ksk:auth-ready", event => {
    const user = event.detail?.user;

    if (user?.id) {
      startRealtime().catch(error => {
        console.warn("Posts Realtime startup failed:", error);
      });
    } else {
      stopRealtime();
    }
  });

  /* PUBLIC API */

  global.KSKSupabasePosts = Object.freeze({
    initialize,

    getFeed,
    getSavedPosts,
    getMyPosts,
    getUserPosts,

    createPost,
    updatePost,
    deletePost,

    getSignedMediaUrl,
    clearSignedUrlCache,

    startRealtime,
    stopRealtime
  });

  console.info("Saino Supabase Posts Adapter loaded.");

})(window);
