"use client";

import type { Mode, PresenceGroup } from "@ollu/contracts";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { MatchPreview } from "./match-preview";

const origin = { country: "BR", city: "Salvador", latitude: -13, longitude: -38.5 };
const partner = { country: "PT", city: "Lisboa" } as const;
const destination = { ...partner, latitude: 38.7, longitude: -9.1 };

export function ConversationDemo({ mode }: { mode: Mode }) {
  const t = useTranslations("home.modes");
  const router = useRouter();
  const [replay, setReplay] = useState(1);
  const group: PresenceGroup = { countryRoom: partner.country, mode };
  const pairId = `00000000-0000-4000-8000-${replay.toString(16).padStart(12, "0")}`;

  return (
    <MatchPreview
      room={group.countryRoom}
      mode={t(mode)}
      presence={{
        status: "live",
        view: {
          group, revision: 1, online: 2, countries: { BR: 1, PT: 1 },
          cities: [{ ...origin, count: 1 }, { ...destination, count: 1 }],
          origin: { ...origin, precision: "city" },
          route: { origin, destination },
        },
      }}
      available={["BR", "PT"]}
      onSelect={undefined}
      searchState={{ status: "matched", group, partner, pairId, controls: true, version: replay }}
      controls={null}
      conversation={{
        demo: true, failed: false,
        next: () => setReplay((current) => current + 1),
        leave: () => router.replace("/"),
      }}
    />
  );
}
