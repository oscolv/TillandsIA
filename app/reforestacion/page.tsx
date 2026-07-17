import { SiteHeader } from "@/components/SiteHeader";
import { PlantingFlow } from "@/components/PlantingFlow";

export const metadata = {
  title: "Registrar reforestación · TillandsIA",
  description: "Registra con foto y GPS dónde plantaste un árbol nativo del Valle del Mezquital.",
};

export default function ReforestacionPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <PlantingFlow />
      </main>
    </div>
  );
}
