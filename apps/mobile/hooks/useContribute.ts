import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { ContributionResult, LabelDraft } from '@/lib/foodTrust';

/** Photos of a label read into a draft to confirm (one of the day's AI readings). */
export function useReadLabel() {
  return useMutation({
    mutationFn: (body: { panelBase64: string; ingredientsBase64?: string; imageType?: string }) =>
      api.post<LabelDraft>('/food/contribute/read', body, { timeout: 90_000 }).then((r) => r.data),
  });
}

/** A product's label as confirmed: adds it, or checks the one GRIT has. */
export function useContribute() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api.post<ContributionResult>('/food/contribute', body).then((r) => r.data),
    onSuccess: () => {
      // The barcode now finds it, and search may too
      qc.invalidateQueries({ queryKey: ['food-barcode'] });
      qc.invalidateQueries({ queryKey: ['food-search'] });
    },
  });
}

/** "These numbers are wrong". */
export function useReportFood() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ foodId, reason }: { foodId: string; reason: string }) =>
      api.post<{ held: boolean }>(`/food/item/${encodeURIComponent(foodId)}/report`, { reason }).then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['food-search'] }),
  });
}
