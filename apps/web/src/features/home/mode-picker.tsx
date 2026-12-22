import { modeSchema, type Mode } from "@ollu/contracts";
import { MessageSquareMore, Mic, Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const modes = [
  { value: "text", icon: MessageSquareMore },
  { value: "voice", icon: Mic },
  { value: "video", icon: Video },
] as const;

export function ModePicker({ mode, onSelect }: { mode: Mode; onSelect: (mode: Mode) => void }) {
  const t = useTranslations("home");
  const label = useId();
  return (
    <div>
      <p id={label} className="mb-2 text-[13px] font-[650]">
        {t("mode")}
      </p>
      <RadioGroup
        aria-labelledby={label}
        className="grid-cols-3 gap-1.5"
        value={mode}
        onValueChange={(value) => {
          onSelect(modeSchema.parse(value));
        }}
      >
        {modes.map(({ value, icon: Icon }) => (
          <RadioGroupItem
            key={value}
            value={value}
            className="group justify-center gap-1.5 px-1.5 data-[state=checked]:font-semibold max-[361px]:gap-1 max-[361px]:text-xs"
          >
            <Icon
              aria-hidden
              strokeWidth={1.6}
              className="size-[17px] shrink-0 group-data-[state=checked]:text-primary max-[361px]:size-4"
            />
            {t(`modes.${value}`)}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </div>
  );
}
