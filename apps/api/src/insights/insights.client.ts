import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isAxiosError } from 'axios';
import { firstValueFrom } from 'rxjs';
import type { Env } from '../config/env.schema.js';
import { type LabReport, labReportSchema } from './lab-report.schema.js';
import type { Reading } from './readings.js';
import { type Trend, trendSchema } from './trend.schema.js';

// In the background, a slow answer is fine.
const PARSE_TIMEOUT_MS = 30_000;
// Here a person is waiting.
const TREND_TIMEOUT_MS = 5_000;

/**
 * FastAPI answered with a 4xx: it is running, but says no to this request.
 * Sending the same again gives the same answer. The message is safe to show
 * to the patient.
 */
export class InsightsRefusedError extends Error {}

/** FastAPI is down, too slow, or answered with a 5xx. It may work later. */
export class InsightsUnavailableError extends Error {}

/** The only place that talks to the FastAPI service (services/insights). */
@Injectable()
export class InsightsClient {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /**
   * Sends a PDF, returns the results found in it.
   * InsightsRefusedError: don't try again. Any other error: try again later.
   */
  async parseLabReport(pdf: Buffer, patientId: string): Promise<LabReport> {
    // The same FormData as in the browser.
    const form = new FormData();
    form.append(
      'file',
      new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }),
      'report.pdf',
    );
    form.append('patientId', patientId);

    const answer = await this.post('/parse/lab-report', form, PARSE_TIMEOUT_MS);
    return labReportSchema.parse(answer);
  }

  /** Describes how these readings of one test change over time. */
  async findTrend(code: string, readings: Reading[]): Promise<Trend> {
    const body = { code, observations: readings };
    const answer = await this.post('/insights/trends', body, TREND_TIMEOUT_MS);
    return trendSchema.parse(answer);
  }

  /** The answer is `unknown`: the caller checks it with a schema. */
  private async post(
    path: string,
    body: unknown,
    timeout: number,
  ): Promise<unknown> {
    const baseUrl = this.config.get('INSIGHTS_URL', { infer: true });
    const apiKey = this.config.get('INSIGHTS_API_KEY', { infer: true });
    try {
      // HttpService returns an Observable, as in Angular. We need one value.
      const response = await firstValueFrom(
        this.http.post<unknown>(`${baseUrl}${path}`, body, {
          headers: { 'X-API-Key': apiKey },
          timeout,
        }),
      );
      return response.data;
    } catch (error) {
      throw translateError(error);
    }
  }
}

/**
 * An axios error carries the whole request, with our API key in it. So we
 * make a new, small error that is safe to log.
 */
function translateError(error: unknown): unknown {
  if (!isAxiosError(error)) {
    return error;
  }
  const status = error.response?.status;
  if (status === undefined) {
    return new InsightsUnavailableError(
      `Insights service not reachable (${error.code})`,
    );
  }
  if (status >= 400 && status < 500) {
    return new InsightsRefusedError(refusalMessage(status, error.response));
  }
  return new InsightsUnavailableError(`Insights service answered ${status}`);
}

/** FastAPI's own text if the file is the problem, otherwise a general one. */
function refusalMessage(
  status: number,
  response: { data?: unknown } | undefined,
): string {
  const detail = (response?.data as { detail?: unknown } | undefined)?.detail;
  const isAboutTheFile = [413, 415, 422].includes(status);
  // For wrong fields, `detail` is a list: our mistake, not the patient's.
  return isAboutTheFile && typeof detail === 'string'
    ? detail
    : `The report could not be processed (code ${status})`;
}
