import { DiscussionView } from "@/components/discussion-view";
import { WhenReady } from "@/components/when-ready";

export default function Page() {
  return (
    <WhenReady>
      <DiscussionView />
    </WhenReady>
  );
}
