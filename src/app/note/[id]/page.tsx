import { NoteView } from "@/components/note-view";
import { WhenReady } from "@/components/when-ready";

export default function Page() {
  return (
    <WhenReady>
      <NoteView />
    </WhenReady>
  );
}
