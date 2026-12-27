import { FolderView } from "@/components/list-views";
import { WhenReady } from "@/components/when-ready";

export default function Page() {
  return (
    <WhenReady>
      <FolderView />
    </WhenReady>
  );
}
