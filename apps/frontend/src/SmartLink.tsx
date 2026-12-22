import { createContext, useContext } from "react";
import { Sparkles } from "lucide-react";
import type { Result, T } from "./lib";
import type { Assessment } from "./capacityReview";
import type { Comparison } from "./monthly";
import type { Audience } from "./ReportPreview";

export type Source =
  | { kind: "table" }
  | { kind: "result"; record: Result; plan?: Assessment; audience?: Audience }
  | {
      kind: "monthly";
      rows: Comparison[];
      target: number;
      engine: string;
      audience: Audience;
      example: boolean;
      names: string[];
    };

export const SmartContext = createContext<((source: Source) => void) | null>(
  null,
);

export function SmartLink({
  t,
  source,
  close,
  disabled,
}: {
  t: T;
  source: Source;
  close?: () => void;
  disabled?: boolean;
}) {
  const inspect = useContext(SmartContext);
  if (!inspect) return null;
  return (
    <button
      type="button"
      className="smartLink"
      disabled={disabled}
      onClick={() => {
        close?.();
        inspect(source);
      }}
    >
      <Sparkles />
      {t("스마트 AI로 분석", "Open in Smart AI")}
    </button>
  );
}
