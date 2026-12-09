
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(
      JSON.stringify({ error: "Method not allowed" }),
      {
        status: 405,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      },
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey =
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ??
    Deno.env.get("SERVICE_ROLE_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: "Server configuration missing" }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      },
    );
  }

  const supabase = createClient(
    supabaseUrl,
    serviceRoleKey,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );

  const { data: batch, error: claimError } =
    await supabase.rpc(
      "claim_expired_chat_media_cleanup",
      { p_limit: 100 },
    );

  if (claimError) {
    return new Response(
      JSON.stringify({
        error: "Could not claim cleanup batch",
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      },
    );
  }

  if (!Array.isArray(batch) || batch.length === 0) {
    return new Response(
      JSON.stringify({
        processed: 0,
        removed: 0,
      }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      },
    );
  }

  const ids = batch.map(
    (item: { id: number }) => item.id,
  );

  const paths = [
    ...new Set(
      batch
        .map(
          (item: { storage_path: string }) =>
            item.storage_path,
        )
        .filter(
          (path: string) =>
            typeof path === "string" &&
            path.trim().length > 0,
        ),
    ),
  ];

  const { error: storageError } =
    await supabase.storage
      .from("chat-media")
      .remove(paths);

  if (storageError) {
    await supabase.rpc(
      "retry_expired_chat_media_cleanup",
      {
        p_ids: ids,
        p_error: storageError.message,
      },
    );

    return new Response(
      JSON.stringify({
        processed: batch.length,
        removed: 0,
        retrying: batch.length,
      }),
      {
        status: 502,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      },
    );
  }

  const { data: completed, error: completeError } =
    await supabase.rpc(
      "complete_expired_chat_media_cleanup",
      { p_ids: ids },
    );

  if (completeError) {
    await supabase.rpc(
      "retry_expired_chat_media_cleanup",
      {
        p_ids: ids,
        p_error: completeError.message,
      },
    );

    return new Response(
      JSON.stringify({
        processed: batch.length,
        removed: paths.length,
        queueError: true,
      }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json",
        },
      },
    );
  }

  return new Response(
    JSON.stringify({
      processed: batch.length,
      removed: paths.length,
      completed: completed ?? 0,
    }),
    {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    },
  );
});
