import type { ComboModel, ComboRow, ComboStrategy, Provider } from '../types';

export const COMBO_PREFIX = 'combo:';
/** Stored in defaultModelRef.providerId when the default is a combo. */
export const COMBO_PROVIDER_ID = '__combo__';
export const MAX_COMBO_MODELS = 24;

export function comboModelId(id: string): string {
  return `${COMBO_PREFIX}${id}`;
}

export function isComboModel(model: unknown): model is string {
  return typeof model === 'string' && model.startsWith(COMBO_PREFIX) && model.length > COMBO_PREFIX.length;
}

export function comboIdOf(model: string | null | undefined): string | null {
  return isComboModel(model) ? model.slice(COMBO_PREFIX.length) : null;
}

export function normalizeStrategy(raw: unknown): ComboStrategy {
  return raw === 'roundrobin' ? 'roundrobin' : 'fallback';
}

export function normalizeComboModels(raw: unknown): ComboModel[] {
  let list: unknown[] = [];
  if (typeof raw === 'string') {
    try { const parsed = JSON.parse(raw); list = Array.isArray(parsed) ? parsed : []; } catch { list = []; }
  } else if (Array.isArray(raw)) {
    list = raw;
  }
  const out: ComboModel[] = [];
  const seen = new Set<string>();
  for (const item of list.slice(0, 200)) {
    if (!item || typeof item !== 'object') continue;
    const providerId = String((item as any).providerId ?? '').trim().slice(0, 80);
    const model = String((item as any).model ?? '').trim().slice(0, 200);
    if (!providerId || !model) continue;
    const key = `${providerId}::${model}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ providerId, model });
    if (out.length >= MAX_COMBO_MODELS) break;
  }
  return out;
}

/** Order in which a combo tries its models. */
export function comboAttemptOrder(strategy: ComboStrategy, count: number, cursor = 0): number[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const size = Math.trunc(count);
  const raw = Number.isFinite(cursor) ? Math.trunc(cursor) : 0;
  const start = strategy === 'roundrobin' ? ((raw % size) + size) % size : 0;
  return Array.from({ length: size }, (_, i) => (start + i) % size);
}

export function providerModelsOf(provider: Provider): string[] {
  return Array.isArray(provider.models) ? provider.models : [];
}

/** A combo entry is usable when its provider and model are enabled right now. */
export function comboEntryReady(entry: ComboModel, providers: Provider[]): boolean {
  const provider = providers.find((p) => p.id === entry.providerId);
  return !!provider && !!provider.enabled && providerModelsOf(provider).includes(entry.model);
}

export function comboUsable(combo: ComboRow, providers: Provider[]): boolean {
  return combo.models.some((entry) => comboEntryReady(entry, providers));
}

export function enabledCombos(combos: ComboRow[], providers: Provider[]): ComboRow[] {
  return combos.filter((combo) => comboUsable(combo, providers));
}

/**
 * Resolve the provider behind a model value. A regular model must belong to an
 * enabled provider; a `combo:<id>` resolves to the combo plus its first usable
 * provider (the main process picks the actual entry at request time).
 */
export function resolveModelSelection(
  model: string | null | undefined,
  providers: Provider[],
  combos: ComboRow[]
): { provider: Provider | null; combo: ComboRow | null } {
  if (!model) return { provider: null, combo: null };
  const comboId = comboIdOf(model);
  if (comboId) {
    const combo = combos.find((c) => c.id === comboId) || null;
    if (!combo) return { provider: null, combo: null };
    for (const entry of combo.models) {
      if (!comboEntryReady(entry, providers)) continue;
      const provider = providers.find((p) => p.id === entry.providerId) || null;
      if (provider) return { provider, combo };
    }
    return { provider: null, combo };
  }
  return {
    provider: providers.find((p) => p.enabled && providerModelsOf(p).includes(model)) || null,
    combo: null
  };
}

/** Model ids the pickers offer: individual models plus usable combos. */
export function pickableModelIds(providers: Provider[], combos: ComboRow[]): string[] {
  const individual = providers
    .filter((p) => p.enabled)
    .flatMap((p) => providerModelsOf(p));
  return [
    ...Array.from(new Set(individual)),
    ...enabledCombos(combos, providers).map((combo) => comboModelId(combo.id))
  ];
}

/** Display label for a combo's model, falling back to the stored id. */
export function comboEntryLabel(entry: ComboModel, providers: Provider[]): string {
  const provider = providers.find((p) => p.id === entry.providerId);
  return `${provider ? provider.name : entry.providerId}/${entry.model}`;
}
