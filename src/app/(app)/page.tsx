import { HomeView } from "@/components/home-view";
import { WhenReady } from "@/components/when-ready";

export default function Page() {
  return (
    <WhenReady>
      <HomeView />
    </WhenReady>
  );
}
