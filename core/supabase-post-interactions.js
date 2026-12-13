/* Saino Post Interactions — reactions, comments and saved posts. */
(function (global) {
  "use strict";

  if (global.KSKSupabasePostInteractions) return;

  const REACTIONS = "post_reactions";
  const COMMENTS = "post_comments";
  const COMMENT_REACTIONS = "comment_reactions";
  const SAVED = "saved_posts";

  const ROSE_EMOJI = "🌹";
  const KISS_EMOJI = "😘";
  const SAD_EMOJI = "😢";
  const ANGRY_EMOJI = "😠";
  const NERD_EMOJI = "🤓";

  const REACTION_EMOJIS = Object.freeze([
    ROSE_EMOJI,
    KISS_EMOJI,
    SAD_EMOJI,
    ANGRY_EMOJI,
    NERD_EMOJI
  ]);

  const REACTION_NAMES = Object.freeze({
    rose: ROSE_EMOJI,
    kiss: KISS_EMOJI,
    sad: SAD_EMOJI,
    angry: ANGRY_EMOJI,
    nerd: NERD_EMOJI
  });

  const LIKE_EMOJI = ROSE_EMOJI;
  const MAX_COMMENT_LENGTH = 5000;
  const COMMENT_PAGE_SIZE = 20;

  let realtimeChannel = null;
  let realtimeClient = null;
  let realtimeUserId = "";
  let realtimeStartPromise = null;
  let realtimeGeneration = 0;
  let realtimeRetryTimer = null;
  let realtimeRetryAttempt = 0;

  function result(ok, code, data = null, message = "") {
    return { ok, code, data, message };
  }

  function errorMessage(error) {
    return String(
      error?.message || error?.details || error?.hint ||
      "पोस्टसम्बन्धी काम पूरा गर्न सकिएन।"
    );
  }

  async function getContext() {
    const auth = global.KSKSupabaseAuth;

    if (!auth?.initialize || !auth?.getClient || !auth?.getUser) {
      throw new Error("Supabase Authentication सेवा उपलब्ध छैन।");
    }

    const initialized = await auth.initialize();

    if (!initialized || !auth.isAuthenticated?.()) {
      throw new Error("पहिले आफ्नो खातामा लगइन गर्नुहोस्।");
    }

    const client = auth.getClient();
    const user = auth.getUser();
    const session = auth.getSession?.();

    if (!client || !user?.id || !session?.access_token) {
      throw new Error("लगइन Session प्राप्त भएन। फेरि प्रयास गर्नुहोस्।");
    }

    return { client, user, session };
  }

  function cleanPostIds(postIds) {
    const ids = [...new Set(
      (Array.isArray(postIds) ? postIds : [postIds])
        .map(id => String(id || "").trim())
        .filter(Boolean)
    )];

    if (ids.length > 100) {
      throw new Error("एक पटकमा बढीमा 100 पोस्ट मात्र लोड गर्न सकिन्छ।");
    }

    return ids;
  }

  function cleanCommentIds(values) {
    const ids = [...new Set(
      (Array.isArray(values) ? values : [values])
        .map(v => String(v || "").trim())
        .filter(Boolean)
    )];

    if (ids.length > 100) {
      throw new Error("एक पटकमा बढीमा 100 टिप्पणी मात्र लोड गर्न सकिन्छ।");
    }

    return ids;
  }

  function emptyReactionCounts() {
    return Object.fromEntries(
      REACTION_EMOJIS.map(emoji => [emoji, 0])
    );
  }

  /*
   * COMMENT NORMALIZATION
   *
   * Avatar is never read from a historical comment snapshot.
   * It is supplied only by the privacy-filtered profile RPC.
   */

  function normalizeComment(row, authorMap = new Map()) {
    if (!row) return null;

    const userId = String(row.user_id || "");
    const authorProfile = authorMap.get(userId);

    return {
      id: String(row.id || ""),
      postId: String(row.post_id || ""),
      userId,
      parentId: row.parent_id || null,
      text: String(row.content || ""),
      author: String(
        row.author_name ||
        authorProfile?.name ||
        "Saino सदस्य"
      ),
      avatar: String(authorProfile?.avatar_url || ""),
      createdAt: row.created_at || "",
      updatedAt: row.updated_at || row.created_at || ""
    };
  }

  /*
   * COMMENT AUTHOR PRIVACY LOOKUP
   *
   * Never query profiles directly for another user.
   * If the RPC is unavailable, comments still load
   * with an empty avatar rather than exposing snapshots.
   */

  async function getCommentAuthorMap(client, rows) {
    const userIds = [...new Set(
      (Array.isArray(rows) ? rows : [])
        .map(row => String(row?.user_id || "").trim())
        .filter(Boolean)
    )];

    if (!userIds.length) return new Map();

    try {
      const { data, error } = await client.rpc(
        "get_profile_cards",
        {
          p_user_ids: userIds
        }
      );

      if (error) throw error;

      return new Map(
        (Array.isArray(data) ? data : [])
          .filter(row => row?.id)
          .map(row => [String(row.id), row])
      );

    } catch (error) {
      console.warn(
        "Comment author privacy lookup failed:",
        error
      );

      return new Map();
    }
  }

  /*
   * POST REACTION STATE
   */

  async function getPostStates(postIds) {
    try {
      const ids = cleanPostIds(postIds);

      if (!ids.length) {
        return result(true, "POST_STATES_LOADED", {});
      }

      const { client, user } = await getContext();

      const states = Object.fromEntries(
        ids.map(id => [id, {
          likes: 0,
          liked: false,
          myReaction: null,
          reactionCounts: emptyReactionCounts(),
          saved: false
        }])
      );

      let offset = 0;
      const pageSize = 1000;

      while (true) {
        const { data, error } = await client
          .from(REACTIONS)
          .select("post_id,user_id,emoji")
          .in("post_id", ids)
          .range(offset, offset + pageSize - 1);

        if (error) throw error;

        const rows = Array.isArray(data) ? data : [];

        rows.forEach(row => {
          const id = String(row.post_id || "");
          const emoji = String(row.emoji || "");

          if (!states[id] || !REACTION_EMOJIS.includes(emoji)) {
            return;
          }

          states[id].likes += 1;
          states[id].reactionCounts[emoji] += 1;

          if (String(row.user_id || "") === user.id) {
            states[id].myReaction = emoji;
            states[id].liked = true;
          }
        });

        if (rows.length < pageSize) break;

        offset += pageSize;
      }

      const { data: savedRows, error: savedError } = await client
        .from(SAVED)
        .select("post_id")
        .eq("user_id", user.id)
        .in("post_id", ids);

      if (savedError) throw savedError;

      (savedRows || []).forEach(row => {
        const id = String(row.post_id || "");

        if (states[id]) {
          states[id].saved = true;
        }
      });

      return result(true, "POST_STATES_LOADED", states);

    } catch (error) {
      console.error(
        "Post interaction state load failed:",
        error
      );

      return result(
        false,
        "POST_STATES_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * CREATE / UPDATE / REMOVE REACTION
   */

  async function toggleReaction(postId, emoji) {
    try {
      const id = String(postId || "").trim();
      const selectedEmoji = String(emoji || "").trim();

      if (!id) {
        throw new Error("पोस्ट ID उपलब्ध छैन।");
      }

      if (!REACTION_EMOJIS.includes(selectedEmoji)) {
        throw new Error("छानिएको Reaction मान्य छैन।");
      }

      const { client, user } = await getContext();

      const { data: existing, error: readError } = await client
        .from(REACTIONS)
        .select("id,emoji")
        .eq("post_id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (readError) throw readError;

      if (existing && existing.emoji === selectedEmoji) {
        const { error } = await client
          .from(REACTIONS)
          .delete()
          .eq("post_id", id)
          .eq("user_id", user.id);

        if (error) throw error;

      } else if (existing) {
        const { error } = await client
          .from(REACTIONS)
          .update({
            emoji: selectedEmoji,
            updated_at: new Date().toISOString()
          })
          .eq("post_id", id)
          .eq("user_id", user.id);

        if (error) throw error;

      } else {
        const { error } = await client
          .from(REACTIONS)
          .insert({
            post_id: id,
            user_id: user.id,
            emoji: selectedEmoji
          });

        if (error) throw error;
      }

      const refreshed = await getPostStates([id]);

      if (!refreshed.ok) {
        throw new Error(refreshed.message);
      }

      return result(
        true,
        "REACTION_UPDATED",
        refreshed.data[id]
      );

    } catch (error) {
      console.error(
        "Post reaction update failed:",
        error
      );

      return result(
        false,
        "REACTION_UPDATE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function toggleLike(postId) {
    return toggleReaction(postId, LIKE_EMOJI);
  }

  /*
   * SAVE / UNSAVE POST
   */

  async function toggleSave(postId) {
    try {
      const id = String(postId || "").trim();

      if (!id) {
        throw new Error("पोस्ट ID उपलब्ध छैन।");
      }

      const { client, user } = await getContext();

      const { data: existing, error: readError } = await client
        .from(SAVED)
        .select("post_id")
        .eq("post_id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (readError) throw readError;

      if (existing) {
        const { error } = await client
          .from(SAVED)
          .delete()
          .eq("post_id", id)
          .eq("user_id", user.id);

        if (error) throw error;

        return result(
          true,
          "POST_UNSAVED",
          { saved: false }
        );
      }

      const { error } = await client
        .from(SAVED)
        .insert({
          post_id: id,
          user_id: user.id
        });

      if (error) throw error;

      return result(
        true,
        "POST_SAVED",
        { saved: true }
      );

    } catch (error) {
      console.error(
        "Post save update failed:",
        error
      );

      return result(
        false,
        "POST_SAVE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * LOAD COMMENTS
   */

  async function getComments(postId, options = {}) {
    try {
      const id = String(postId || "").trim();

      if (!id) {
        throw new Error("पोस्ट ID उपलब्ध छैन।");
      }

      const { client, user } = await getContext();

      const requested = Number(
        options.limit || COMMENT_PAGE_SIZE
      );

      const limit = Math.min(
        50,
        Math.max(
          1,
          Number.isFinite(requested)
            ? requested
            : COMMENT_PAGE_SIZE
        )
      );

      const { data: post, error: postError } = await client
        .from("posts")
        .select("id,user_id")
        .eq("id", id)
        .maybeSingle();

      if (postError) throw postError;

      if (!post) {
        throw new Error("पोस्ट भेटिएन वा हेर्ने अनुमति छैन।");
      }

      const { data, error } = await client
        .from(COMMENTS)
        .select(
          "id,post_id,user_id,parent_id,content,author_name,created_at,updated_at"
        )
        .eq("post_id", id)
        .order("created_at", { ascending: false })
        .limit(limit);

      if (error) throw error;

      const rows = Array.isArray(data) ? data : [];
      const ids = rows.map(row => String(row.id));

      const hiddenMap = new Map();

      if (ids.length) {
        const { data: hiddenRows, error: hiddenError } = await client
          .from("post_comment_hides")
          .select("comment_id,hidden_by,hidden_at")
          .in("comment_id", ids);

        if (hiddenError) throw hiddenError;

        (hiddenRows || []).forEach(row => {
          hiddenMap.set(String(row.comment_id), row);
        });
      }

      const authorMap = await getCommentAuthorMap(
        client,
        rows
      );

      const isPostOwner = String(post.user_id) === String(user.id);

      const comments = rows
        .map(row => {
          const comment = normalizeComment(row, authorMap);
          if (!comment) return null;

          const hidden = hiddenMap.get(String(row.id));

          return {
            ...comment,
            isHidden: Boolean(hidden),
            hiddenBy: hidden?.hidden_by || null,
            hiddenAt: hidden?.hidden_at || null,
            canHide: isPostOwner ||
              String(row.user_id) === String(user.id),
            canDelete: isPostOwner ||
              String(row.user_id) === String(user.id),
            canEdit: String(row.user_id) === String(user.id)
          };
        })
        .filter(Boolean)
        .reverse();

      return result(
        true,
        "COMMENTS_LOADED",
        comments
      );

    } catch (error) {
      console.error(
        "Post comments load failed:",
        error
      );

      return result(
        false,
        "COMMENTS_LOAD_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * ADD COMMENT OR REPLY
   */

  async function addComment(postId, value, parentId = null) {
    try {
      const id = String(postId || "").trim();
      const content = String(value ?? "").trim();
      const requestedParentId = String(parentId || "").trim();

      if (!id) {
        throw new Error("पोस्ट ID उपलब्ध छैन।");
      }

      if (!content) {
        throw new Error("टिप्पणी लेख्नुहोस्।");
      }

      if (content.length > MAX_COMMENT_LENGTH) {
        throw new Error(
          `टिप्पणी बढीमा ${MAX_COMMENT_LENGTH} अक्षरको हुनुपर्छ।`
        );
      }

      const { client, user } = await getContext();
      let validParentId = null;

      if (requestedParentId) {
        const { data: parent, error: parentError } = await client
          .from(COMMENTS)
          .select("id,post_id")
          .eq("id", requestedParentId)
          .eq("post_id", id)
          .maybeSingle();

        if (parentError) throw parentError;

        if (!parent) {
          throw new Error("मूल टिप्पणी भेटिएन वा यो पोस्टको होइन।");
        }

        validParentId = parent.id;
      }

      const profile =
        await global.KSKSupabaseProfile?.getMyProfile?.();

      const authorName = String(
        profile?.name || ""
      ).trim();

      if (!authorName) {
        throw new Error(
          "टिप्पणी गर्नुअघि प्रोफाइलमा आफ्नो नाम राख्नुहोस्।"
        );
      }

      const { data, error } = await client
        .from(COMMENTS)
        .insert({
          post_id: id,
          user_id: user.id,
          parent_id: validParentId,
          content,
          author_name: authorName.slice(0, 120)
        })
        .select(
          "id,post_id,user_id,parent_id,content,author_name,created_at,updated_at"
        )
        .single();

      if (error) throw error;

      const authorMap = await getCommentAuthorMap(
        client,
        [data]
      );

      return result(
        true,
        validParentId ? "COMMENT_REPLY_CREATED" : "COMMENT_CREATED",
        normalizeComment(data, authorMap)
      );

    } catch (error) {
      console.error(
        "Post comment create failed:",
        error
      );

      return result(
        false,
        "COMMENT_CREATE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * EDIT OWN COMMENT
   */

  async function updateComment(commentId, value) {
    try {
      const id = String(commentId || "").trim();
      const content = String(value ?? "").trim();

      if (!id || !content) {
        throw new Error("टिप्पणी ID र सामग्री आवश्यक छन्।");
      }

      if (content.length > MAX_COMMENT_LENGTH) {
        throw new Error(
          `टिप्पणी बढीमा ${MAX_COMMENT_LENGTH} अक्षरको हुनुपर्छ।`
        );
      }

      const { client, user } = await getContext();

      const { data, error } = await client
        .from(COMMENTS)
        .update({
          content,
          updated_at: new Date().toISOString()
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .select(
          "id,post_id,user_id,parent_id,content,author_name,created_at,updated_at"
        )
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error("टिप्पणी भेटिएन वा सम्पादन गर्ने अनुमति छैन।");
      }

      return result(
        true,
        "COMMENT_UPDATED",
        normalizeComment(
          data,
          await getCommentAuthorMap(client, [data])
        )
      );

    } catch (error) {
      console.error("Post comment update failed:", error);

      return result(
        false,
        "COMMENT_UPDATE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * COMMENT REACTION STATE
   */

  async function getCommentReactionStates(commentIds) {
    try {
      const ids = cleanCommentIds(commentIds);

      if (!ids.length) {
        return result(true, "COMMENT_REACTION_STATES_LOADED", {});
      }

      const { client, user } = await getContext();

      const states = Object.fromEntries(
        ids.map(id => [id, {
          count: 0,
          dislikes: 0,
          liked: false,
          disliked: false,
          myReaction: null,
          reactionCounts: emptyReactionCounts()
        }])
      );

      let offset = 0;
      let rows;

      do {
        const { data, error } = await client
          .from(COMMENT_REACTIONS)
          .select("comment_id,user_id,emoji")
          .in("comment_id", ids)
          .range(offset, offset + 999);

        if (error) throw error;

        rows = Array.isArray(data) ? data : [];

        rows.forEach(row => {
          const id = String(row.comment_id || "");
          const emoji = String(row.emoji || "");

          if (!states[id]) return;

          if (emoji === "👎") {
            states[id].dislikes++;

            if (String(row.user_id || "") === user.id) {
              states[id].disliked = true;
              states[id].myReaction = "👎";
            }

            return;
          }

          if (!REACTION_EMOJIS.includes(emoji)) return;

          states[id].count++;
          states[id].reactionCounts[emoji]++;

          if (String(row.user_id || "") === user.id) {
            states[id].liked = true;
            states[id].disliked = false;
            states[id].myReaction = emoji;
          }
        });

        offset += 1000;
      } while (rows.length === 1000);

      return result(
        true,
        "COMMENT_REACTION_STATES_LOADED",
        states
      );

    } catch (error) {
      console.error("Comment reaction state load failed:", error);

      return result(
        false,
        "COMMENT_REACTION_STATES_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * TOGGLE COMMENT REACTION
   */

  async function toggleCommentReaction(commentId, emoji = LIKE_EMOJI) {
    try {
      const id = String(commentId || "").trim();
      const selected = String(emoji || "").trim();

      const allowedReactions = [
        ...REACTION_EMOJIS,
        "👎"
      ];

      if (!id || !allowedReactions.includes(selected)) {
        throw new Error("टिप्पणी वा Reaction मान्य छैन।");
      }

      const { client, user } = await getContext();

      const { data: existing, error: readError } = await client
        .from(COMMENT_REACTIONS)
        .select("id,emoji")
        .eq("comment_id", id)
        .eq("user_id", user.id)
        .maybeSingle();

      if (readError) throw readError;

      if (existing?.emoji === selected) {
        const { error } = await client
          .from(COMMENT_REACTIONS)
          .delete()
          .eq("comment_id", id)
          .eq("user_id", user.id);

        if (error) throw error;

      } else if (existing) {
        const { error } = await client
          .from(COMMENT_REACTIONS)
          .update({
            emoji: selected,
            updated_at: new Date().toISOString()
          })
          .eq("comment_id", id)
          .eq("user_id", user.id);

        if (error) throw error;

      } else {
        const { error } = await client
          .from(COMMENT_REACTIONS)
          .insert({
            comment_id: id,
            user_id: user.id,
            emoji: selected
          });

        if (error) throw error;
      }

      const refreshed = await getCommentReactionStates([id]);

      if (!refreshed.ok) {
        throw new Error(refreshed.message);
      }

      return result(
        true,
        "COMMENT_REACTION_UPDATED",
        refreshed.data[id]
      );

    } catch (error) {
      console.error("Comment reaction update failed:", error);

      return result(
        false,
        "COMMENT_REACTION_UPDATE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * HIDE / UNHIDE COMMENT
   * Supabase RLS decides whether the current user
   * is the comment author or the post owner.
   */

  async function toggleCommentHidden(commentId, hidden = true) {
    try {
      const id = String(commentId || "").trim();

      if (!id) {
        throw new Error("टिप्पणी ID उपलब्ध छैन।");
      }

      const { client, user } = await getContext();

      if (hidden) {
        const { data: existing, error: readError } = await client
          .from("post_comment_hides")
          .select("comment_id")
          .eq("comment_id", id)
          .maybeSingle();

        if (readError) throw readError;

        if (existing) {
          return result(
            true,
            "COMMENT_ALREADY_HIDDEN",
            { id, isHidden: true }
          );
        }

        const { data, error } = await client
          .from("post_comment_hides")
          .insert({
            comment_id: id,
            hidden_by: user.id
          })
          .select("comment_id,hidden_by,hidden_at")
          .single();

        if (error) throw error;

        return result(
          true,
          "COMMENT_HIDDEN",
          {
            id,
            isHidden: true,
            hiddenBy: data.hidden_by,
            hiddenAt: data.hidden_at
          }
        );
      }

      const { data, error } = await client
        .from("post_comment_hides")
        .delete()
        .eq("comment_id", id)
        .select("comment_id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "टिप्पणी भेटिएन वा देखाउने अनुमति छैन।"
        );
      }

      return result(
        true,
        "COMMENT_UNHIDDEN",
        { id, isHidden: false }
      );

    } catch (error) {
      console.error(
        "Comment visibility update failed:",
        error
      );

      return result(
        false,
        "COMMENT_VISIBILITY_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * DELETE OWN COMMENT OR COMMENT ON OWN POST
   * Supabase RLS enforces the actual permission.
   */

  async function deleteComment(commentId) {
    try {
      const id = String(commentId || "").trim();

      if (!id) {
        throw new Error("टिप्पणी ID उपलब्ध छैन।");
      }

      const { client } = await getContext();

      const { data, error } = await client
        .from(COMMENTS)
        .delete()
        .eq("id", id)
        .select("id")
        .maybeSingle();

      if (error) throw error;

      if (!data) {
        throw new Error(
          "टिप्पणी भेटिएन वा हटाउने अनुमति छैन।"
        );
      }

      return result(
        true,
        "COMMENT_DELETED",
        { id }
      );

    } catch (error) {
      console.error(
        "Post comment delete failed:",
        error
      );

      return result(
        false,
        "COMMENT_DELETE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /*
   * REALTIME RETRY
   */

  function scheduleRealtimeRetry(generation) {
    if (
      generation !== realtimeGeneration ||
      realtimeRetryTimer !== null
    ) {
      return false;
    }

    const delay = Math.min(
      30000,
      1500 * Math.pow(
        2,
        Math.min(realtimeRetryAttempt, 5)
      )
    );

    realtimeRetryAttempt += 1;

    realtimeRetryTimer = global.setTimeout(() => {
      realtimeRetryTimer = null;

      if (generation !== realtimeGeneration) return;

      startRealtime();
    }, delay);

    return true;
  }

  async function removeRealtimeChannel(channel, client) {
    if (!channel || !client?.removeChannel) {
      return true;
    }

    try {
      await client.removeChannel(channel);
      return true;

    } catch (error) {
      console.warn(
        "Post interaction realtime cleanup failed:",
        error
      );

      return false;
    }
  }

  /*
   * STOP REALTIME
   */

  async function stopRealtime() {
    realtimeGeneration += 1;
    realtimeStartPromise = null;
    realtimeRetryAttempt = 0;

    if (realtimeRetryTimer !== null) {
      global.clearTimeout(realtimeRetryTimer);
      realtimeRetryTimer = null;
    }

    const oldChannel = realtimeChannel;
    const oldClient = realtimeClient;

    realtimeChannel = null;
    realtimeClient = null;
    realtimeUserId = "";

    await removeRealtimeChannel(
      oldChannel,
      oldClient
    );

    return true;
  }

  /*
   * START REALTIME
   */

  async function startRealtime() {
    if (realtimeStartPromise) {
      return realtimeStartPromise;
    }

    const generation = realtimeGeneration;
    let startPromise;

    startPromise = (async () => {
      let context;

      try {
        context = await getContext();

      } catch (_) {
        if (generation === realtimeGeneration) {
          await stopRealtime();
        }

        return false;
      }

      const { client, user, session } = context;

      if (generation !== realtimeGeneration) {
        return false;
      }

      if (
        realtimeChannel &&
        realtimeClient === client &&
        realtimeUserId === user.id
      ) {
        return true;
      }

      const oldChannel = realtimeChannel;
      const oldClient = realtimeClient;

      realtimeChannel = null;
      realtimeClient = null;
      realtimeUserId = "";

      await removeRealtimeChannel(
        oldChannel,
        oldClient
      );

      if (generation !== realtimeGeneration) {
        return false;
      }

      let channel = null;
      let timeoutId = null;

      try {
        if (
          typeof client.realtime?.setAuth === "function"
        ) {
          await client.realtime.setAuth(
            session.access_token
          );
        }

        if (generation !== realtimeGeneration) {
          return false;
        }

        channel = client
          .channel(
            "saino-post-interactions-live",
            {
              config: {
                private: true
              }
            }
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: REACTIONS
            },
            payload => {
              if (generation !== realtimeGeneration) return;

              const postId =
                payload?.new?.post_id ||
                payload?.old?.post_id ||
                "";

              if (!postId) return;

              global.dispatchEvent(
                new CustomEvent(
                  "ksk:post-interactions-change",
                  {
                    detail: {
                      type: "reaction",
                      postId: String(postId)
                    }
                  }
                )
              );
            }
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: COMMENT_REACTIONS
            },
            payload => {
              if (generation !== realtimeGeneration) return;

              const commentId =
                payload?.new?.comment_id ||
                payload?.old?.comment_id ||
                "";

              if (!commentId) return;

              global.dispatchEvent(
                new CustomEvent(
                  "ksk:comment-interactions-change",
                  {
                    detail: {
                      type: "reaction",
                      commentId: String(commentId)
                    }
                  }
                )
              );
            }
          );

        realtimeChannel = channel;
        realtimeClient = client;
        realtimeUserId = user.id;

        const subscribed = await new Promise(resolve => {
          let settled = false;

          const finish = value => {
            if (settled) return;

            settled = true;

            if (timeoutId !== null) {
              global.clearTimeout(timeoutId);
              timeoutId = null;
            }

            resolve(value);
          };

          timeoutId = global.setTimeout(() => {
            finish(false);
          }, 15000);

          channel.subscribe(status => {
            if (generation !== realtimeGeneration) {
              finish(false);
              return;
            }

            if (status === "SUBSCRIBED") {
              realtimeRetryAttempt = 0;

              if (realtimeRetryTimer !== null) {
                global.clearTimeout(
                  realtimeRetryTimer
                );

                realtimeRetryTimer = null;
              }

              finish(true);
              return;
            }

            if (
              status === "CHANNEL_ERROR" ||
              status === "TIMED_OUT" ||
              status === "CLOSED"
            ) {
              finish(false);
            }
          });
        });

        if (
          !subscribed ||
          generation !== realtimeGeneration
        ) {
          if (realtimeChannel === channel) {
            realtimeChannel = null;
            realtimeClient = null;
            realtimeUserId = "";
          }

          await removeRealtimeChannel(
            channel,
            client
          );

          scheduleRealtimeRetry(generation);

          return false;
        }

        return true;

      } catch (error) {
        console.warn(
          "Post interaction realtime could not start:",
          error
        );

        if (realtimeChannel === channel) {
          realtimeChannel = null;
          realtimeClient = null;
          realtimeUserId = "";
        }

        await removeRealtimeChannel(
          channel,
          client
        );

        scheduleRealtimeRetry(generation);

        return false;
      }

    })().finally(() => {
      if (realtimeStartPromise === startPromise) {
        realtimeStartPromise = null;
      }
    });

    realtimeStartPromise = startPromise;

    return startPromise;
  }

  /*
   * AUTH / NETWORK LIFECYCLE
   */

  global.addEventListener(
    "ksk:auth-change",
    event => {
      if (event.detail?.user?.id) {
        startRealtime();
      } else {
        stopRealtime();
      }
    }
  );

  global.addEventListener(
    "ksk:auth-ready",
    event => {
      if (event.detail?.user?.id) {
        startRealtime();
      } else {
        stopRealtime();
      }
    }
  );

  global.addEventListener("online", () => {
    if (realtimeRetryTimer !== null) {
      global.clearTimeout(realtimeRetryTimer);
      realtimeRetryTimer = null;
    }

    startRealtime();
  });

  global.addEventListener("pageshow", event => {
    if (event?.persisted) {
      startRealtime();
    }
  });

  global.addEventListener("pagehide", () => {
    stopRealtime();
  });

  /*
   * PUBLIC API
   */

  global.KSKSupabasePostInteractions = Object.freeze({
    initialize: async () => {
      const initialized =
        await global.KSKSupabaseAuth?.initialize?.();

      if (!initialized) return false;

      await startRealtime();

      return true;
    },

    reactionEmojis: REACTION_EMOJIS,
    reactionNames: REACTION_NAMES,
    getPostStates,
    toggleLike,
    toggleReaction,
    toggleSave,
    getComments,
    addComment,
    updateComment,
    deleteComment,
    toggleCommentHidden,
    getCommentReactionStates,
    toggleCommentReaction,
    startRealtime,
    stopRealtime
  });

  console.info(
    "KSK Supabase Post Interactions loaded."
  );

})(window);
