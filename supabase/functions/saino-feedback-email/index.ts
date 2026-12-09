
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Max-Age": "86400",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed." });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey =
      Deno.env.get("SUPABASE_ANON_KEY") ||
      Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const recipient = Deno.env.get("SAINO_FEEDBACK_TO_EMAIL");
    const sender = Deno.env.get("SAINO_FEEDBACK_FROM_EMAIL");

    if (
      !supabaseUrl ||
      !anonKey ||
      !serviceRoleKey ||
      !resendApiKey ||
      !recipient ||
      !sender
    ) {
      console.error("Feedback email environment is incomplete.");
      return json(500, {
        error: "Feedback email service is not configured.",
      });
    }

    const authorization = req.headers.get("Authorization") || "";
    const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);

    if (!tokenMatch) {
      return json(401, { error: "Authentication required." });
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await authClient.auth.getUser(tokenMatch[1]);

    if (authError || !authData.user) {
      return json(401, { error: "Invalid user session." });
    }

    const body = await req.json().catch(() => ({}));
    const feedbackId = String(body?.feedback_id || "").trim();

    if (!UUID.test(feedbackId)) {
      return json(400, { error: "Invalid feedback ID." });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: feedback, error: feedbackError } = await admin
      .from("saino_feedback")
      .select("id, user_id, category, message, created_at")
      .eq("id", feedbackId)
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (feedbackError) {
      console.error("Feedback lookup failed:", feedbackError);
      return json(500, { error: "Could not load feedback." });
    }

    if (!feedback) {
      return json(404, { error: "Feedback not found." });
    }

    const categoryLabels: Record<string, string> = {
      suggestion: "Suggestion",
      bug: "Bug report",
      safety: "Safety",
      privacy: "Privacy",
      other: "Other",
    };

    const category =
      categoryLabels[feedback.category] || "Other";

    const safeMessage = String(feedback.message || "")
      .replace(/[<>]/g, "")
      .slice(0, 3000);

    const submittedAt = new Date(
      feedback.created_at
    ).toISOString();

    const emailResponse = await fetch(
      "https://api.resend.com/emails",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `saino-feedback-${feedback.id}`,
        },
        body: JSON.stringify({
          from: sender,
          to: [recipient],
          subject: `[Saino Feedback] ${category}`,
          text: [
            "New feedback received from Saino.",
            "",
            `Category: ${category}`,
            `Feedback ID: ${feedback.id}`,
            `Submitted: ${submittedAt}`,
            "",
            "Message:",
            safeMessage,
          ].join("\n"),
        }),
      }
    );

    const emailResult = await emailResponse
      .json()
      .catch(() => ({}));

    if (!emailResponse.ok) {
      console.error(
        "Feedback email provider rejected request:",
        emailResponse.status,
        emailResult
      );

      return json(502, {
        error: "Feedback was saved, but email notification failed.",
      });
    }

    return json(200, {
      ok: true,
      notified: true,
    });
  } catch (error) {
    console.error("Feedback email function failed:", error);

    return json(500, {
      error: "Feedback email notification failed.",
    });
  }
});
