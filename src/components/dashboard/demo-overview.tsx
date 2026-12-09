"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { demoFetch } from "@/lib/demo/api";
import { store } from "@/lib/demo/store";
import { OverviewView } from "./overview-view";

type DraftRow = { status: string; created_at: string };
type ScheduledRow = { status: string; publish_at: string };
type TopicRow = {
  title?: string;
  composite_score: number | null;
  created_at: string;
  is_rejected: boolean;
};
type Pillar = { name: string; weight: number };

/**
 * Demo-mode overview: reads the user's own data from localStorage and boots
 * live research (Google News RSS) on first visit so trending topics are real
 * headlines, never seeded examples.
 */
export function DemoOverview() {
  const [draftList, setDraftList] = useState<DraftRow[]>([]);
  const [scheduledList, setScheduledList] = useState<ScheduledRow[]>([]);
  const [topicList, setTopicList] = useState<TopicRow[]>([]);
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [publishedCount, setPublishedCount] = useState(0);
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveError, setLiveError] = useState(false);

  const refreshLocal = useCallback(() => {
    setDraftList(store.getDrafts());
    setScheduledList(store.getScheduled());
    setTopicList(store.getTopics());
    setPillars(store.getPillars());
    setPublishedCount(store.getPublished().length);
  }, []);

  const runResearch = useCallback(async () => {
    setLoadingLive(true);
    setLiveError(false);
    try {
      const res = await demoFetch("/api/research?action=run", { cache: "no-store" });
      const data = await res.json();
      if (Array.isArray(data.topics) && data.topics.length > 0) {
        setTopicList(data.topics);
      } else {
        setLiveError(true);
      }
    } catch {
      setLiveError(true);
    } finally {
      setLoadingLive(false);
    }
  }, []);

  useEffect(() => {
    refreshLocal();
    if (store.getTopics().length === 0) {
      runResearch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      {(loadingLive || liveError) && (
        <div className="flex items-center gap-2 rounded-xl border border-input bg-background px-4 py-2.5 text-xs text-muted-foreground">
          {loadingLive ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Fetching live trends from Google News…
            </>
          ) : (
            <>
              <RefreshCw className="h-3.5 w-3.5" />
              Couldn&apos;t reach Google News right now — showing your saved topics.
              <button onClick={runResearch} className="font-medium text-primary hover:underline">
                Retry
              </button>
            </>
          )}
        </div>
      )}
      <OverviewView
        draftList={draftList}
        scheduledList={scheduledList}
        topicList={topicList}
        pillars={pillars}
        publishedCount={publishedCount}
      />
    </div>
  );
}
