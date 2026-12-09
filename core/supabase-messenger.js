"use strict";

/*
 * MERO SANSAR — SUPABASE MESSENGER SERVICE
 * conversations, history, pagination, messages,
 * receipts, groups, preferences, media, search,
 * realtime, typing and presence.
 *
 * Requires:
 *   core/supabase-auth.js
 */

(function (global) {
  "use strict";

  if (global.KSKSupabaseMessages) return;

  const TABLE = {
    conversations: "conversations",
    members: "conversation_members",
    messages: "messages",
    receipts: "message_receipts",
    preferences: "chat_preferences",
    presence: "chat_presence",
  };

  const BUCKET = "chat-media";
  const PAGE_SIZE = 50;
  const MAX_MESSAGE = 5000;
  const MAX_FILE_SIZE = 50 * 1024 * 1024;

  let realtimeChannel = null;
  let realtimeClient = null;
  let realtimeUserId = "";
  let realtimeStartPromise = null;

  let presenceChannel = null;
  let presenceReady = null;
  let activePresenceConversation = "";
  let globalPresenceChannel = null;
  let globalPresenceClient = null;
  let globalPresenceUserId = "";
  let globalPresenceReady = null;
  let typingTimers = new Map();
  let typingUsers = new Set();
  let lastPresenceWrite = 0;

  function result(ok, code, data = null, message = "") {
    return { ok, code, data, message };
  }

  function getAuth() {
    return global.KSKSupabaseAuth || null;
  }

  function errorMessage(error) {
    return String(
      error?.message ||
      error?.details ||
      "Messenger अनुरोध पूरा हुन सकेन।"
    );
  }

  async function getContext() {
    const auth = getAuth();

    if (!auth?.initialize) {
      throw new Error("Supabase Auth उपलब्ध छैन।");
    }

    const initialized = await auth.initialize();

    if (!initialized || !auth.isAuthenticated?.()) {
      throw new Error("पहिले आफ्नो खातामा लगइन गर्नुहोस्।");
    }

    const client = auth.getClient?.();
    const user = auth.getUser?.();
    const session = auth.getSession?.();

    if (!client || !user?.id || !session?.access_token) {
      throw new Error("मान्य लगइन Session प्राप्त भएन।");
    }

    return {
      client,
      user,
      session
    };
  }

  function notify(action, detail = {}) {
    global.dispatchEvent(new CustomEvent(
      "ksk:messages-cloud-change",
      { detail: { action, ...detail } }
    ));
  }

  function safeArray(value) {
    return Array.isArray(value) ? value : [];
  }

  function uniqueIds(values) {
    return [...new Set(
      safeArray(values)
        .map(value => String(value || "").trim())
        .filter(Boolean)
    )];
  }

  function normalizeMessage(row, userId) {
  if (!row) return null;

  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    text: row.content || "",
    content: row.content || "",
    type: row.message_type || "text",
    mediaPath: row.media_path || null,
    mediaName: row.media_name || null,
    mediaMime: row.media_mime || null,
    mediaSize: row.media_size || null,
    replyToId: row.reply_to_id || null,
    forwardedFromId: row.forwarded_from_id || null,
    deletedAt: row.deleted_at || null,
    deletedForEveryone: Boolean(row.deleted_for_everyone),
    fromMe: row.sender_id === userId,
    createdAt: row.created_at,
    editedAt: row.edited_at || null,
    expiresAt: row.expires_at || null,
    receipts: row.receipts || []
  };
}

  async function getProfiles(client, userIds) {
    const ids = uniqueIds(userIds);

    if (!ids.length) return {};

    const { data, error } = await client.rpc("get_profile_cards", {
      p_user_ids: ids
    });

    if (error) throw error;

    const profiles = {};

    safeArray(data).forEach(profile => {
      profiles[profile.id] = {
        id: profile.id,
        name:
          profile.name ||
          [profile.first_name, profile.last_name]
            .filter(Boolean).join(" ") ||
          "Mero Sansar User",
        avatar: profile.avatar_url || ""
      };
    });

    return profiles;
  }

  function messageColumns() {
  return [
    "id",
    "conversation_id",
    "sender_id",
    "content",
    "message_type",
    "media_path",
    "media_name",
    "media_mime",
    "media_size",
    "reply_to_id",
    "forwarded_from_id",
    "deleted_at",
    "deleted_for_everyone",
    "created_at",
    "edited_at",
    "expires_at"
  ].join(",");
}

  async function getHiddenMessageIds(client, userId, messageIds) {
    const ids = uniqueIds(messageIds);

    if (!ids.length) {
      return new Set();
    }

    const { data, error } = await client
      .from("message_user_deletions")
      .select("message_id")
      .eq("user_id", userId)
      .in("message_id", ids);

    if (error) throw error;

    return new Set(
      (data || []).map(row => String(row.message_id))
    );
  }

  /* =========================================
     CONVERSATIONS
  ========================================= */

    async function getConversations() {
    try {
      const { client, user } = await getContext();

      const membership = await client
        .from(TABLE.members)
        .select("conversation_id,last_read_at,role")
        .eq("user_id", user.id);

      if (membership.error) throw membership.error;

      const memberships = membership.data || [];
      const ids = memberships.map(x => x.conversation_id);

      if (!ids.length) {
        return result(true, "CONVERSATIONS_LOADED", []);
      }

      const [
        conversationResult,
        memberResult,
        messageResult,
        preferenceResult
      ] = await Promise.all([
        client.from(TABLE.conversations)
          .select(
            "id,type,title,created_by,created_at,updated_at,last_message_at,disappearing_messages_seconds"
          )
          .in("id", ids)
          .order("last_message_at", { ascending: false }),

        client.from(TABLE.members)
          .select("conversation_id,user_id,role,last_read_at")
          .in("conversation_id", ids),

        client.from(TABLE.messages)
          .select(messageColumns())
          .in("conversation_id", ids)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(500),

        client.from(TABLE.preferences)
          .select("conversation_id,is_pinned,is_archived,is_muted")
          .eq("user_id", user.id)
          .in("conversation_id", ids)
      ]);

      if (conversationResult.error) {
        throw conversationResult.error;
      }

      if (memberResult.error) throw memberResult.error;
      if (messageResult.error) throw messageResult.error;
      if (preferenceResult.error) throw preferenceResult.error;

      const conversations = conversationResult.data || [];
      const members = memberResult.data || [];
      const messages = messageResult.data || [];
      const preferences = preferenceResult.data || [];

      const hiddenIds = await getHiddenMessageIds(
        client,
        user.id,
        messages.map(message => message.id)
      );

      const visibleMessages = messages.filter(
        message => !hiddenIds.has(String(message.id))
      );

      const profiles = await getProfiles(
        client,
        members.map(x => x.user_id)
      );

      const latest = {};

      visibleMessages.forEach(message => {
        if (!latest[message.conversation_id]) {
          latest[message.conversation_id] =
            normalizeMessage(message, user.id);
        }
      });

      const membershipMap = {};

      memberships.forEach(item => {
        membershipMap[item.conversation_id] = item;
      });

      const preferenceMap = {};

      preferences.forEach(item => {
        preferenceMap[item.conversation_id] = item;
      });

      const output = conversations.map(conversation => {
        const conversationMembers = members
          .filter(item => item.conversation_id === conversation.id)
          .map(item => ({
            id: item.user_id,
            role: item.role,
            name: profiles[item.user_id]?.name || "सदस्य",
            avatar: profiles[item.user_id]?.avatar || "",
            lastReadAt: item.last_read_at || null
          }));

        const others = conversationMembers.filter(
          item => item.id !== user.id
        );

        const directPerson = others[0] || {};
        const preference = preferenceMap[conversation.id] || {};

        const timerSeconds = Number(
          conversation.disappearing_messages_seconds
        );

        return {
          id: conversation.id,
          type: conversation.type,
          title: conversation.title || "",
          name: conversation.type === "group"
            ? conversation.title || "Group"
            : directPerson.name || "कुराकानी",
          avatar: directPerson.avatar || "",
          userId: directPerson.id || "",
          members: conversationMembers,
          messages: [],
          lastMessage: latest[conversation.id] || null,
          lastMessageAt:
            latest[conversation.id]?.createdAt ||
            conversation.last_message_at,
          lastReadAt:
            membershipMap[conversation.id]?.last_read_at || null,
          role: membershipMap[conversation.id]?.role || "member",
          disappearingMessagesSeconds:
            [0, 86400, 604800, 7776000].includes(timerSeconds)
              ? timerSeconds
              : 0,
          isPinned: Boolean(preference.is_pinned),
          isArchived: Boolean(preference.is_archived),
          isMuted: Boolean(preference.is_muted),
          createdAt: conversation.created_at
        };
      });

      return result(true, "CONVERSATIONS_LOADED", output);
    } catch (error) {
      console.error("Messenger conversations:", error);

      return result(
        false,
        "CONVERSATIONS_LOAD_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

    /* =========================================
     CONVERSATION DISAPPEARING TIMER
  ========================================= */

  async function setConversationDisappearingTimer(
    conversationId,
    seconds
  ) {
    try {
      const { client } = await getContext();

      const id = String(conversationId || "").trim();
      const duration = Number(seconds);

      if (!id) {
        throw new Error("कुराकानी उपलब्ध छैन।");
      }

      if (
        !Number.isInteger(duration) ||
        ![0, 86400, 604800, 7776000].includes(duration)
      ) {
        throw new Error("मान्य Message Timer छान्नुहोस्।");
      }

      const { data, error } = await client.rpc(
        "set_conversation_disappearing_timer",
        {
          p_conversation_id: id,
          p_seconds: duration
        }
      );

      if (error) throw error;

      if (data !== true) {
        throw new Error("Message Timer परिवर्तन हुन सकेन।");
      }

      return result(
        true,
        "CONVERSATION_TIMER_UPDATED",
        {
          conversationId: id,
          seconds: duration
        }
      );
    } catch (error) {
      console.error(
        "Conversation disappearing timer:",
        error
      );

      return result(
        false,
        "CONVERSATION_TIMER_UPDATE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }
  
  /* =========================================
     MESSAGE HISTORY + PAGINATION
  ========================================= */

  async function getMessages(conversationId, options = {}) {
    try {
      const { client, user } = await getContext();
      const id = String(conversationId || "").trim();

      if (!id) {
        throw new Error("Conversation ID उपलब्ध छैन।");
      }

      const limit = Math.min(
        100,
        Math.max(1, Number(options.limit) || PAGE_SIZE)
      );

      const batchSize = 100;
      const visibleRows = [];

      let cursor = options.before || null;
      let exhausted = false;

      while (visibleRows.length < limit && !exhausted) {
        let query = client
          .from(TABLE.messages)
          .select(messageColumns())
          .eq("conversation_id", id)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(batchSize);

        if (cursor && typeof cursor === "object") {
          const createdAt = String(
            cursor.createdAt || cursor.created_at || ""
          );

          const messageId = String(cursor.id || "");

          if (
            !createdAt ||
            !/^[0-9a-f-]{36}$/i.test(messageId)
          ) {
            throw new Error("पुरानो सन्देशको Cursor मान्य छैन।");
          }

          query = query.or(
            "created_at.lt." + createdAt +
            ",and(created_at.eq." + createdAt +
            ",id.lt." + messageId + ")"
          );
        } else if (cursor) {
          query = query.lt("created_at", String(cursor));
        }

        const { data, error } = await query;

        if (error) throw error;

        const batch = data || [];

        if (!batch.length) {
          exhausted = true;
          break;
        }

        const hiddenIds = await getHiddenMessageIds(
          client,
          user.id,
          batch.map(row => row.id)
        );

        batch.forEach(row => {
          if (!hiddenIds.has(String(row.id))) {
            visibleRows.push(row);
          }
        });

        const lastRow = batch[batch.length - 1];

        cursor = {
          createdAt: lastRow.created_at,
          id: lastRow.id
        };

        if (batch.length < batchSize) {
          exhausted = true;
        }
      }

      const selectedRows = visibleRows.slice(0, limit);

      // Load sender profiles in one query for the selected message batch.
      // This includes both the current user and other conversation members.
      const senderProfiles = await getProfiles(
        client,
        selectedRows.map(row => row.sender_id)
      );

      const messages = selectedRows
        .map(row => {
          const message = normalizeMessage(row, user.id);
          const senderProfile =
            senderProfiles[String(row.sender_id)] || null;

          return {
            ...message,
            senderProfile
          };
        })
        .reverse();

      return result(true, "MESSAGES_LOADED", messages);

    } catch (error) {
      return result(
        false,
        "MESSAGES_LOAD_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function getOlderMessages(
    conversationId,
    before,
    limit = PAGE_SIZE
  ) {
    if (!before) {
      return result(
        false,
        "CURSOR_REQUIRED",
        null,
        "पुरानो सन्देशको Cursor आवश्यक छ।"
      );
    }

    return getMessages(conversationId, { before, limit });
  }

  /* =========================================
     CREATE CONVERSATIONS
  ========================================= */

  async function createDirectChat(friendId) {
    try {
      const { client, user } = await getContext();
      const id = String(friendId || "").trim();

      if (!id || id === user.id) {
        throw new Error("मान्य साथी छान्नुहोस्।");
      }

      const { data, error } = await client.rpc(
        "create_conversation",
        {
          p_member_ids: [id],
          p_type: "direct",
          p_title: null
        }
      );

      if (error) throw error;

      notify("conversation-created", {
        conversationId: data
      });

      return result(true, "DIRECT_CHAT_CREATED", data);
    } catch (error) {
      return result(
        false,
        "DIRECT_CHAT_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function createGroup(memberIds, title) {
    try {
      const { client, user } = await getContext();

      const ids = uniqueIds(memberIds)
        .filter(id => id !== user.id);

      const name = String(title || "").trim().slice(0, 60);

      if (!name) {
        throw new Error("Group को नाम लेख्नुहोस्।");
      }

      if (ids.length < 2) {
        throw new Error("कम्तीमा दुई जना साथी छान्नुहोस्।");
      }

      const { data, error } = await client.rpc(
        "create_conversation",
        {
          p_member_ids: ids,
          p_type: "group",
          p_title: name
        }
      );

      if (error) throw error;

      notify("group-created", {
        conversationId: data
      });

      return result(true, "GROUP_CREATED", data);
    } catch (error) {
      return result(
        false,
        "GROUP_CREATE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function manageGroupMember(
    conversationId,
    action,
    memberId
  ) {
    try {
      const { client } = await getContext();

      const allowed = [
        "add",
        "remove",
        "promote",
        "demote"
      ];

      if (!allowed.includes(action)) {
        throw new Error("अमान्य Group कार्य।");
      }

      const { data, error } = await client.rpc(
        "manage_group_member",
        {
          p_conversation_id: conversationId,
          p_action: action,
          p_member_id: memberId
        }
      );

      if (error) throw error;

      notify("group-members-changed", {
        conversationId,
        action,
        memberId
      });

      return result(true, "GROUP_MEMBER_UPDATED", data);
    } catch (error) {
      return result(
        false,
        "GROUP_MEMBER_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function leaveGroup(conversationId) {
    try {
      const { client } = await getContext();
      const id = String(conversationId || "").trim();

      if (!id) {
        throw new Error("Group ID उपलब्ध छैन।");
      }

      const { data, error } = await client.rpc(
        "leave_group",
        {
          p_conversation_id: id
        }
      );

      if (error) throw error;

      notify("group-members-changed", {
        conversationId: id,
        action: "leave"
      });

      return result(true, "GROUP_LEFT", data);
    } catch (error) {
      return result(
        false,
        "GROUP_LEAVE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function transferGroupOwnership(
    conversationId,
    newOwnerId
  ) {
    try {
      const { client } = await getContext();

      const groupId = String(conversationId || "").trim();
      const targetId = String(newOwnerId || "").trim();

      if (!groupId || !targetId) {
        throw new Error("Group र नयाँ Owner छान्नुहोस्।");
      }

      const { data, error } = await client.rpc(
        "transfer_group_ownership",
        {
          p_conversation_id: groupId,
          p_new_owner_id: targetId
        }
      );

      if (error) throw error;

      notify("group-members-changed", {
        conversationId: groupId,
        action: "ownership-transferred",
        memberId: targetId
      });

      return result(
        true,
        "GROUP_OWNERSHIP_TRANSFERRED",
        data
      );
    } catch (error) {
      return result(
        false,
        "GROUP_OWNERSHIP_TRANSFER_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /* =========================================
     SEND / EDIT / DELETE / REPLY / FORWARD
  ========================================= */

  async function insertMessage(client, user, payload) {
    const row = {
      conversation_id: payload.conversationId,
      sender_id: user.id,
      content: payload.content || "",
      message_type: payload.type || "text",
      media_path: payload.mediaPath || null,
      media_name: payload.mediaName || null,
      media_mime: payload.mediaMime || null,
      media_size: payload.mediaSize || null,
      reply_to_id: payload.replyToId || null,
      forwarded_from_id: payload.forwardedFromId || null
    };

    const { data, error } = await client
      .from(TABLE.messages)
      .insert(row)
      .select(messageColumns())
      .single();

    if (error) throw error;

    const message = normalizeMessage(data, user.id);

    notify("message-sent", {
      conversationId: payload.conversationId,
      message
    });

    return message;
  }

  async function sendMessage(
    conversationId,
    content,
    options = {}
  ) {
    try {
      const { client, user } = await getContext();

      const text = String(content || "").trim();
      const id = String(conversationId || "").trim();

      if (!id) {
        throw new Error("कुराकानी छान्नुहोस्।");
      }

      if (!text) {
        throw new Error("सन्देश लेख्नुहोस्।");
      }

      if (text.length > MAX_MESSAGE) {
        throw new Error("सन्देश बढीमा 5000 अक्षरको हुनुपर्छ।");
      }

      const message = await insertMessage(client, user, {
        conversationId: id,
        content: text,
        type: "text",
        replyToId: options.replyToId || null,
        forwardedFromId: options.forwardedFromId || null
      });

      return result(
        true,
        "MESSAGE_SENT",
        message,
        "सन्देश पठाइयो।"
      );
    } catch (error) {
      return result(
        false,
        "MESSAGE_SEND_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function editMessage(messageId, content) {
    try {
      const { client, user } = await getContext();
      const text = String(content || "").trim();

      if (!messageId || !text || text.length > MAX_MESSAGE) {
        throw new Error("सन्देश वा सामग्री मान्य छैन।");
      }

      const { data, error } = await client
        .from(TABLE.messages)
        .update({
          content: text,
          edited_at: new Date().toISOString()
        })
        .eq("id", messageId)
        .eq("sender_id", user.id)
        .select(messageColumns())
        .single();

      if (error) throw error;

      const message = normalizeMessage(data, user.id);

      notify("message-edited", { message });

      return result(true, "MESSAGE_EDITED", message);
    } catch (error) {
      return result(
        false,
        "MESSAGE_EDIT_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function deleteMessage(
    messageId,
    forEveryone = true
  ) {
    try {
      const { client, user } = await getContext();

      const id = String(messageId || "").trim();

      if (!id) {
        throw new Error("Message ID उपलब्ध छैन।");
      }

      if (!forEveryone) {
        const { error } = await client
          .from("message_user_deletions")
          .upsert({
            message_id: id,
            user_id: user.id
          }, {
            onConflict: "user_id,message_id"
          });

        if (error) throw error;

        notify("message-deleted", {
          messageId: id,
          forEveryone: false
        });

        return result(
          true,
          "MESSAGE_DELETED_FOR_ME",
          { id }
        );
      }

      const { data: original, error: fetchError } = await client
        .from(TABLE.messages)
        .select("id,conversation_id,sender_id,media_path,deleted_for_everyone")
        .eq("id", id)
        .single();

      if (fetchError) throw fetchError;

      if (original.sender_id !== user.id) {
        throw new Error(
          "आफूले पठाएको सन्देश मात्र सबैका लागि हटाउन सकिन्छ।"
        );
      }

      if (original.deleted_for_everyone) {
        return result(
          true,
          "MESSAGE_ALREADY_DELETED",
          { id }
        );
      }

      const { data, error } = await client
        .from(TABLE.messages)
        .update({
          deleted_at: new Date().toISOString(),
          deleted_for_everyone: true,
          content: "",
          media_path: null,
          media_name: null,
          media_mime: null,
          media_size: null
        })
        .eq("id", id)
        .eq("sender_id", user.id)
        .select("id,conversation_id,deleted_at,deleted_for_everyone")
        .single();

      if (error) throw error;

      if (original.media_path) {
        const { error: mediaError } = await client
          .storage
          .from(BUCKET)
          .remove([original.media_path]);

        if (mediaError) {
          console.warn(
            "Deleted message media cleanup failed:",
            mediaError
          );
        }
      }

      notify("message-deleted", {
        message: data,
        forEveryone: true
      });

      return result(true, "MESSAGE_DELETED", data);
    } catch (error) {
      return result(
        false,
        "MESSAGE_DELETE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function replyMessage(
    conversationId,
    content,
    replyToId
  ) {
    if (!replyToId) {
      return result(
        false,
        "REPLY_TARGET_REQUIRED",
        null,
        "जवाफ दिने सन्देश छान्नुहोस्।"
      );
    }

    return sendMessage(
      conversationId,
      content,
      { replyToId }
    );
  }

  
  async function forwardMessage(
    messageId,
    targetConversationId
  ) {
    let copiedMediaPath = "";

    try {
      const { client, user } = await getContext();

      const sourceId = String(messageId || "").trim();
      const targetId = String(targetConversationId || "").trim();

      if (!sourceId || !targetId) {
        throw new Error("सन्देश र पठाउने Conversation छान्नुहोस्।");
      }

      const { data: original, error } = await client
        .from(TABLE.messages)
        .select(messageColumns())
        .eq("id", sourceId)
        .single();

      if (error) throw error;

      if (
        original.deleted_for_everyone ||
        original.deleted_at
      ) {
        throw new Error("मेटाइएको सन्देश Forward गर्न मिल्दैन।");
      }

      const hiddenIds = await getHiddenMessageIds(
        client,
        user.id,
        [sourceId]
      );

      if (hiddenIds.has(sourceId)) {
        throw new Error("आफ्नो लागि हटाइएको सन्देश Forward गर्न मिल्दैन।");
      }

      const messageType = original.message_type || "text";

      if (!["text", "image", "video", "file"].includes(messageType)) {
        throw new Error("यो Message प्रकार Forward गर्न मिल्दैन।");
      }

      let mediaPath = null;

      if (["image", "video", "file"].includes(messageType)) {
        if (!original.media_path) {
          throw new Error("Forward गर्न आवश्यक Media उपलब्ध छैन।");
        }

        const { data: mediaBlob, error: downloadError } = await client
          .storage
          .from(BUCKET)
          .download(original.media_path);

        if (downloadError) throw downloadError;

        if (!mediaBlob || !mediaBlob.size) {
          throw new Error("Media डाउनलोड गर्न सकिएन।");
        }

        const safeName = String(
          original.media_name || "forwarded-file"
        )
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(0, 100);

        const uniqueName =
          Date.now() + "_" +
          (
            global.crypto?.randomUUID?.() ||
            Math.random().toString(36).slice(2)
          ) +
          "_" + safeName;

        mediaPath = [
          targetId,
          user.id,
          uniqueName
        ].join("/");

        const { data: upload, error: uploadError } = await client
          .storage
          .from(BUCKET)
          .upload(mediaPath, mediaBlob, {
            cacheControl: "3600",
            upsert: false,
            contentType:
              original.media_mime ||
              mediaBlob.type ||
              "application/octet-stream"
          });

        if (uploadError) throw uploadError;

        copiedMediaPath = upload?.path || mediaPath;
        mediaPath = copiedMediaPath;
      }

      const message = await insertMessage(client, user, {
        conversationId: targetId,
        content: original.content || "",
        type: messageType,
        mediaPath,
        mediaName: original.media_name || null,
        mediaMime: original.media_mime || null,
        mediaSize: original.media_size || null,
        forwardedFromId: original.id
      });

      copiedMediaPath = "";

      notify("message-forwarded", {
        sourceMessageId: sourceId,
        targetConversationId: targetId,
        message
      });

      return result(
        true,
        "MESSAGE_FORWARDED",
        message
      );

    } catch (error) {
      if (copiedMediaPath) {
        try {
          const auth = getAuth();
          const cleanupClient = auth?.getClient?.();

          if (cleanupClient) {
            await cleanupClient
              .storage
              .from(BUCKET)
              .remove([copiedMediaPath]);
          }
        } catch (cleanupError) {
          console.warn(
            "Forwarded media cleanup failed:",
            cleanupError
          );
        }
      }

      return result(
        false,
        "MESSAGE_FORWARD_FAILED",
        null,
        errorMessage(error)
      );
    }
  }


  async function copyMessage(messageId) {
    try {
      const { client } = await getContext();

      const { data, error } = await client
        .from(TABLE.messages)
        .select("content,deleted_for_everyone")
        .eq("id", messageId)
        .single();

      if (error) throw error;

      if (data.deleted_for_everyone) {
        throw new Error("यो सन्देश उपलब्ध छैन।");
      }

      if (!global.navigator?.clipboard?.writeText) {
        throw new Error("यो उपकरणमा Copy सुविधा उपलब्ध छैन।");
      }

      await global.navigator.clipboard.writeText(
        data.content || ""
      );

      return result(true, "MESSAGE_COPIED", true);
    } catch (error) {
      return result(
        false,
        "MESSAGE_COPY_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /* =========================================
     READ / DELIVERED RECEIPTS
  ========================================= */

  async function markDelivered(messageId) {
    try {
      const { client, user } = await getContext();

      if (!messageId) {
        throw new Error("Message ID उपलब्ध छैन।");
      }

      const { data: existing, error: readError } = await client
        .from(TABLE.receipts)
        .select("read_at")
        .eq("message_id", messageId)
        .eq("user_id", user.id)
        .maybeSingle();

      if (readError) throw readError;

      const now = new Date().toISOString();

      const { error } = await client
        .from(TABLE.receipts)
        .upsert({
          message_id: messageId,
          user_id: user.id,
          delivered_at: now,
          read_at: existing?.read_at || null
        }, {
          onConflict: "message_id,user_id"
        });

      if (error) throw error;

      notify("message-delivered", {
        messageId,
        userId: user.id
      });

      return result(true, "MESSAGE_DELIVERED");
    } catch (error) {
      return result(
        false,
        "DELIVERY_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function markRead(conversationId) {
    try {
      const { client, user } = await getContext();
      const id = String(conversationId || "").trim();

      if (!id) {
        throw new Error("Conversation ID उपलब्ध छैन।");
      }

      const now = new Date().toISOString();
      const batchSize = 500;

      let offset = 0;
      let totalMarked = 0;

      while (true) {
        const { data: messages, error: messageError } = await client
          .from(TABLE.messages)
          .select("id")
          .eq("conversation_id", id)
          .neq("sender_id", user.id)
          .eq("deleted_for_everyone", false)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + batchSize - 1);

        if (messageError) throw messageError;

        const ids = (messages || [])
          .map(item => item.id)
          .filter(Boolean);

        if (!ids.length) break;

        const {
          data: existingRows,
          error: receiptReadError
        } = await client
          .from(TABLE.receipts)
          .select("message_id,delivered_at,read_at")
          .eq("user_id", user.id)
          .in("message_id", ids);

        if (receiptReadError) throw receiptReadError;

        const existingMap = new Map(
          (existingRows || []).map(row => [
            row.message_id,
            row
          ])
        );

        const rows = ids.map(messageId => {
          const old = existingMap.get(messageId);

          return {
            message_id: messageId,
            user_id: user.id,
            delivered_at: old?.delivered_at || now,
            read_at: old?.read_at || now
          };
        });

        const { error: receiptError } = await client
          .from(TABLE.receipts)
          .upsert(rows, {
            onConflict: "message_id,user_id"
          });

        if (receiptError) throw receiptError;

        totalMarked += ids.length;

        if (ids.length < batchSize) break;

        offset += batchSize;
      }

      const { error: memberError } = await client
        .from(TABLE.members)
        .update({ last_read_at: now })
        .eq("conversation_id", id)
        .eq("user_id", user.id);

      if (memberError) throw memberError;

      notify("conversation-read", {
        conversationId: id,
        userId: user.id,
        readAt: now,
        count: totalMarked
      });

      return result(true, "CONVERSATION_READ", {
        conversationId: id,
        readAt: now,
        count: totalMarked
      });
    } catch (error) {
      return result(
        false,
        "MARK_READ_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function getMessageReceipts(messageId) {
    try {
      const { client } = await getContext();

      const id = String(messageId || "").trim();

      if (!id) {
        throw new Error("Message ID उपलब्ध छैन।");
      }

      const { data, error } = await client.rpc(
        "get_message_receipts_for_messages",
        {
          p_message_ids: [id]
        }
      );

      if (error) throw error;

      return result(
        true,
        "RECEIPTS_LOADED",
        safeArray(data)
      );

    } catch (error) {
      return result(
        false,
        "RECEIPTS_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /* =========================================
     CHAT PREFERENCES
  ========================================= */

  async function updateChatPreferences(
    conversationId,
    changes = {}
  ) {
    try {
      const { client, user } = await getContext();

      const row = {
        conversation_id: conversationId,
        user_id: user.id,
        updated_at: new Date().toISOString()
      };

      [
        "is_pinned",
        "is_archived",
        "is_muted"
      ].forEach(key => {
        if (typeof changes[key] === "boolean") {
          row[key] = changes[key];
        }
      });

      const { data, error } = await client
        .from(TABLE.preferences)
        .upsert(row, {
          onConflict: "user_id,conversation_id"
        })
        .select()
        .single();

      if (error) throw error;

      notify("chat-preferences-changed", {
        conversationId,
        preferences: data
      });

      return result(
        true,
        "PREFERENCES_UPDATED",
        data
      );
    } catch (error) {
      return result(
        false,
        "PREFERENCES_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /* =========================================
     MEDIA / FILE
  ========================================= */

  function validateFile(file) {
    if (!file) {
      throw new Error("फाइल छान्नुहोस्।");
    }

    if (!Number.isFinite(file.size) || file.size <= 0) {
      throw new Error("मान्य फाइल छान्नुहोस्।");
    }

    if (file.size > MAX_FILE_SIZE) {
      throw new Error("फाइल 50 MB भन्दा सानो हुनुपर्छ।");
    }

    const mime = String(file.type || "").toLowerCase();

    const allowedExact = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ];

    const allowedPrefix = [
      "image/",
      "video/"
    ];

    const allowed =
      allowedPrefix.some(prefix => mime.startsWith(prefix)) ||
      allowedExact.includes(mime);

    if (!allowed) {
      throw new Error(
        "फोटो, भिडियो, PDF वा Word फाइल मात्र पठाउन मिल्छ।"
      );
    }

    if (
      mime.startsWith("image/") &&
      !["image/jpeg", "image/png", "image/webp", "image/gif"].includes(mime)
    ) {
      throw new Error("यो फोटो प्रकार समर्थित छैन।");
    }

    if (
      mime.startsWith("video/") &&
      !["video/mp4", "video/webm", "video/quicktime"].includes(mime)
    ) {
      throw new Error("यो भिडियो प्रकार समर्थित छैन।");
    }

    return true;
  }

  async function uploadMedia(
    conversationId,
    file,
    type
  ) {
    let uploadedPath = "";

    try {
      const { client, user } = await getContext();

      const id = String(conversationId || "").trim();

      if (!id) {
        throw new Error("Conversation ID उपलब्ध छैन।");
      }

      validateFile(file);

      const mime = String(file.type || "").toLowerCase();

      const inferredType = mime.startsWith("image/")
        ? "image"
        : mime.startsWith("video/")
          ? "video"
          : "file";

      const messageType = type || inferredType;

      if (!["image", "video", "file"].includes(messageType)) {
        throw new Error("यो Media प्रकार समर्थित छैन।");
      }

      if (
        (messageType === "image" && !mime.startsWith("image/")) ||
        (messageType === "video" && !mime.startsWith("video/")) ||
        (messageType === "file" &&
          (mime.startsWith("image/") || mime.startsWith("video/")))
      ) {
        throw new Error("फाइल र Media प्रकार मिलेन।");
      }

      const safeName = String(file.name || "upload")
        .replace(/[^a-zA-Z0-9._-]/g, "_")
        .slice(0, 100);

      const path = [
        id,
        user.id,
        Date.now() + "_" + safeName
      ].join("/");

      const {
        data: upload,
        error: uploadError
      } = await client
        .storage
        .from(BUCKET)
        .upload(path, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: mime
        });

      if (uploadError) throw uploadError;

      uploadedPath = upload?.path || path;

      const message = await insertMessage(client, user, {
        conversationId: id,
        content: "",
        type: messageType,
        mediaPath: uploadedPath,
        mediaName: file.name || safeName,
        mediaMime: mime,
        mediaSize: file.size
      });

      return result(
        true,
        "MEDIA_SENT",
        message
      );

    } catch (error) {
      /*
       * If message creation fails after upload,
       * remove the unused Storage object.
       */
      if (uploadedPath) {
        try {
          const auth = getAuth();
          const client = auth?.getClient?.();

          if (client) {
            await client
              .storage
              .from(BUCKET)
              .remove([uploadedPath]);
          }
        } catch (cleanupError) {
          console.warn(
            "Messenger orphan media cleanup:",
            cleanupError
          );
        }
      }

      return result(
        false,
        "MEDIA_SEND_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function getMediaUrl(path, expiresIn = 3600) {
    try {
      const { client } = await getContext();

      if (!path) {
        throw new Error("Media path उपलब्ध छैन।");
      }

      const { data, error } = await client
        .storage
        .from(BUCKET)
        .createSignedUrl(path, expiresIn);

      if (error) throw error;

      return result(
        true,
        "MEDIA_URL_READY",
        data?.signedUrl || ""
      );
    } catch (error) {
      return result(
        false,
        "MEDIA_URL_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  async function deleteMedia(path) {
    try {
      const { client } = await getContext();

      if (!path) {
        throw new Error("Media path उपलब्ध छैन।");
      }

      const { error } = await client
        .storage
        .from(BUCKET)
        .remove([path]);

      if (error) throw error;

      return result(true, "MEDIA_DELETED", true);
    } catch (error) {
      return result(
        false,
        "MEDIA_DELETE_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /* =========================================
     MESSAGE / CONVERSATION SEARCH
  ========================================= */

  async function searchMessages(
    conversationId,
    term,
    limit = 50
  ) {
    try {
      const { client, user } = await getContext();
      const query = String(term || "").trim();

      if (query.length < 2) {
        throw new Error("खोज्न कम्तीमा दुई अक्षर लेख्नुहोस्।");
      }

      const safeLimit = Math.min(
        100,
        Math.max(1, Number(limit) || 50)
      );

      let request = client
        .from(TABLE.messages)
        .select(messageColumns())
        .ilike(
          "content",
          "%" + query.replace(/[%_]/g, "") + "%"
        )
        .eq("deleted_for_everyone", false)
        .order("created_at", { ascending: false })
        .limit(safeLimit);

      if (conversationId) {
        request = request.eq(
          "conversation_id",
          conversationId
        );
      }

      const { data, error } = await request;

      if (error) throw error;

      const rows = data || [];

      const hiddenIds = await getHiddenMessageIds(
        client,
        user.id,
        rows.map(row => row.id)
      );

      const visibleMessages = rows
        .filter(row => !hiddenIds.has(String(row.id)))
        .map(row => normalizeMessage(row, user.id));

      return result(
        true,
        "MESSAGES_SEARCHED",
        visibleMessages
      );
    } catch (error) {
      return result(
        false,
        "MESSAGE_SEARCH_FAILED",
        null,
        errorMessage(error)
      );
    }
  }

  /* =========================================
     PRESENCE + TYPING + PRIVATE REALTIME
  ========================================= */

  async function getMessengerPrivacy(client, userId) {
    const { data, error } = await client
      .from("user_privacy_preferences")
      .select(
        "online_status_visibility,last_seen_visibility,typing_indicator_enabled"
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (error) throw error;

    return {
      online:
        data?.online_status_visibility || "friends",
      lastSeen:
        data?.last_seen_visibility || "friends",
      typing:
        data?.typing_indicator_enabled !== false
    };
  }

  async function ensureRealtimeAuth(client, session) {
    const token = session?.access_token;

    if (!token) {
      throw new Error("Realtime Session Token उपलब्ध छैन।");
    }

    if (!client?.realtime?.setAuth) {
      throw new Error("Supabase Realtime उपलब्ध छैन।");
    }

    await client.realtime.setAuth(token);
    return true;
  }

  
  async function getLastSeen(userIds) {
    try {
      const { client, user } = await getContext();

      const ids = [
        ...new Set(
          (Array.isArray(userIds) ? userIds : [])
            .map(id => String(id || "").trim())
            .filter(id => id && id.length <= 64)
        )
      ].slice(0, 100);

      if (!ids.length) {
        return result(
          true,
          "LAST_SEEN_LOADED",
          []
        );
      }

      const { data, error } = await client
        .from(TABLE.presence)
        .select("user_id,last_seen_at")
        .in("user_id", ids);

      if (error) throw error;

      const rows = safeArray(data).map(row => ({
        userId: String(row.user_id || ""),
        lastSeenAt: row.last_seen_at || null
      }));

      return result(
        true,
        "LAST_SEEN_LOADED",
        rows
      );

    } catch (error) {
      console.warn("Last Seen:", error);

      return result(
        false,
        "LAST_SEEN_LOAD_FAILED",
        [],
        errorMessage(error)
      );
    }
  }


  async function updateLastSeen() {
    try {
      const { client, user } = await getContext();
      const now = Date.now();

      if (now - lastPresenceWrite < 60000) {
        return true;
      }

      const iso = new Date(now).toISOString();

      const { error } = await client
        .from(TABLE.presence)
        .upsert({
          user_id: user.id,
          last_seen_at: iso,
          updated_at: iso
        }, {
          onConflict: "user_id"
        });

      if (error) throw error;

      lastPresenceWrite = now;
      return true;

    } catch (error) {
      console.warn("Presence update:", error);
      return false;
    }
  }

  async function startGlobalPresence() {
    try {
      if (global.navigator?.onLine === false) {
        return false;
      }

      const { client, user, session } = await getContext();

      await ensureRealtimeAuth(client, session);

      const privacy = await getMessengerPrivacy(
        client,
        user.id
      );

      if (
        globalPresenceChannel &&
        globalPresenceClient === client &&
        globalPresenceUserId === user.id
      ) {
        return globalPresenceReady
          ? await globalPresenceReady
          : false;
      }

      await stopGlobalPresence();

      const channel = client.channel(
        "ksk-global-presence",
        {
          config: {
            private: true,
            presence: {
              key: user.id
            }
          }
        }
      );

      channel.on(
        "presence",
        { event: "sync" },
        () => {
          if (globalPresenceChannel !== channel) return;

          // आफ्नै status लुकाए पनि अरूको सार्वजनिक status देखाउने।
          notify("global-presence-sync", {
            state: channel.presenceState()
          });
        }
      );

      globalPresenceChannel = channel;
      globalPresenceClient = client;
      globalPresenceUserId = user.id;

      const readyPromise = new Promise(resolve => {
        let settled = false;

        const timeoutId = global.setTimeout(
          () => finish(false),
          15000
        );

        function finish(value) {
          if (settled) return;

          settled = true;
          global.clearTimeout(timeoutId);
          resolve(value);
        }

        channel.subscribe(async status => {
          if (settled) return;

          if (globalPresenceChannel !== channel) {
            finish(false);
            return;
          }

          if (status === "SUBSCRIBED") {
            /*
             * अरूको Presence सुन्ने अनुमति र आफ्नो Presence
             * publish गर्ने अनुमति अलग-अलग हुन्।
             */
            if (privacy.online === "everyone") {
              try {
                const tracked = await channel.track({
                  userId: user.id,
                  onlineAt: new Date().toISOString()
                });

                if (globalPresenceChannel !== channel) {
                  finish(false);
                  return;
                }

                if (
                  tracked === "ok" ||
                  tracked === undefined
                ) {
                  await updateLastSeen();
                } else {
                  console.warn(
                    "Global presence tracking was not accepted:",
                    tracked
                  );
                }
              } catch (trackError) {
                console.warn(
                  "Global presence tracking unavailable; peer presence remains active:",
                  trackError
                );
              }
            }

            if (globalPresenceChannel !== channel) {
              finish(false);
              return;
            }

            // आफ्नै tracking बन्द भए पनि listening channel खुला रहन्छ।
            finish(true);
            return;
          }

          if (
            ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]
              .includes(status)
          ) {
            notify("global-presence-sync", {
              state: {}
            });

            finish(false);
          }
        });
      });

      globalPresenceReady = readyPromise;

      const ready = await readyPromise;

      if (!ready && globalPresenceChannel === channel) {
        await stopGlobalPresence();
      }

      return ready;

    } catch (error) {
      console.warn("Global Presence:", error);
      return false;
    }
  }

  async function stopGlobalPresence() {
    const old = globalPresenceChannel;
    const client = globalPresenceClient;

    globalPresenceChannel = null;
    globalPresenceClient = null;
    globalPresenceUserId = "";
    globalPresenceReady = null;

    notify("global-presence-sync", {
      state: {}
    });

    if (old && client?.removeChannel) {
      try {
        await client.removeChannel(old);
      } catch (error) {
        console.warn(
          "Global Presence cleanup:",
          error
        );
      }
    }

    return true;
  }

  async function startPresence(conversationId) {
    try {
      const id = String(conversationId || "").trim();

      if (!id) {
        throw new Error("Conversation ID उपलब्ध छैन।");
      }

      if (global.navigator?.onLine === false) {
        return false;
      }

      const { client, user, session } = await getContext();

      await ensureRealtimeAuth(client, session);

      const privacy = await getMessengerPrivacy(
        client,
        user.id
      );

      if (
        presenceChannel &&
        activePresenceConversation === id &&
        presenceReady
      ) {
        return await presenceReady;
      }

      await stopPresence();

      const channel = client.channel(
        "ksk-chat-presence-" + id,
        {
          config: {
            private: true,
            presence: {
              key: user.id
            }
          }
        }
      );

      channel
        .on(
          "presence",
          { event: "sync" },
          () => {
            if (presenceChannel !== channel) return;

            // Hiding our own status must not hide other members' status.
            notify("presence-sync", {
              conversationId: id,
              state: channel.presenceState()
            });
          }
        )
        .on(
          "broadcast",
          { event: "typing" },
          payload => {
            if (presenceChannel !== channel) return;

            const detail = payload?.payload || {};

            if (
              !detail.userId ||
              detail.userId === user.id
            ) {
              return;
            }

            notify("typing-change", {
              conversationId: id,
              userId: detail.userId,
              typing: Boolean(detail.typing)
            });
          }
        );

      presenceChannel = channel;
      activePresenceConversation = id;

      presenceReady = new Promise(resolve => {
        let settled = false;

        const timeoutId = global.setTimeout(
          () => finish(false),
          15000
        );

        function finish(value) {
          if (settled) return;

          settled = true;
          global.clearTimeout(timeoutId);
          resolve(value);
        }

        channel.subscribe(async status => {
          if (settled) return;

          if (presenceChannel !== channel) {
            finish(false);
            return;
          }

          if (status === "SUBSCRIBED") {
            /*
             * Presence tracking and typing broadcasts have separate
             * privacy permissions in the database.
             * A denied/failed track must not disable the typing channel.
             */
            if (privacy.online !== "nobody") {
              try {
                const tracked = await channel.track({
                  userId: user.id,
                  onlineAt: new Date().toISOString()
                });

                if (presenceChannel !== channel) {
                  finish(false);
                  return;
                }

                if (
                  tracked === "ok" ||
                  tracked === undefined
                ) {
                  await updateLastSeen();
                } else {
                  console.warn(
                    "Presence tracking was not accepted:",
                    tracked
                  );
                }
              } catch (trackError) {
                console.warn(
                  "Presence tracking unavailable; typing channel remains active:",
                  trackError
                );
              }
            }

            if (presenceChannel !== channel) {
              finish(false);
              return;
            }

            // SUBSCRIBED is enough for authorized typing broadcasts.
            finish(true);
            return;
          }

          if (
            ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]
              .includes(status)
          ) {
            finish(false);
          }
        });
      });

      const ready = await presenceReady;

      if (!ready && presenceChannel === channel) {
        await stopPresence();
      }

      return ready;

    } catch (error) {
      console.warn("Presence channel:", error);
      return false;
    }
  }

  async function stopPresence() {
    const auth = getAuth();
    const client = auth?.getClient?.();
    const old = presenceChannel;

    presenceChannel = null;
    activePresenceConversation = "";
    presenceReady = null;

    if (old && client?.removeChannel) {
      try {
        await client.removeChannel(old);
      } catch (error) {
        console.warn(
          "Conversation Presence cleanup:",
          error
        );
      }
    }

    return true;
  }

    async function sendTyping(
    conversationId,
    typing = true
  ) {
    try {
      const id = String(conversationId || "").trim();
      const isTyping = Boolean(typing);

      if (!id) return false;

      const { client, user, session } = await getContext();

      await ensureRealtimeAuth(client, session);

      const privacy = await getMessengerPrivacy(
        client,
        user.id
      );

      // Privacy setting blocks only the "typing started" event.
      // The "typing stopped" event must always be allowed.
      if (isTyping && !privacy.typing) {
        return false;
      }

      if (
        !presenceChannel ||
        activePresenceConversation !== id
      ) {
        if (!(await startPresence(id))) {
          return false;
        }
      } else if (
        presenceReady &&
        !(await presenceReady)
      ) {
        return false;
      }

      const channel = presenceChannel;

      if (
        !channel ||
        activePresenceConversation !== id
      ) {
        return false;
      }

      const response = await channel.send({
        type: "broadcast",
        event: "typing",
        payload: {
          userId: user.id,
          typing: isTyping,
          sentAt: Date.now()
        }
      });

      return (
        response === "ok" ||
        response === undefined
      );

    } catch (error) {
      console.warn("Typing event:", error);
      return false;
    }
  }

  /* =========================================
     REALTIME
  ========================================= */

  async function stopRealtime() {
    const old = realtimeChannel;
    const client =
      realtimeClient ||
      getAuth()?.getClient?.();

    realtimeChannel = null;
    realtimeClient = null;
    realtimeUserId = "";

    if (old && client?.removeChannel) {
      try {
        await client.removeChannel(old);
      } catch (error) {
        console.warn(
          "Messenger Realtime cleanup:",
          error
        );
      }
    }

    await stopPresence();
    await stopGlobalPresence();

    return true;
  }

  async function startRealtime() {
    if (realtimeStartPromise) {
      return realtimeStartPromise;
    }

    realtimeStartPromise = (async () => {
      let context;

      try {
        context = await getContext();
      } catch (error) {
        await stopRealtime();
        return false;
      }

      const { client, user, session } = context;

      try {
        await ensureRealtimeAuth(client, session);

        if (
          realtimeChannel &&
          realtimeClient === client &&
          realtimeUserId === user.id
        ) {
          await startGlobalPresence();
          return true;
        }

        await stopRealtime();

        let channel = null;
        let timeoutId = null;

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

          channel = client.channel(
            "ksk-messages-" + user.id,
            {
              config: {
                private: true
              }
            }
          );

          channel
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: TABLE.messages
              },
              payload => {
                notify("realtime-message", {
                  eventType: payload?.eventType || "",
                  message: payload?.new || payload?.old || null
                });
              }
            )
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: TABLE.receipts
              },
              payload => {
                notify("realtime-receipt", {
                  eventType: payload?.eventType || "",
                  receipt: payload?.new || payload?.old || null
                });
              }
            )
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: TABLE.members
              },
              payload => {
                notify("realtime-members", {
                  eventType: payload?.eventType || "",
                  member: payload?.new || payload?.old || null
                });
              }
            )
            .on(
              "postgres_changes",
              {
                event: "UPDATE",
                schema: "public",
                table: "user_privacy_preferences",
                filter: "user_id=eq." + user.id
              },
              async () => {
                if (
                  realtimeChannel !== channel ||
                  realtimeUserId !== user.id
                ) {
                  return;
                }

                const currentConversation =
                  activePresenceConversation;

                notify("messenger-privacy-changed", {
                  userId: user.id
                });

                await stopPresence();
                await stopGlobalPresence();

                await startGlobalPresence();

                if (currentConversation) {
                  await startPresence(currentConversation);
                }
              }
            );

          realtimeChannel = channel;
          realtimeClient = client;
          realtimeUserId = user.id;

          timeoutId = global.setTimeout(() => {
            console.warn(
              "Messenger Realtime: subscription timeout"
            );

            notify("realtime-error", {
              status: "TIMED_OUT"
            });

            finish(false);
          }, 15000);

          channel.subscribe(status => {
            if (settled) return;

            if (status === "SUBSCRIBED") {
              notify("realtime-connected", {
                userId: user.id
              });

              finish(true);
              return;
            }

            if (
              [
                "CHANNEL_ERROR",
                "TIMED_OUT",
                "CLOSED"
              ].includes(status)
            ) {
              console.warn(
                "Messenger Realtime:",
                status
              );

              notify("realtime-error", {
                status
              });

              finish(false);
            }
          });
        });

        if (!subscribed) {
          if (realtimeChannel === channel) {
            realtimeChannel = null;
            realtimeClient = null;
            realtimeUserId = "";
          }

          if (channel && client.removeChannel) {
            try {
              await client.removeChannel(channel);
            } catch (error) {
              console.warn(
                "Realtime failed-channel cleanup:",
                error
              );
            }
          }

          return false;
        }

        await updateLastSeen();
        await startGlobalPresence();

        return true;

      } catch (error) {
        console.error(
          "Messenger Realtime:",
          error
        );

        const channel = realtimeChannel;

        realtimeChannel = null;
        realtimeClient = null;
        realtimeUserId = "";

        if (channel && client.removeChannel) {
          try {
            await client.removeChannel(channel);
          } catch (_) {}
        }

        return false;
      }
    })().finally(() => {
      realtimeStartPromise = null;
    });

    return realtimeStartPromise;
  }

  /* =========================================
     INITIALIZE + AUTH EVENTS
  ========================================= */

  async function initialize() {
    try {
      const { user } = await getContext();

      await startRealtime();
      await updateLastSeen();

      return result(true, "MESSAGES_READY", {
        userId: user.id
      });
    } catch (error) {
      return result(
        false,
        "MESSAGES_NOT_READY",
        null,
        errorMessage(error)
      );
    }
  }

  global.addEventListener("ksk:auth-change", event => {
    if (!event.detail?.user) {
      stopRealtime();
    } else {
      startRealtime();
    }
  });

  global.addEventListener("online", () => {
    startRealtime();
    startGlobalPresence();
    updateLastSeen();
  });

  global.addEventListener("offline", () => {
    stopGlobalPresence();
    notify("global-presence-sync", { state: {} });
  });

  global.addEventListener("pagehide", () => {
    stopPresence();
    stopGlobalPresence();
  });

  /* =========================================
     PUBLIC API
  ========================================= */

  global.KSKSupabaseMessages = Object.freeze({
    initialize,

    getConversations,
    setConversationDisappearingTimer,
    getMessages,
    getOlderMessages,

    createDirectChat,
    createGroup,
    manageGroupMember,
    leaveGroup,
    transferGroupOwnership,

    sendMessage,
    editMessage,
    deleteMessage,
    replyMessage,
    forwardMessage,
    copyMessage,

    markDelivered,
    markRead,
    getMessageReceipts,

    updateChatPreferences,

    uploadMedia,
    getMediaUrl,
    deleteMedia,

    searchMessages,

    startPresence,
    stopPresence,
    startGlobalPresence,
    stopGlobalPresence,
    sendTyping,
    updateLastSeen,
    getLastSeen,

    startRealtime,
    stopRealtime
  });

})(window);
