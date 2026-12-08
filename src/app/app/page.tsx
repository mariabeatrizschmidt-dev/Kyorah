
import { Suspense } from "react";
import { Workspace } from "@/components/workspace";

export default function AppPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[calc(100vh-120px)] items-center justify-center text-sm text-zinc-500">
          Preparando seu espaço de conversação...
        </div>
      }
    >
      <Workspace />
    </Suspense>
  );
}
