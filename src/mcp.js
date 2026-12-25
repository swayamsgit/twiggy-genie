// Twiggy MCP server: Streamable HTTP transport, JSON-RPC 2.0, per-user bearer auth.
//
// POST /mcp carries one request (or a batch). We answer with application/json, or
// with a single SSE event when the client only accepts text/event-stream, which is
// allowed by the Streamable HTTP transport. GET /mcp is answered 405 because this
// server never initiates a stream; DELETE ends a session.

import { TOOL_DEFS, callTool, summariseResult } from './tools.js';

export const SUPPORTED_PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
export const SERVER_INFO = { name: 'twiggy-genie', title: 'Twiggy', version: '1.0.0' };

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message, data) {
  return { jsonrpc: '2.0', id: id ?? null, error: { code, message, ...(data ? { data } : {}) } };
}

function sseFrame(payload) {
  return `event: message\ndata: ${JSON.stringify(payload)}\n\n`;
}

function wantsSseOnly(request) {
  const accept = (request.headers.get('accept') || '').toLowerCase();
  return accept.includes('text/event-stream') && !accept.includes('application/json');
}

export function respond(payload, request, status = 200) {
  const headers = {
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-expose-headers': 'Mcp-Session-Id',
  };
  if (wantsSseOnly(request)) {
    return new Response(Array.isArray(payload) ? payload.map(sseFrame).join('') : sseFrame(payload), {
      status,
      headers: { ...headers, 'content-type': 'text/event-stream; charset=utf-8' },
    });
  }
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
  });
}

export function mcpUnauthorized(message = 'Missing or invalid bearer token') {
  return new Response(
    JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message } }),
    {
      status: 401,
      headers: {
        'content-type': 'application/json',
        'www-authenticate': 'Bearer realm="twiggy", error="invalid_token"',
      },
    },
  );
}

async function handleSingle(request, message, ctx) {
  const { id, method, params } = message || {};

  if (!method || typeof method !== 'string') {
    return rpcError(id, -32600, 'Invalid Request: method is required');
  }

  // Notifications carry no id and get no response body.
  const isNotification = id === undefined || id === null;

  switch (method) {
    case 'initialize': {
      const requested = params && params.protocolVersion;
      const version = SUPPORTED_PROTOCOL_VERSIONS.includes(requested) ? requested : SUPPORTED_PROTOCOL_VERSIONS[1];
      return rpcResult(id, {
        protocolVersion: version,
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          'Twiggy food delivery. Search restaurants, read menus, build a cart, preview, then place the order. Always preview and get the user to confirm before place_order.',
      });
    }
    case 'notifications/initialized':
    case 'notifications/cancelled':
    case 'notifications/roots/list_changed':
      return null;
    case 'ping':
      return rpcResult(id, {});
    case 'tools/list':
      return rpcResult(id, { tools: TOOL_DEFS });
    case 'tools/call': {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      const def = TOOL_DEFS.find((t) => t.name === name);
      if (!def) return rpcError(id, -32602, `Unknown tool: ${name}`);
      const result = await callTool(name, args, ctx);
      const text = result.ok ? JSON.stringify(result.data) : JSON.stringify(result.error);
      return rpcResult(id, {
        content: [{ type: 'text', text }],
        ...(result.ok ? { structuredContent: result.data } : {}),
        isError: !result.ok,
      });
    }
    case 'resources/list':
      return rpcResult(id, { resources: [] });
    case 'resources/templates/list':
      return rpcResult(id, { resourceTemplates: [] });
    case 'prompts/list':
      return rpcResult(id, { prompts: [] });
    default:
      if (isNotification) return null;
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

// Entry point for POST /mcp. `ctx` is { user, secret, store, session, persist }.
export async function handleMcpPost(request, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return respond(rpcError(null, -32700, 'Parse error: body is not valid JSON'), request, 400);
  }

  const sessionId = request.headers.get('mcp-session-id');
  const headers = sessionId ? { 'mcp-session-id': sessionId } : {};

  if (Array.isArray(body)) {
    if (!body.length) return respond(rpcError(null, -32600, 'Invalid Request: empty batch'), request, 400);
    const out = [];
    for (const message of body) {
      const res = await handleSingle(request, message, ctx);
      if (res) out.push(res);
    }
    if (ctx.persist) await ctx.persist();
    if (!out.length) return new Response(null, { status: 202, headers });
    return respond(out, request);
  }

  const res = await handleSingle(request, body, ctx);
  if (ctx.persist) await ctx.persist();
  if (!res) return new Response(null, { status: 202, headers });
  return respond(res, request);
}

export function mcpMethodNotAllowed() {
  return new Response(JSON.stringify({ error: 'Use POST for MCP requests; this server does not open a server-initiated stream.' }), {
    status: 405,
    headers: { 'content-type': 'application/json', allow: 'POST, DELETE, OPTIONS' },
  });
}

export { summariseResult };
