"use client";

import Link from "next/link";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  TrendingUp,
  FileText,
  Calendar,
  BarChart3,
  Users,
  Link as LinkIcon,
  ShieldCheck,
  Rocket,
  Zap,
  Brain,
  Monitor,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

const NAV_LINKS = [
  { name: "Discover", href: "#discover" },
  { name: "Writer", href: "#writer" },
  { name: "Calendar", href: "#calendar" },
  { name: "Analytics", href: "#analytics" },
  { name: "Pricing", href: "#pricing" },
] as const;

const FEATURES = [
  {
    icon: TrendingUp,
    title: "Research engine",
    desc: "Discover trending topics from fintech, AI, finance and regulatory news — ranked by relevance to your profile.",
    color: "bg-primary/10",
    iconColor: "text-primary",
  },
  {
    icon: FileText,
    title: "AI writer",
    desc: "Generate profile-aligned drafts in multiple angles — educational, contrarian, student-learning and more.",
    color: "bg-blue-500/10",
    iconColor: "text-blue-500",
  },
  {
    icon: Calendar,
    title: "Content calendar",
    desc: "Visual monthly calendar with drag-and-drop scheduling at your preferred IST times.",
    color: "bg-purple-500/10",
    iconColor: "text-purple-500",
  },
  {
    icon: BarChart3,
    title: "Analytics",
    desc: "Track impressions, engagement and best-performing pillars with weekly AI recommendations.",
    color: "bg-emerald-500/10",
    iconColor: "text-emerald-500",
  },
  {
    icon: ShieldCheck,
    title: "Profile-fit scoring",
    desc: "Every draft is scored 0–100 against your brand identity before it's recommended.",
    color: "bg-indigo-500/10",
    iconColor: "text-indigo-500",
  },
  {
    icon: Rocket,
    title: "LinkedIn publishing",
    desc: "Official OAuth publishing with retry, duplicate prevention and a manual fallback.",
    color: "bg-cyan-500/10",
    iconColor: "text-cyan-500",
  },
] as const;

const STATS = [
  { label: "Content pillars", value: "5", suffix: "" },
  { label: "Draft angles", value: "9+", suffix: "" },
  { label: "Posts / week", value: "3", suffix: "default" },
  { label: "Approval modes", value: "3", suffix: "" },
] as const;

