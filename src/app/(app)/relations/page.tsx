import { RelationsView } from "@/components/relations-view";
import { WhenReady } from "@/components/when-ready";

export default function Page() {
  return (
    <WhenReady>
      <RelationsView />
    </WhenReady>
  );
}
