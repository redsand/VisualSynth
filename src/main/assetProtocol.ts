/**
 * vsasset:// — a privileged custom scheme for serving local media to the
 * renderers' WebGL textures.
 *
 * A `file://` video can never be texture-uploaded from our `file://` pages:
 * without `crossOrigin` the element is tainted (texImage2D SecurityError),
 * with `crossOrigin='anonymous'` the media load fails outright (file:// has
 * no CORS headers). Images dodge this with data URLs; videos are far too
 * large. So video assets are addressed as `vsasset://media/<encodeURIComponent(absPath)>`
 * and streamed here with `Access-Control-Allow-Origin: *`, which makes them
 * CORS-clean for WebGL in both the main and output windows.
 *
 * `registerMediaSchemePrivileges` MUST run before app ready (Electron only
 * accepts scheme registration at startup); `registerMediaProtocol` installs
 * the handler once ready.
 */
import { net, protocol } from 'electron';
import path from 'path';
import { pathToFileURL } from 'url';

const SCHEME = 'vsasset';
const HOST = 'media';

// Only ever serve media files — the scheme must not become a general
// read-anything bridge into the renderer.
const ALLOWED_EXTENSIONS = new Set([
  '.mp4', '.webm', '.mov', '.m4v', '.ogv', '.mkv',
  '.mp3', '.wav', '.ogg', '.m4a', '.flac',
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif'
]);

export const registerMediaSchemePrivileges = () => {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }
  ]);
};

export const registerMediaProtocol = () => {
  protocol.handle(SCHEME, async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== HOST) {
        return new Response('unknown host', { status: 404 });
      }
      const filePath = decodeURIComponent(url.pathname.slice(1));
      if (!ALLOWED_EXTENSIONS.has(path.extname(filePath).toLowerCase())) {
        return new Response('media only', { status: 403 });
      }
      const response = await net.fetch(pathToFileURL(filePath).toString());
      const headers = new Headers(response.headers);
      headers.set('Access-Control-Allow-Origin', '*');
      return new Response(response.body, { status: response.status, headers });
    } catch {
      return new Response('not found', { status: 404 });
    }
  });
};
