import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SchemaGraph } from '@/types/schema';

const mockGenerateSchema = vi.fn();

vi.mock('@/lib/ai', () => ({
  generateSchema: (...args: unknown[]) => mockGenerateSchema(...args),
}));

import { POST } from '@/app/api/ai/generate/route';

const sampleGraph: SchemaGraph = {
  tables: [
    {
      id: 'tbl_users',
      name: 'users',
      position: { x: 100, y: 100 },
      columns: [
        { id: 'col_1', name: 'id', type: 'uuid', isPrimary: true, isNullable: false, isUnique: true },
      ],
    },
  ],
  relations: [],
};

describe('POST /api/ai/generate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 200 with generated SchemaGraph for a valid prompt', async () => {
    mockGenerateSchema.mockResolvedValueOnce(sampleGraph);

    const req = new Request('http://localhost:3000/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Create a users table with id',
        currentSchema: { tables: [], relations: [] },
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual(sampleGraph);
    expect(mockGenerateSchema).toHaveBeenCalledWith({
      prompt: 'Create a users table with id',
      currentSchema: { tables: [], relations: [] },
    });
  });

  it('returns 400 on malformed JSON body', async () => {
    const req = new Request('http://localhost:3000/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid-json',
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toBe('Invalid JSON');
  });

  it('returns 400 on empty prompt or unknown strict fields', async () => {
    const emptyPromptReq = new Request('http://localhost:3000/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: '   ' }),
    });
    expect((await POST(emptyPromptReq)).status).toBe(400);

    const overlongPromptReq = new Request('http://localhost:3000/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'a'.repeat(4001) }),
    });
    expect((await POST(overlongPromptReq)).status).toBe(400);

    const extraFieldReq = new Request('http://localhost:3000/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'users', apiKey: 'leaked' }),
    });
    expect((await POST(extraFieldReq)).status).toBe(400);
  });

  it('returns generic 500 error without leaking GEMINI_API_KEY or internal stack on upstream failure', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGenerateSchema.mockRejectedValueOnce(
      new Error('Upstream error with secret AIzaSyTestFakeKey12345'),
    );

    const req = new Request('http://localhost:3000/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Create users table' }),
    });

    const res = await POST(req);
    expect(res.status).toBe(500);
    const bodyText = await res.text();
    expect(bodyText).not.toContain('AIzaSy');
    expect(bodyText).toContain('Failed to generate schema');
    consoleSpy.mockRestore();
  });
});
