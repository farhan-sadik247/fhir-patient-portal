import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HttpService } from '@nestjs/axios';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  InsightsClient,
  InsightsRefusedError,
  InsightsUnavailableError,
} from './insights.client.js';

const API_KEY = 'k'.repeat(32);
const PATIENT_ID = '3f2b8c1e-5d4a-4c7b-9e21-7a6f0d1c2b3a';
const PDF = Buffer.from('%PDF-1.7 fake');

// A small real server instead of a mocked HttpService: so we also see that
// the file really arrives.
describe('InsightsClient', () => {
  let server: Server;
  let client: InsightsClient;
  let answer: { status: number; body: unknown };
  let received: { url?: string; key: unknown; type?: string; body: string };

  const clientFor = (url: string) => {
    const env = { INSIGHTS_URL: url, INSIGHTS_API_KEY: API_KEY };
    const config = { get: (name: keyof typeof env) => env[name] };
    return new InsightsClient(
      new HttpService(),
      config as unknown as ConfigService<Env, true>,
    );
  };

  beforeAll(async () => {
    server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        received = {
          url: req.url,
          key: req.headers['x-api-key'],
          type: req.headers['content-type'],
          body: Buffer.concat(chunks).toString(),
        };
        res.writeHead(answer.status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(answer.body));
      });
    });
    // Port 0: the system picks a free one.
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    client = clientFor(`http://127.0.0.1:${port}`);
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  const parse = () => client.parseLabReport(PDF, PATIENT_ID);

  it('sends the file, the patient and the API key', async () => {
    answer = { status: 200, body: { observations: [], unmatched: ['Hb 13'] } };

    await expect(parse()).resolves.toEqual({
      observations: [],
      unmatched: ['Hb 13'],
    });
    expect(received.url).toBe('/parse/lab-report');
    expect(received.key).toBe(API_KEY);
    expect(received.type).toMatch(/^multipart\/form-data; boundary=/);
    expect(received.body).toContain(PDF.toString());
    expect(received.body).toContain(PATIENT_ID);
  });

  it('a problem with the file: refused, with the reason', async () => {
    answer = { status: 422, body: { detail: 'The PDF has no text.' } };

    const error = await parse().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InsightsRefusedError);
    expect((error as Error).message).toBe('The PDF has no text.');
  });

  it('a problem on our side: refused, without details', async () => {
    answer = { status: 401, body: { detail: 'Missing or wrong API key' } };

    const error = await parse().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InsightsRefusedError);
    expect((error as Error).message).not.toContain('API key');
  });

  it('a 500 is an ordinary error, so the job is tried again', async () => {
    answer = { status: 500, body: {} };

    const error = await parse().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InsightsUnavailableError);
    expect((error as Error).message).toBe('Insights service answered 500');
  });

  it('not running: an ordinary error that does not contain the key', async () => {
    // Port 1: nothing listens there.
    const error = await clientFor('http://127.0.0.1:1')
      .parseLabReport(PDF, PATIENT_ID)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InsightsUnavailableError);
    expect((error as Error).message).toContain('not reachable');
    expect(JSON.stringify(error)).not.toContain(API_KEY);
  });

  it('findTrend: sends the readings as JSON', async () => {
    const trend = {
      code: '1558-6',
      unit: 'mg/dL',
      points: [{ date: '2026-12-17T18:00:00Z', value: 108 }],
      direction: 'unknown',
      outOfRangeCount: 0,
      skippedCount: 0,
      summary: 'There is one reading: 108 mg/dL.',
    };
    answer = { status: 200, body: trend };
    const readings = [
      {
        effectiveDateTime: '2026-12-17T18:00:00Z',
        valueQuantity: { value: 108, unit: 'mg/dL' },
      },
    ];

    await expect(client.findTrend('1558-6', readings)).resolves.toEqual(trend);
    expect(received.url).toBe('/insights/trends');
    expect(received.key).toBe(API_KEY);
    expect(JSON.parse(received.body)).toEqual({
      code: '1558-6',
      observations: readings,
    });
  });

  it('refuses an answer with another shape', async () => {
    answer = { status: 200, body: { observations: 'none' } };
    await expect(parse()).rejects.toThrow();
  });
});
