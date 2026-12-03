"use client";

import { useState } from "react";
import { GuideSection } from "@/components/guides/guide-layout";
import type { GuideVideo } from "@/lib/guide-content";

/** A walkthrough video with captions, and its transcript for anyone who prefers to read. */
export function GuideVideoPlayer({ video }: { video: GuideVideo }) {
  // A player whose file doesn’t arrive shows nothing at all, so say what happened.
  const [failed, setFailed] = useState(false);
  return (
    <GuideSection title="Watch the walkthrough" description="Two and a half minutes, no sound: the whole flow from CSV to export, with captions and a transcript. Made with made-up demo data.">
      <video controls preload="metadata" poster={video.poster} className="w-full rounded-md border" aria-label="Workbooks V2 walkthrough" onError={() => setFailed(true)}>
        <source src={video.src} type="video/webm" onError={() => setFailed(true)} />
        <track kind="captions" src={video.captions} srcLang="en" label="English" default />
        Your browser can’t play this video. Read the transcript below.
      </video>
      <p role="status" className={failed ? "text-foreground" : "sr-only"}>
        {failed ? "The video couldn’t be loaded. Reload the page to try again, or read the transcript below." : ""}
      </p>
      <details>
        <summary className="cursor-pointer font-medium text-foreground">Read the transcript</summary>
        <div className="mt-2 space-y-2">
          {video.transcript.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </details>
    </GuideSection>
  );
}
