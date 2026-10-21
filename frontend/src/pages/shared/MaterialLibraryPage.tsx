import { useState } from "react";
import { Button } from "@/components/ui";
import { useAuth } from "@/features/auth/AuthContext";
import { MaterialLibraryBrowser } from "@/features/materials/components/MaterialLibraryBrowser";

export default function MaterialLibraryPage() {
  const { user } = useAuth();
  const coordinator = user?.role === "Coordinator";
  const [showShared, setShowShared] = useState(false);
  const shared = coordinator || showShared;
  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-ink">Materials</h1>
      {!coordinator && (
        <div className="flex gap-2" aria-label="Library scope">
          <Button
            variant={!shared ? "secondary" : "ghost"}
            aria-pressed={!shared}
            onClick={() => setShowShared(false)}
          >
            My library
          </Button>
          <Button
            variant={shared ? "secondary" : "ghost"}
            aria-pressed={shared}
            onClick={() => setShowShared(true)}
          >
            Shared library
          </Button>
        </div>
      )}
      <MaterialLibraryBrowser
        key={`${user?.id}-${shared}`}
        ownerId={Number(user?.id)}
        shared={shared}
        canManage={coordinator || !shared}
      />
    </div>
  );
}
