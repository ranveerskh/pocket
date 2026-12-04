import comfy from '../netlify/edge-functions/comfy.ts';
import media from '../netlify/edge-functions/media.ts';
import podControl from '../netlify/functions/pod-control.ts';
import deviceSync from '../netlify/functions/device-sync.ts';
import pairing from '../netlify/functions/device-pairing.ts';
import resume from '../netlify/functions/resume-shot.ts';
import assistant from '../netlify/functions/prompt-assistant.ts';
import podWatch from '../netlify/functions/pod-watch.ts';
import {storageContext, type Env} from './storage.ts';
export {PocketStorage} from './storage.ts';

const handlers: Record<string, {methods: string[]; run: (request: Request) => Promise<Response>}> = {
  '/api/comfy': {methods: ['POST'], run: comfy},
  '/api/media': {methods: ['GET', 'HEAD'], run: media},
  // Keep existing URLs so the UI, pairing and offline shell share one contract
  // on both hosts. They are Worker routes here, not calls back to Netlify.
  '/.netlify/functions/pod-control': {methods: ['GET', 'PUT', 'POST', 'DELETE'], run: podControl},
  '/.netlify/functions/device-sync': {methods: ['GET', 'PUT'], run: deviceSync},
  '/.netlify/functions/device-pairing': {methods: ['POST'], run: request => pairing(request, {ip: request.headers.get('CF-Connecting-IP') || undefined})},
  '/.netlify/functions/resume-shot': {methods: ['POST'], run: resume},
  '/.netlify/functions/prompt-assistant': {methods: ['GET', 'PUT', 'POST', 'DELETE'], run: assistant},
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname, route = handlers[path];
    if (!route) {
      // Never turn missing API routes (or the private scheduler/store) into SPA
      // HTML with a misleading 200 response. Cron is the only auto-stop entry.
      if (path === '/api' || path.startsWith('/api/') || path === '/.netlify/functions' || path.startsWith('/.netlify/functions/')) {
        return Response.json({error: 'Route unavailable.'}, {status: 404, headers: {'Cache-Control': 'no-store'}});
      }
      return env.ASSETS.fetch(request);
    }
    if (!route.methods.includes(request.method)) return Response.json({error: 'Method unavailable.'}, {status: 405, headers: {Allow: route.methods.join(', '), 'Cache-Control': 'no-store'}});
    if (request.headers.get('origin') && request.headers.get('origin') !== new URL(request.url).origin) return Response.json({error: 'Cross-site request rejected.'}, {status: 403, headers: {'Cache-Control': 'no-store'}});
    try {
      const response = await storageContext.run(env, () => route.run(request));
      const headers = new Headers(response.headers);
      headers.set('Cache-Control', 'private, no-store');
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Referrer-Policy', 'same-origin');
      if (request.method === 'HEAD') { await response.body?.cancel(); return new Response(null, {status: response.status, headers}); }
      return new Response(response.body, {status: response.status, headers});
    } catch {
      return Response.json({error: 'Pocket service is temporarily unavailable.'}, {status: 503, headers: {'Cache-Control': 'no-store'}});
    }
  },
  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    // Same live-queue, two-check, final-recheck and conditional lease logic as
    // Netlify. No browser heartbeat and no automatic pod start/create/migrate.
    await storageContext.run(env, () => podWatch());
  },
};
