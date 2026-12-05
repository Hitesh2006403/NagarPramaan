"use client";

import useSWR from "swr";
import { getWards } from "@/lib/client/api";
import { USE_MOCKS_MASTER } from "@/lib/client/api-config";
import { WARDS, type WardOption } from "@/lib/client/constants";

export function useWards(): {
  wards: WardOption[];
  isLoading: boolean;
  getWardName: (wardId: string) => string;
} {
  const { data, isLoading } = useSWR(
    USE_MOCKS_MASTER ? null : "wards.list",
    getWards,
  );

  const wards = USE_MOCKS_MASTER ? WARDS : (data ?? []);

  const getWardName = (wardId: string) =>
    wards.find((w) => w.id === wardId)?.name ??
    WARDS.find((w) => w.id === wardId)?.name ??
    wardId;

  return {
    wards,
    isLoading: USE_MOCKS_MASTER ? false : isLoading,
    getWardName,
  };
}
