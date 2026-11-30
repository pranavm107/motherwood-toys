export function createInitialMediaPickerState() {
  return {
    files: [],
    nextCursor: null,
    hasMore: false,
    loading: false,
    loadingMore: false,
    error: "",
    initialized: false,
  };
}

export function mergeUniqueMediaFiles(existing = [], incoming = []) {
  const seen = new Set();
  const merged = [];

  for (const item of existing) {
    if (item?.fileId && !seen.has(item.fileId)) {
      seen.add(item.fileId);
      merged.push(item);
    }
  }

  for (const item of incoming) {
    if (item?.fileId && !seen.has(item.fileId)) {
      seen.add(item.fileId);
      merged.push(item);
    }
  }

  return merged;
}

/**
 * Fetches a page of compatible media files from `/api/admin/media` using cursor pagination.
 * Preserves existing files on failure or append, deduplicates by `fileId`, and guards against
 * concurrent requests.
 */
export async function fetchMediaPickerPage({
  state = createInitialMediaPickerState(),
  category = "instagram",
  limit = 50,
  append = false,
  fetchImpl = fetch,
} = {}) {
  if (state.loading || state.loadingMore) {
    return { skipped: true, nextState: state };
  }

  const cursor = append ? state.nextCursor : null;
  if (append && (!state.hasMore || !cursor)) {
    return { skipped: true, nextState: state };
  }

  const params = new URLSearchParams({
    category: String(category || "instagram"),
    limit: String(limit),
  });
  if (cursor) {
    params.set("cursor", cursor);
  }

  try {
    const res = await fetchImpl(`/api/admin/media?${params.toString()}`, {
      credentials: "same-origin",
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.ok || !Array.isArray(data.files)) {
      return {
        skipped: false,
        ok: false,
        nextState: {
          ...state,
          loading: false,
          loadingMore: false,
          error: "Unable to load media files. Please try again.",
          initialized: true,
        },
      };
    }

    const files = append
      ? mergeUniqueMediaFiles(state.files, data.files)
      : mergeUniqueMediaFiles([], data.files);
    const nextCursor = data.nextCursor || null;
    const hasMore = Boolean(data.hasMore && nextCursor);

    return {
      skipped: false,
      ok: true,
      nextState: {
        files,
        nextCursor,
        hasMore,
        loading: false,
        loadingMore: false,
        error: "",
        initialized: true,
      },
    };
  } catch {
    return {
      skipped: false,
      ok: false,
      nextState: {
        ...state,
        loading: false,
        loadingMore: false,
        error: "Network error while loading media files. Please try again.",
        initialized: true,
      },
    };
  }
}

