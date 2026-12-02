import { GuideSection } from "@/components/guides/guide-layout";
import type { GuideVideo } from "@/lib/guide-content";

/** A walkthrough video with captions, and its transcript for anyone who prefers to read. */
export function GuideVideoPlayer({ video }: { video: GuideVideo }) {
  return (
    <GuideSection title="Watch the walkthrough" description="Two minutes: the whole flow from CSV to export, with captions and a transcript. Made with made-up demo data.">
      <video controls preload="metadata" poster={video.poster} className="w-full rounded-md border" aria-label="Workbooks V2 walkthrough">
        <source src={video.src} />
        <track kind="captions" src={video.captions} srcLang="en" label="English" default />
        Your browser can’t play this video. Read the transcript below.
      </video>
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
