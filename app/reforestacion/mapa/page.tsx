"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { Camera } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";

const PlantingMap = dynamic(
  () => import("@/components/PlantingMap").then((m) => m.PlantingMap),
  { ssr: false, loading: () => <Skeleton className="h-full w-full" /> },
);

export default function ReforestacionMapaPage() {
  const [focusId, setFocusId] = useState<string | null>(null);
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setFocusId(sp.get("focus"));
  }, []);

  return (
    <div className="flex h-screen flex-col">
      <SiteHeader>
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <span className="badge-science !mb-0 !pb-0 !border-b-0">
            Mapa de reforestaciones
          </span>
          <Link
            href="/reforestacion"
            className="btn btn-primary px-3 py-1.5 text-[0.82rem]"
          >
            <Camera className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Plantar árbol
          </Link>
        </div>
      </SiteHeader>

      <div className="relative flex-1">
        <PlantingMap focusId={focusId} />
        <Link
          href="/reforestacion"
          aria-label="Registrar una reforestación"
          className="fab-mapear sm:hidden"
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          <span>Plantar árbol</span>
        </Link>
      </div>
    </div>
  );
}
