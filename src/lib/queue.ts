
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getLinkedInConnection, publishToLinkedIn } from "@/lib/linkedin";
import { logEvent, logEventThrottled } from "@/lib/monitoring";
import type { ScheduledPost } from "@/types";

export interface QueueJob {
  id: string;
  scheduledPostId: string;
  publishAt: string;
  postDraftId: string | null;
  userId: string;
}

let processing = false;

async function db() {
  // The daily cron has no session cookies, so it must use the service-role
  // client (RLS would otherwise hide every row). Signed-in manual triggers
  // fall back to the cookie client when the service key isn't configured.
  return createAdminClient() ?? (await createClient());
}

/**
 * Publish every due scheduled post through LinkedIn.
 *
 * Honest behaviour when LinkedIn isn't connected: the post stays
 * `scheduled` in the queue (the Queue page shows a banner) instead of
 * failing or fake-publishing — it goes out automatically once the user
 * connects, and can always be cancelled or marked posted manually.
 */
export async function processDuePosts() {
  if (processing) return { processed: 0, skipped: "already processing" };
  processing = true;

  try {
    const supabase = await db();
    const now = new Date().toISOString();
    // Rows stuck in 'publishing' (a worker died mid-publish) become
    // claimable again after 5 minutes.
    const staleAt = new Date(Date.now() - 5 * 60_000).toISOString();

    const { data: due, error } = await supabase
      .from("scheduled_posts")
      .select("*, post_drafts ( body, hashtags, title, image_url, post_ideas ( approach, pillar_id ) )")
      .or(`status.eq.scheduled,and(status.eq.publishing,updated_at.lt.${staleAt})`)
      .lte("publish_at", now)
      .order("publish_at", { ascending: true })
      .limit(50);

    if (error) {
      await logEvent({
        level: "error",
        category: "db",
        event: "queue.due_query_failed",
        detail: error.message,
      });
      return { processed: 0, error: error.message };
    }
    if (!due || due.length === 0) {
      return { processed: 0 };
    }

    let processed = 0;
    let waiting = 0;
    const connections = new Map<
      string,
      Awaited<ReturnType<typeof getLinkedInConnection>>
    >();

    for (const row of due) {
      const post = row as unknown as ScheduledPost & {
        post_drafts?: any;
        body?: string | null;
        pillar_id?: string | null;
      };

      // Resolve the LinkedIn connection once per user per run.
      let conn = connections.get(post.user_id);
      if (!conn) {
        conn = await getLinkedInConnection(post.user_id);
        connections.set(post.user_id, conn);
      }
      if (!conn.connected) {
        // A row recovered from a crashed run must go back to 'scheduled'
        // so the queue UI keeps showing it as pending.
        if (post.status === "publishing") {
          await supabase
            .from("scheduled_posts")
            .update({ status: "scheduled" })
            .eq("id", post.id)
            .eq("status", "publishing");
          await logEventThrottled(
            `stuck:${post.id}`,
            600_000,
            {
              level: "warn",
              category: "cron",
              event: "queue.stuck_released",
              userId: post.user_id,
              detail: `post ${post.id} recovered from interrupted publish (owner not connected)`,
            }
          );
        }
        waiting++;
        continue;
      }

      // Compose the final body exactly like the manual "mark published"
      // path: scheduled body first, draft as fallback, hashtags appended.
      const draft = post.post_drafts;
      const hashtags: string[] = Array.isArray(draft?.hashtags) ? draft.hashtags : [];
      const normalizedTags = hashtags
        .map((t) => String(t || "").trim())
        .filter(Boolean)
        .map((t) => (t.startsWith("#") ? t : `#${t}`));
      let bodyText = post.body || draft?.body || "";
      if (normalizedTags.length && !bodyText.includes(normalizedTags[0])) {
        bodyText = `${bodyText.trimEnd()}\n\n${normalizedTags.join(" ")}`;
      }

      // AI cover image (if one was generated) goes out with the post.
      // publishToLinkedIn degrades to text-only if the image can't upload.
      const firstLine =
        bodyText.split("\n").find((l: string) => l.trim()) || "Post cover image";
      const altText = String(draft?.title || firstLine)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 200);

      // Atomic claim — several workers can run at once (the schedule plus
      // opportunistic processing when anyone opens the dashboard). The
      // conditional UPDATE only succeeds while the row is still claimable,
      // so a concurrent worker gets zero rows back and skips: never twice.
      const { data: claimed } = await supabase
        .from("scheduled_posts")
        .update({ status: "publishing" })
        .eq("id", post.id)
        .or(`status.eq.scheduled,and(status.eq.publishing,updated_at.lt.${staleAt})`)
        .select("id")
        .maybeSingle();
      if (!claimed) continue;

      const result = await publishToLinkedIn(
        conn.token!,
        `urn:li:person:${conn.accountId}`,
        bodyText,
        draft?.image_url ? { url: draft.image_url, altText } : null
      );

      if (result.success) {
        await supabase
          .from("scheduled_posts")
          .update({
            status: "published",
            provider: "linkedin",
            provider_post_id: result.postId,
            provider_url: result.url,
            last_error: null,
          })
          .eq("id", post.id);

        // Published Posts log — keeps analytics/overview/published in sync.
        // Idempotent: never log the same draft twice (a manual "Mark
        // published" may have already logged it, or a prior run may have
        // crashed between the update and this insert).
        let alreadyLogged = false;
        if (post.post_draft_id) {
          const { data: existingPub } = await supabase
            .from("published_posts")
            .select("id")
            .eq("user_id", post.user_id)
            .eq("post_draft_id", post.post_draft_id)
            .limit(1);
          alreadyLogged = Boolean(existingPub && existingPub.length > 0);
        }
        if (!alreadyLogged) {
          const { error: pubErr } = await supabase.from("published_posts").insert({
            user_id: post.user_id,
            post_draft_id: post.post_draft_id,
            body: bodyText,
            linkedin_post_id: result.postId || null,
            linkedin_url: result.url || null,
            pillar_id: post.pillar_id || draft?.post_ideas?.pillar_id || null,
            approach: draft?.post_ideas?.approach || null,
            published_at: new Date().toISOString(),
            status: "published",
          });
          if (pubErr) console.error("published_posts insert failed:", pubErr.message);
        }

        if (post.post_draft_id) {
          await supabase
            .from("post_drafts")
            .update({
              status: "published",
              linkedin_post_id: result.postId || null,
              linkedin_url: result.url || null,
            })
            .eq("id", post.post_draft_id);
        }

        await logPublish(post.user_id, post.id, "publish", "success", "linkedin", {
          postId: result.postId,
          url: result.url,
        }, null);
        await logEvent({
          level: "info",
          category: "linkedin",
          event: "linkedin.publish.ok",
          userId: post.user_id,
          detail: `scheduled post ${post.id} published`,
        });
        processed++;
      } else {
        const retries = (post.retry_count || 0) + 1;
        const nextStatus = retries >= (post.max_retries || 3) ? "failed" : "scheduled";
        await supabase
          .from("scheduled_posts")
          .update({
            status: nextStatus,
            retry_count: retries,
            last_error: result.error ?? null,
          })
          .eq("id", post.id);
        await logPublish(post.user_id, post.id, "publish", "failure", "linkedin", null, result.error ?? null);
        await logEvent({
          level: "error",
          category: "linkedin",
          event: nextStatus === "failed" ? "linkedin.publish.gave_up" : "linkedin.publish.retry",
          userId: post.user_id,
          detail: `post ${post.id}: attempt ${retries}/${post.max_retries || 3} — ${result.error ?? "unknown error"}`,
        });
      }
    }

    return { processed, waiting };
  } finally {
    processing = false;
  }
}

export async function logPublish(
  userId: string,
  scheduledPostId: string | null,
  action: string,
  status: string,
  provider: string,
  response: any,
  error: string | null
) {
  try {
    const supabase = await db();
    await supabase.from("publishing_logs").insert({
      user_id: userId,
      scheduled_post_id: scheduledPostId,
      action,
      status,
      provider,
      provider_response: response,
      error_message: error,
    });
  } catch {
    // logging failures should not break publishing
  }
}

export { processing };
