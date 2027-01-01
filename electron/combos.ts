import type { GenChunk, GenOptions, GenResult, ProviderConfig } from './ai';

export type ComboStrategy = 'fallback' | 'roundrobin';

export interface ComboModel {
  providerId: string;
  model: string;
}

export interface ComboRow {
  id: string;
  name: string;
  strategy: ComboStrategy;
  models: ComboModel[];
}

/**
 * Round-robin cursors are session state: a restart resets rotation to the
 * first model, which is exactly what a new session should do. Kept per combo
 * id so two combos never share a position.
 */
const cursors = new Map<string, number>();

export function resetComboCursors(): void {
  cursors.clear();
}

export function comboAttemptOrder(strategy: ComboStrategy, count: number, cursor = 0): number[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const size = Math.trunc(count);
  const raw = Number.isFinite(cursor) ? Math.trunc(cursor) : 0;
  const start = strategy === 'roundrobin' ? ((raw % size) + size) % size : 0;
  return Array.from({ length: size }, (_, i) => (start + i) % size);
}

/** Trim, drop empties and deduplicate combo entries; order is preserved. */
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
    if (out.length >= 24) break;
  }
  return out;
}

export interface ComboRunOptions {
  combo: ComboRow;
  base: Omit<GenOptions, 'provider' | 'model'>;
  resolveProvider: (providerId: string) => ProviderConfig | null;
  generate: (opts: GenOptions, onChunk: (c: GenChunk) => void, aborted: () => boolean) => Promise<GenResult>;
  onChunk: (c: GenChunk) => void;
  aborted: () => boolean;
}

export interface ComboRunResult {
  result: GenResult;
  provider: ProviderConfig;
  model: string;
  attempts: number;
}

function isAbort(err: unknown): boolean {
  return (err as any)?.name === 'AbortedError' || /aborted/i.test(String((err as any)?.message || err));
}

/**
 * Run one request through a combo. Fallback tries models in order. Round robin
 * rotates the starting model per request and then falls through the remaining
 * ones. A failed attempt is retried only when it failed BEFORE it emitted any
 * chunk — streaming half an answer and then restarting on another model would
 * duplicate or corrupt the reply in the transcript.
 */
export async function runComboGeneration(opts: ComboRunOptions): Promise<ComboRunResult> {
  const { combo, base, resolveProvider, generate, onChunk, aborted } = opts;
  const entries = normalizeComboModels(combo.models);
  const candidates: Array<{ provider: ProviderConfig; model: string }> = [];
  for (const entry of entries) {
    const provider = resolveProvider(entry.providerId);
    if (!provider) continue;
    if (provider.enabled === false || Number(provider.enabled) === 0) continue;
    candidates.push({ provider, model: entry.model });
  }
  if (!candidates.length) {
    throw new Error(`Combo "${combo.name}" has no enabled models — add or enable a provider in Settings → AI Providers.`);
  }
  const strategy: ComboStrategy = combo.strategy === 'roundrobin' ? 'roundrobin' : 'fallback';
  const cursor = strategy === 'roundrobin' ? (cursors.get(combo.id) || 0) : 0;
  const order = comboAttemptOrder(strategy, candidates.length, cursor);
  if (strategy === 'roundrobin') {
    cursors.set(combo.id, (cursor + 1) % candidates.length);
  }

  let lastError: unknown = null;
  let attempts = 0;
  for (const index of order) {
    if (aborted()) throw new Error('aborted');
    const candidate = candidates[index];
    attempts++;
    let emitted = false;
    try {
      const result = await generate(
        { ...base, provider: candidate.provider, model: candidate.model },
        (chunk) => { emitted = true; onChunk(chunk); },
        aborted
      );
      return { result, provider: candidate.provider, model: candidate.model, attempts };
    } catch (err) {
      if (aborted() || isAbort(err)) throw err;
      lastError = err;
      // Partial output already reached the transcript: retrying would splice a
      // second answer onto the first one.
      if (emitted) throw err;
    }
  }
  const detail = lastError instanceof Error ? lastError.message : String(lastError || 'all models failed');
  throw new Error(`Combo "${combo.name}": ${detail}`);
}
