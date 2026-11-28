import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStorage } from './storage.mjs';
import { isUuid, RequestError, validateDraft, validateStage, validateWorld } from './validation.mjs';

const maxBodyBytes = 1024 * 1024;

async function readBody(request) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    bytes += chunk.length;
    if (bytes > maxBodyBytes) {
      request.resume();
      throw new RequestError(413, 'O corpo da requisição excede 1 MiB.');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'O corpo da requisição deve conter JSON válido.');
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(payload));
}

export function createEditorServer({
  stagesDirectory = fileURLToPath(new URL('../../../packages/stages/', import.meta.url)),
  draftsDirectory = fileURLToPath(new URL('./drafts/', import.meta.url)),
} = {}) {
  const storage = createStorage({ stagesDirectory, draftsDirectory });

  return createServer(async (request, response) => {
    try {
      // Match the raw path to avoid normalizing away traversal segments.
      const path = request.url.split('?', 1)[0];
      if (request.method === 'GET' && path === '/api/editor/catalog') {
        sendJson(response, 200, await storage.catalog());
        return;
      }

      const route = /^\/api\/editor\/(drafts|stages|worlds)\/([^/]*)$/.exec(path);
      if (request.method !== 'PUT' || !route) {
        throw new RequestError(404, 'Rota não encontrada.');
      }

      const [, collection, id] = route;
      if (!isUuid(id)) {
        throw new RequestError(400, 'O identificador informado deve ser um UUID.');
      }

      const value = await readBody(request);
      if (collection === 'drafts') {
        validateDraft(value, id);
        sendJson(response, 200, await storage.saveDraft(value));
      } else if (collection === 'worlds') {
        validateWorld(value, id);
        sendJson(response, 201, await storage.createWorld(value));
      } else {
        validateStage(value, id);
        sendJson(response, 200, await storage.publishStage(value));
      }
    } catch (error) {
      request.resume();
      if (error instanceof RequestError) {
        sendJson(response, error.status, { error: error.message });
      } else {
        console.error('Falha no servidor do editor:', error);
        sendJson(response, 500, { error: 'Não foi possível acessar os dados do editor.' });
      }
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createEditorServer().listen(4317, '127.0.0.1', () => {
    console.log('Servidor do editor em http://127.0.0.1:4317');
  });
}
