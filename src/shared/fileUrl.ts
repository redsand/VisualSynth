export const toFileUrl = (filePath: string) => {
  if (filePath.startsWith('data:') || filePath.startsWith('blob:') || filePath.startsWith('file:') || filePath.startsWith('http')) {
    return filePath;
  }
  const normalized = filePath.replace(/\\/g, '/');
  const encoded = encodeURI(normalized);
  if (normalized.startsWith('/')) {
    return `file://${encoded}`;
  }
  return `file:///${encoded}`;
};

/**
 * URL for media that must be uploaded to WebGL (video/live assets).
 *
 * A `file://` video can NEVER be GL-textured from our `file://` page:
 * without `crossOrigin` it is tainted (`texImage2D` throws SecurityError),
 * and with `crossOrigin='anonymous'` the load itself fails (file:// has no
 * CORS headers) — the same wall the image-asset loader hits (see
 * docs/generator-health.md, data-level finding 1; images dodge it with data
 * URLs, videos are far too large for that). The `vsasset://` scheme is
 * registered as privileged in the main process (supportFetchAPI + stream)
 * and served with `Access-Control-Allow-Origin: *`, so media loaded through
 * it is CORS-clean and texture-uploadable in BOTH windows. Data/blob/http
 * sources are passed through unchanged.
 */
export const toMediaUrl = (filePath: string) => {
  if (filePath.startsWith('data:') || filePath.startsWith('blob:') || filePath.startsWith('http')) {
    return filePath;
  }
  if (filePath.startsWith('vsasset://')) {
    return filePath;
  }
  const normalized = filePath.replace(/\\/g, '/');
  return `vsasset://media/${encodeURIComponent(normalized)}`;
};
