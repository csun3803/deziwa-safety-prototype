import { useSafetyData } from "./useSafetyData";
import type { Operator } from "@/types/safety";

/** 当前操作员信息 */
export function useOperator(): Operator | null {
  const { data } = useSafetyData();
  return data?.operator ?? null;
}
