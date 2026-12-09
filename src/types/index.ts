/* eslint-disable @typescript-eslint/no-explicit-any */
export type UserRole = "user" | "admin";

export interface BrandProfile {
  id: string;
  user_id: string;
  positioning: string;
  education: string;
  current_stage: string;
  location: string;
  technical_interests: string[];
  career_interests: string[];
  leadership_experiences: string[];
  writing_tone: string;
  preferred_vocabulary: string[];
  topics_like: string[];
  topics_dislike: string[];
  experiences_projects: any;
  technical_skill_level: string;
  professional_goals: string[];
  content_pillars: any;
  writing_examples: any;
  profile_fit_version: number;
  updated_at: string;
  created_at: string;
}

export interface ContentPillar {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  weight: number;
  subtopics: string[];
  is_active: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface SourceReference {
  id: string;
  user_id: string;
  url: string;
  title: string | null;
  publisher: string | null;
  published_at: string | null;
  fetched_at: string;
  content_hash: string | null;
  type: string;
  raw_content: string | null;
  credibility_score: number | null;
  created_at: string;
}

export type ClaimType = "verified_fact" | "reported_claim" | "forecast" | "opinion";

export interface ResearchTopic {
  id: string;
  user_id: string;
  source_reference_id: string | null;
  title: string;
  category: string | null;
  summary: string | null;
  why_trending: string | null;
  why_relevant: string | null;
  suggested_angle: string | null;
  evidence: any;
  trend_score: number | null;
  profile_relevance_score: number | null;
  freshness_score: number | null;
  composite_score: number | null;
  claim_type: ClaimType | null;
  is_rejected: boolean;
  rejection_reason: string | null;
  created_at: string;
  updated_at: string;
}

export type PostApproach =
  | "educational"
  | "personal_observation"
  | "contrarian"
  | "industry_analysis"
  | "student_learning"
  | "business_implications"
  | "technology_implications"
  | "career_implications"
  | "question_led";

export interface PostIdea {
  id: string;
  user_id: string;
  research_topic_id: string | null;
  title: string | null;
  approach: PostApproach | null;
  pillar_id: string | null;
  hook: string | null;
  central_idea: string | null;
  status: "candidate" | "selected" | "rejected";
  profile_fit_score: number | null;
  created_at: string;
}

export type DraftStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "rejected"
  | "scheduled"
  | "published";

export interface PostDraft {
  id: string;
  user_id: string;
  post_idea_id: string | null;
  title: string | null;
  body: string;
  hashtags: string[];
  version: number;
  is_ai_generated: boolean;
  is_edited_by_user: boolean;
  status: DraftStatus;
  approved_at: string | null;
  approved_by: string | null;
  scheduled_for: string | null;
  published_post_id: string | null;
  linkedin_post_id: string | null;
  linkedin_url: string | null;
  created_at: string;
  updated_at: string;
}

export type ScheduledPostStatus = "scheduled" | "publishing" | "published" | "failed" | "cancelled";

export interface ScheduledPost {
  id: string;
  user_id: string;
  post_draft_id: string | null;
  publish_at: string;
  timezone: string;
  status: ScheduledPostStatus;
  retry_count: number;
  max_retries: number;
  last_error: string | null;
  provider: string;
  provider_post_id: string | null;
  provider_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublishedPost {
  id: string;
  user_id: string;
  post_draft_id: string | null;
  linkedin_post_id: string | null;
  linkedin_url: string | null;
  status: string;
  published_at: string;
  pillar_id: string | null;
  approach: string | null;
  created_at: string;
}

export interface PostAnalytics {
  id: string;
  user_id: string;
  published_post_id: string | null;
  impressions: number | null;
  reactions: number | null;
  comments: number | null;
  reposts: number | null;
  engagement_rate: number | null;
  follower_growth: number | null;
  fetched_at: string;
  data_source: string;
  is_available: boolean;
}

export interface Integration {
  id: string;
  user_id: string;
  provider: string;
  provider_account_id: string | null;
  access_token_encrypted: string | null;
  refresh_token_encrypted: string | null;
  token_expires_at: string | null;
  scopes: string[];
  is_active: boolean;
  connected_at: string;
  updated_at: string;
}

export interface PublishingLog {
  id: string;
  user_id: string;
  scheduled_post_id: string | null;
  action: string;
  status: string;
  provider: string;
  provider_response: any;
  error_message: string | null;
  created_at: string;
}

export interface UserPreference {
  id: string;
  user_id: string;
  publishing_frequency_per_week: number;
  publishing_days: number[];
  publishing_time: string;
  timezone: string;
  auto_mode: boolean;
  max_posts_per_week: number;
  topic_exclusions: string[];
  restricted_subjects: string[];
  fact_check_required: boolean;
  emergency_pause: boolean;
  notify_on_publish: boolean;
  created_at: string;
  updated_at: string;
}

export interface DashboardStats {
  upcoming: number;
  trending: number;
  awaitingApproval: number;
  weeklyProgress: number;
  pillarDistribution: Array<{ name: string; value: number; color: string }>;
  recentPerformance: Array<{ name: string; impressions: number; engagement: number }>;
}

export interface AppMode {
  id: "manual" | "assisted" | "automatic";
  label: string;
  description: string;
}

export const APP_MODES: AppMode[] = [
  {
    id: "manual",
    label: "Manual",
    description: "I write and publish everything myself.",
  },
  {
    id: "assisted",
    label: "Assisted",
    description: "AI researches and drafts; I approve each post.",
  },
  {
    id: "automatic",
    label: "Automatic",
    description: "AI researches, drafts and schedules within my rules.",
  },
];

export const DEFAULT_PILLARS: Omit<ContentPillar, "id" | "user_id" | "created_at" | "updated_at">[] = [
  {
    name: "Technology & AI",
    description: "AI agents, generative AI, software engineering, AI in finance, emerging tech",
    weight: 30,
    subtopics: [
      "AI agents and automation",
      "Generative AI and AI coding tools",
      "Software engineering developments",
      "AI applications in finance and business",
      "Emerging technology and its real-world impact",
    ],
    is_active: true,
    sort_order: 1,
  },
  {
    name: "FinTech & Quant",
    description: "UPI, digital banking, algorithmic trading, financial markets, fintech careers",
    weight: 25,
    subtopics: [
      "UPI and digital payments",
      "Digital banking and financial infrastructure",
      "Algorithmic trading and quantitative finance concepts",
      "Financial markets and fintech startups",
      "Financial technology careers",
    ],
    is_active: true,
    sort_order: 2,
  },
  {
    name: "Business & Analytics",
    description: "Startup business models, unit economics, product strategy, data-driven decisions",
    weight: 20,
    subtopics: [
      "Startup business models",
      "Unit economics and valuation",
      "Product strategy and management",
      "Data-driven decision-making",
      "Consumer behaviour and business growth",
    ],
    is_active: true,
    sort_order: 3,
  },
  {
    name: "Leadership & Building",
    description: "TEDx experiences, team management, project-building, student leadership",
    weight: 15,
    subtopics: [
      "TEDx experiences",
      "Team management and collaboration",
      "Project-building journeys",
      "Student leadership",
      "Lessons from real experiences",
    ],
    is_active: true,
    sort_order: 4,
  },
  {
    name: "GIFT City",
    description: "GIFT City and IFSC developments, international financial services",
    weight: 10,
    subtopics: [
      "GIFT City and IFSC developments",
      "International financial services",
      "Fintech companies and institutions",
      "Global finance and regulatory developments",
      "Finance, technology and analytics career opportunities",
    ],
    is_active: true,
    sort_order: 5,
  },
];

export const PROFILE_IDENTITY = {
  education: "Integrated B.Tech in Computer Science Engineering + MBA, Nirma University, Ahmedabad",
  current_stage: "Second year",
  positioning: "Technology × Finance × Business × Leadership",
  technical_interests: ["C++", "DSA", "Python", "SQL", "AI", "Software engineering"],
  career_interests: ["FinTech", "Quantitative Finance", "Quant Engineering", "Product Management", "Business Analytics", "Data Analytics"],
  leadership_experiences: ["TEDxThaltej Youth", "TEDxIIT Gandhinagar Outreach", "CollabX Finance & HR", "Enrichmentors Brand Management"],
  location: "Ahmedabad / Gujarat / India",
  current_learning: ["Technology", "financial markets", "business models", "AI", "analytics", "leadership"],
  long_term_objective:
    "Build a credible professional brand that attracts founders, recruiters, fintech professionals, technology leaders and business professionals.",
  identity_note:
    "Write from the perspective of a technically curious CSE + MBA student who learns, analyses, experiments and builds. Never represent yourself as an experienced industry expert.",
} as const;
