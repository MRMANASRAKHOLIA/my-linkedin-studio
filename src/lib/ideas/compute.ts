// ---------------------------------------------------------------------------
// Ideas engine — derives post ideas directly from live research topics.
// Nothing is seeded: ideas are recomputed whenever topics change, and the
// user's own selections/rejections are preserved across recomputes by using
// a deterministic id (hash of the source topic title).
// ---------------------------------------------------------------------------

export interface ComputedIdea {
  id: string;
  title: string;
  approach: string;
  pillar: string | null;
  hook: string;
  central_idea: string;
  status: "candidate" | "selected" | "rejected";
  profile_fit_score: number;
  source_topic: string;
}

interface TopicLike {
  title?: string;
  category?: string | null;
  summary?: string | null;
  why_trending?: string | null;
  why_relevant?: string | null;
  suggested_angle?: string | null;
  composite_score?: number | null;
  is_rejected?: boolean;
}

interface PillarLike {
  name: string;
  weight: number;
}

function hashId(input: string): string {
  let h = 5381;
  for (let i = 0; i < input.length; i++) {
    h = ((h << 5) + h + input.charCodeAt(i)) >>> 0;
  }
  return `idea-${h.toString(36)}`;
}

type Approach = "educational" | "student_learning" | "contrarian" | "question_led" | "career_implications" | "industry_analysis";

const APPROACH_CYCLE: Approach[] = [
  "educational",
  "student_learning",
  "contrarian",
  "question_led",
  "career_implications",
  "industry_analysis",
];

function titleFor(approach: Approach, topicTitle: string): string {
  const t = topicTitle.length > 90 ? `${topicTitle.slice(0, 87)}…` : topicTitle;
  switch (approach) {
    case "educational":
      return `Breaking down: ${t}`;
    case "student_learning":
      return `What ${t} means to me as a CSE + MBA student`;
    case "contrarian":
      return `${t} — what the headline leaves out`;
    case "question_led":
      return `Is ${t} signal or noise?`;
    case "career_implications":
      return `Where ${t} shows up in early-career skills`;
    case "industry_analysis":
      return `${t}: second-order effects worth watching`;
  }
}

function hookFor(topic: TopicLike): string {
  const base = (topic.why_trending || topic.summary || "").trim();
  if (base) return base.length > 160 ? `${base.slice(0, 157)}…` : base;
  return "A fresh data point worth understanding before it becomes common knowledge.";
}

function centralIdeaFor(topic: TopicLike, approach: Approach): string {
  const angle = topic.suggested_angle?.trim();
  const core = angle || `connect ${topic.title || "this story"} to what I'm learning right now`;
  switch (approach) {
    case "contrarian":
      return `Interrogate the popular read of this story: ${core}`;
    case "question_led":
      return `Turn this into one honest question for practitioners: ${core}`;
    case "career_implications":
      return `Translate the trend into skills and roles someone early in a career should watch: ${core}`;
    default:
      return `Explain it clearly and share an honest learner's perspective: ${core}`;
  }
}

/**
 * Compute ideas from live research topics. Deterministic: the same topic
 * always yields the same idea id, so status overrides survive recomputes.
 */
export function ideasFromTopics(
  topics: TopicLike[],
  pillars: PillarLike[] = []
): ComputedIdea[] {
  const valid = topics.filter((t) => t.title && !t.is_rejected).slice(0, 12);

  return valid.map((topic, i) => {
    const approach = APPROACH_CYCLE[i % APPROACH_CYCLE.length];
    const pillar =
      topic.category ||
      pillars.find((p) =>
        `${topic.title} ${topic.summary}`.toLowerCase().includes(p.name.toLowerCase().split(" ")[0])
      )?.name ||
      null;

    return {
      id: hashId(topic.title as string),
      title: titleFor(approach, topic.title as string),
      approach,
      pillar,
      hook: hookFor(topic),
      central_idea: centralIdeaFor(topic, approach),
      status: "candidate" as const,
      profile_fit_score: Math.max(50, Math.min(99, topic.composite_score ?? 75)),
      source_topic: topic.title as string,
    };
  });
}

/**
 * Merge freshly computed ideas with the user's stored overrides
 * (selected/rejected status, edits) plus any hand-written ideas.
 */
export function mergeIdeas(
  computed: ComputedIdea[],
  stored: Array<Record<string, any>>
): Array<Record<string, any>> {
  const storedById = new Map<string, Record<string, any>>();
  const custom: Record<string, any>[] = [];

  for (const row of stored) {
    if (row?.id && typeof row.id === "string" && row.id.startsWith("idea-")) {
      storedById.set(row.id, row);
    } else if (row?.id) {
      custom.push(row); // user-created idea not derived from a topic
    }
  }

  const seen = new Set<string>();
  const merged = computed.map((idea) => {
    seen.add(idea.id);
    const override = storedById.get(idea.id);
    if (!override) return { ...idea, created_at: new Date().toISOString() };
    return {
      ...idea,
      ...override,
      // keep freshly computed text unless the user edited it
      id: idea.id,
      source_topic: idea.source_topic,
    };
  });

  // Ideas the user already decided on (selected/rejected) survive even when
  // their source topic rotates out of the live research feed — a refresh
  // must never silently discard a user decision.
  const decided = [...storedById.entries()]
    .filter(
      ([id, row]) =>
        !seen.has(id) &&
        (row.status === "selected" || row.status === "rejected")
    )
    .map(([, row]) => row);

  return [...custom, ...merged, ...decided];
}
