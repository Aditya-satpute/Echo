import { TagView } from "@/components/list-views";
import { WhenReady } from "@/components/when-ready";

export default function Page() {
  return (
    <WhenReady>
      <TagView />
    </WhenReady>
  );
}
