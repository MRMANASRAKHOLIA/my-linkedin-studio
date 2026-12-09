import type { BrandProfile } from "@/types";

// Brand profile used when Supabase is not configured (demo mode). Mirrors the
// profile a new user would fill in via Brand Settings, so AI generation and
// scoring still work against a real identity — no invented credentials.
const now = () => new Date().toISOString();

export function defaultBrandProfile(): BrandProfile {
  return {
    id: "demo-profile",
    user_id: "demo-user",
    positioning: "Technology × Finance × Business × Leadership",
    education: "B.Tech CSE + MBA, Nirma University, Ahmedabad",
    current_stage: "Second year",
    location: "Ahmedabad, Gujarat, India",
    technical_interests: ["C++", "DSA", "Python", "SQL", "AI", "software engineering", "Power BI", "Data Analytics"],
    career_interests: ["FinTech", "Quantitative Finance", "Product Management", "Business Analytics", "AI"],
    leadership_experiences: [
      "TEDxThaltej Youth — Head of Creation",
      "TEDxIIT Gandhinagar — Outreach Specialist",
      "CollabX — Head of Finance & HR",
      "Enrichmentors — Brand Manager",
      "InAmigos — Graphic Design Intern",
    ],
    writing_tone: "Curious, analytical, human — a student who learns in public",
    preferred_vocabulary: [],
    topics_like: ["fintech", "AI", "markets", "product", "career growth", "GIFT City", "quant", "analytics"],
    topics_dislike: ["Get-rich-quick trading", "Fake hustle stories", "Engagement bait"],
    experiences_projects: [
      "VenturePulse AI — startup unit economics and valuation (ongoing)",
      "DRISHTIWATCH / SatQuery AI — satellite data temporal comparison (ongoing)",
      "C++ and DSA learning journey",
      "Python-based finance and analytics projects",
      "Business intelligence / dashboard projects",
    ],
    technical_skill_level: "Intermediate — DSA in progress, building small projects",
    professional_goals: [
      "Work at the tech × finance intersection",
      "Build a public learning record",
      "Attract FinTech / product / analytics internship opportunities",
    ],
    content_pillars: null,
    writing_examples: null,
    profile_fit_version: 1,
    updated_at: now(),
    created_at: now(),
  };
}