export default function LandingPage() {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 10);
    window.addEventListener("scroll", onScroll);
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <div className="min-h-screen bg-background selection:bg-primary/30">
      {/* Gradient mesh background */}
      <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-primary/20 blur-[120px]"></div>
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-blue-500/10 blur-[120px]"></div>
        <div className="absolute top-[30%] left-[60%] w-[30%] h-[30%] rounded-full bg-purple-500/10 blur-[100px]"></div>
      </div>

      <nav
        className={cn(
          "fixed inset-x-0 top-0 z-50 border-b border-input/50 backdrop-blur-md bg-background/60 transition-colors",
          scrolled ? "shadow-sm border-input" : "border-transparent"
        )}
      >
        <div className="max-w-7xl mx-auto px-6 py-3.5 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <div className="h-8 w-8 rounded-medium bg-primary flex items-center justify-center text-primary-foreground font-bold text-sm group-hover:scale-110 transition-transform">
              ML
            </div>
            <span className="font-semibold tracking-tight text-foreground">My LinkedIn Studio</span>
          </Link>

          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            {NAV_LINKS.map((nav) => (
              <Link
                key={nav.name}
                href={nav.href}
                className="transition-colors hover:text-primary"
              >
                {nav.name}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <Link href="/auth/login" className="text-sm font-medium text-muted-foreground hover:text-primary transition-colors">
              Sign in
            </Link>
            <Button className="shadow-sm">Get started</Button>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative max-w-7xl mx-auto px-6 py-24 md:py-32">
        <div className="grid lg:grid-cols-2 gap-12 items-center">
          <div className="space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-input bg-background px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-green-500 animate-pulse" />
              <span>Built for students building in public</span>
            </div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="text-5xl md:text-7xl font-bold tracking-tight text-foreground leading-tight mb-6"
            >
              Your LinkedIn content,<br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary via-blue-500 to-purple-500">
                operated with intention.
              </span>
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="text-lg text-muted-foreground mb-8 max-w-lg leading-relaxed"
            >
              A personal AI-powered LinkedIn content research, creation, planning,
              scheduling, publishing, and analytics platform — built for a CSE + MBA
              student who learns, analyses, experiments and builds.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="flex flex-col sm:flex-row gap-3"
            >
              <Button asChild size="lg" className="w-full sm:w-auto shadow-lg">
                <Link href="/auth/login">Start building →</Link>
              </Button>
              <Button
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
                onClick={() =>
                  document.getElementById("demo-draft")?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              >
                See a demo draft
              </Button>
            </motion.div>

            <div className="mt-10 grid grid-cols-2 gap-4">
              {STATS.map((stat) => (
                <StatCard key={stat.label} {...stat} />
              ))}
            </div>
          </div>

          {/* Product hero mockup */}
          <div className="relative">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7 }}
              className="relative"
            >
              <HeroMockup />
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="absolute -bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-full border border-input bg-card px-4 py-2 shadow-xl text-sm text-muted-foreground"
            >
              <Zap className="h-4 w-4 text-primary animate-pulse" />
              <span>Live research engine — topics updated daily</span>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Features bento grid */}
      <section id="discover" className="py-24 border-t border-input/50 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground mb-4">
              Everything you need to grow
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              One content operating system: research, write, approve, schedule,
              publish and measure — without pretending to be an expert.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {FEATURES.map((feature) => (
              <FeatureCard
                key={feature.title}
                Icon={feature.icon}
                title={feature.title}
                desc={feature.desc}
                color={feature.color}
                iconColor={feature.iconColor}
              />
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="writer" className="py-24">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground mb-4">
              Research → Draft → Approve → Publish
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Default mode is human approval. You stay in control of your
              professional identity at every step.
            </p>
          </div>

          <div className="grid lg:grid-cols-4 gap-6">
            {[
              { num: "01", title: "Discover", desc: "AI finds trending fintech, AI and finance topics ranked for your profile." },
              { num: "02", title: "Generate", desc: "Three profile-aligned drafts per topic with a 0–100 fit score." },
              { num: "03", title: "Approve", desc: "Review, edit and approve — or reject. Nothing publishes without you." },
              { num: "04", title: "Schedule", desc: "Pick IST times on the calendar. Queue handles retries and duplicates." },
            ].map((step) => (
              <StepCard key={step.title} {...step} />
            ))}
          </div>
        </div>
      </section>

      {/* Product previews — anchors for the Calendar and Analytics nav links */}
      <section className="py-24 border-t border-input/50 bg-muted/30">
        <div className="max-w-7xl mx-auto px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-4xl font-bold tracking-tight text-foreground mb-4">
              Plan the week. Measure what happened.
            </h2>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              Schedule in IST on a real calendar, then watch impressions and
              follower growth come back from LinkedIn — not from guesswork.
            </p>
          </div>

          <div className="grid lg:grid-cols-2 gap-8">
            {/* Calendar preview */}
            <div id="calendar" className="scroll-mt-24 rounded-2xl border border-input bg-background p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-foreground">Content calendar</h3>
                <span className="text-xs text-muted-foreground">IST scheduling</span>
              </div>
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-muted-foreground mb-1.5">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {Array.from({ length: 21 }, (_, i) => {
                  const day = i + 1;
                  const scheduled = [2, 4, 8, 9, 11, 15, 16, 18].includes(day);
                  const published = [1, 4, 8, 11].includes(day);
                  return (
                    <div
                      key={day}
                      className={`aspect-square rounded-lg border border-input flex flex-col items-center justify-center text-xs ${
                        scheduled ? "bg-primary/10 border-primary/30 font-semibold text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      <span>{day}</span>
                      {published ? (
                        <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-green-500" title="Published" />
                      ) : scheduled ? (
                        <span className="mt-0.5 h-1.5 w-1.5 rounded-full bg-primary" title="Scheduled" />
                      ) : null}
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Tue / Wed / Fri cadence · green = published, blue = scheduled
              </p>
            </div>

            {/* Analytics preview */}
            <div id="analytics" className="scroll-mt-24 rounded-2xl border border-input bg-background p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-semibold text-foreground">Account analytics</h3>
                <span className="text-xs text-muted-foreground">From LinkedIn</span>
              </div>
              <div className="grid grid-cols-3 gap-3 mb-5">
                {[
                  { label: "Impressions", hint: "Lifetime" },
                  { label: "Followers", hint: "Lifetime" },
                  { label: "Engagement", hint: "Lifetime" },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl border border-input p-3">
                    <div className="text-[11px] text-muted-foreground">{s.label}</div>
                    <div className="mt-1 text-lg font-bold text-foreground">—</div>
                    <div className="text-[10px] text-muted-foreground">{s.hint}</div>
                  </div>
                ))}
              </div>
              <div className="flex h-28 items-end gap-1.5">
                {[35, 52, 40, 68, 55, 82, 60, 74, 48, 90, 66, 78].map((h, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t bg-primary/25 hover:bg-primary/50 transition-colors"
                    style={{ height: `${h}%` }}
                    title="Illustrative chart shape — real numbers appear after you connect LinkedIn"
                  />
                ))}
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Tiles stay honest (—) until LinkedIn grants analytics permission — no invented numbers.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Trust / social proof */}
      <section id="trust" className="py-24 border-t border-input/50 bg-background">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex items-center justify-between mb-10">
            <div>
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-foreground">
                Built for your identity
              </h2>
              <p className="text-muted-foreground mt-2">
                Technology × Finance × Business × Leadership — never an expert you&apos;re not.
              </p>
            </div>
            {/* flex-wrap: at 320px the three stats can't fit on one line
                and pushed the document scrollWidth to 382px. */}
            <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
              <span>Nirma University</span>
              <span className="border-l border-input pl-4 ml-4">2nd year CSE + MBA</span>
              <span className="border-l border-input pl-4 ml-4">Ahmedabad, India</span>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-8 items-center">
            <div className="space-y-6">
              <TrustItem
                icon={Brain}
                title="Student-first voice"
                desc="First-person only when truthful. No fake experiences, no engagement bait, no motivational clichés."
              />
              <TrustItem
                icon={ShieldCheck}
                title="Fact-checked claims"
                desc="Verified facts, reported claims, forecasts and opinions are clearly separated. Never invent statistics."
              />
              <TrustItem
                icon={Monitor}
                title="You approve everything"
                desc="Default human-approval workflow. Automatic mode only runs within your rules and exclusions."
              />
            </div>
            <div className="relative" id="demo-draft">
              <div className="absolute inset-0 bg-gradient-to-r from-primary/20 via-transparent to-blue-500/20 rounded-2xl blur-[80px]" />
              <div className="relative rounded-2xl border border-input bg-card p-8 shadow-lg">
                <h3 className="font-semibold text-foreground mb-2">See what a draft looks like</h3>
                <p className="text-sm text-muted-foreground mb-4">
                  A contrarian, evidence-based take on UPI volumes — written from a student&apos;s perspective.
                </p>
                <div className="rounded-xl border border-input bg-muted/50 p-4 text-sm text-muted-foreground italic">
                  &quot;UPI just crossed ₹20 lakh crore. As a second-year student, here&apos;s what that actually signals for FinTech careers — and what it doesn&apos;t.&quot;
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section id="pricing" className="py-24">
        <div className="max-w-3xl mx-auto px-6">
          <div className="rounded-2xl border border-input bg-gradient-to-br from-primary to-blue-600 p-8 md:p-12 text-primary-foreground shadow-2xl overflow-hidden relative">
            <div className="absolute top-0 right-0 w-64 h-64 bg-primary/20 rounded-full blur-[100px] -mt-32 mr-32" />
            <div className="relative z-10 text-center">
              <h2 className="text-3xl md:text-4xl font-bold mb-4">Ready to build your brand?</h2>
              <p className="text-primary-foreground/90 mb-8 max-w-lg mx-auto">
                Create your free account and publish your first researched post this week.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button asChild className="bg-background text-primary hover:bg-primary/90 shadow-lg">
                  <Link href="/auth/login">Get started free →</Link>
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-input/50 bg-background py-12">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="h-6 w-6 rounded-medium bg-primary flex items-center justify-center text-primary-foreground font-bold text-xs">ML</div>
            <span className="font-semibold text-foreground text-sm">My LinkedIn Studio</span>
          </div>
          <p className="text-xs text-muted-foreground">
            For a technically curious CSE + MBA student. Not financial advice.
          </p>
        </div>
      </footer>
    </div>
  );
}

function StatCard({ label, value, suffix }: { label: string; value: string | number; suffix: string }) {
  return (
    <div className="p-4 rounded-xl border border-input bg-card text-card-foreground">
      <div className="text-2xl font-bold text-foreground">{value}</div>
      <div className="text-xs text-muted-foreground uppercase tracking-wider">{label}</div>
      {suffix && <div className="text-xs text-muted-foreground">{suffix}</div>}
    </div>
  );
}

function FeatureCard({
  Icon,
  title,
  desc,
  color,
  iconColor,
}: {
  Icon: any;
  title: string;
  desc: string;
  color: string;
  iconColor: string;
}) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      className={cn(
        "group p-6 rounded-xl border border-input bg-card text-card-foreground hover:border-primary/50 transition-colors cursor-default",
        color
      )}
    >
      <div className={`h-11 w-11 rounded-xl flex items-center justify-center ${iconColor} mb-4 group-hover:scale-110 transition-transform`}>
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="font-semibold text-foreground mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p>
    </motion.div>
  );
}

function StepCard({ num, title, desc }: { num: string; title: string; desc: string }) {
  return (
    <div className="p-6 rounded-xl border border-input bg-card">
      <div className="h-8 w-8 rounded-full border border-primary bg-primary/10 flex items-center justify-center text-primary font-bold text-sm mb-4">
        {num}
      </div>
      <h3 className="font-semibold text-foreground mb-2">{title}</h3>
      <p className="text-sm text-muted-foreground leading-relaxed">{desc}</p>
    </div>
  );
}

function TrustItem({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="h-7 w-7 rounded-medium border border-input flex items-center justify-center text-muted-foreground shrink-0 mt-0.5">
        <Icon className="h-3.5 w-3.5" />
      </div>
      <div>
        <h3 className="font-semibold text-foreground">{title}</h3>
        <p className="text-sm text-muted-foreground">{desc}</p>
      </div>
    </div>
  );
}

function HeroMockup() {
  return (
    <div className="relative group">
      {/* Browser window frame */}
      <div className="relative rounded-2xl border border-input bg-background shadow-2xl overflow-hidden">
        {/* Window controls */}
        <div className="flex items-center gap-1.5 px-4 py-2 bg-muted/50 border-b border-input/50">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-3 w-3 rounded-full bg-red-500/60" />
          ))}
        </div>
        {/* Dashboard preview */}
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-2">
              <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center text-primary-foreground font-bold text-[10px]">ML</div>
              <div className="text-sm font-semibold text-foreground">My LinkedIn Studio</div>
            </div>
            <div className="text-xs text-muted-foreground">Today · 9:00 AM IST</div>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-6">
            <StatPreview label="Scheduled" value="3" accent="text-primary" />
            <StatPreview label="Awaiting approval" value="2" accent="text-yellow-500" />
          </div>

          <div className="rounded-xl border border-input bg-muted/50 p-4">
            <div className="flex items-start gap-3 mb-3">
              <div className="h-3 w-3 rounded-full bg-primary mt-1 shrink-0" />
              <div className="flex-1">
                <p className="text-sm text-foreground leading-relaxed">
                  UPI just crossed ₹20 lakh crore in annual volume. Here&apos;s what that
                  actually signals for early-career FinTech folks — and what it doesn&apos;t.
                </p>
                <div className="mt-3 flex items-center gap-1">
                  <span className="text-xs text-muted-foreground">#FinTech</span>
                  <span className="text-xs text-muted-foreground">#Careers</span>
                  <span className="text-xs text-muted-foreground">#India</span>
                </div>
              </div>
            </div>
            <div className="pt-3 border-t border-input/50 text-right">
              <button className="text-xs font-medium text-primary hover:underline">Preview on LinkedIn →</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatPreview({ label, value, accent }: { label: string; value: string | number; accent: string }) {
  return (
    <div className="flex flex-col">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold text-foreground ${accent}`}>{value}</div>
    </div>
  );
}

function cn(...classes: (string | boolean | undefined | null)[]) {
  return classes.filter(Boolean).join(" ");
}
