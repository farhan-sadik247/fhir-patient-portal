'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { ApiError, api } from '@/lib/api';
import type { Upload } from '@/lib/types';

export interface UploadState {
  errors?: string[];
  sampleDate?: string;
}

/** Passes the file on to the API, which checks it and answers at once. */
export async function uploadReport(
  _previous: UploadState,
  form: FormData,
): Promise<UploadState> {
  const file = form.get('file');
  const sampleDate = String(form.get('sampleDate') ?? '');
  // An empty file input still sends a file, with 0 bytes.
  if (!(file instanceof File) || file.size === 0) {
    return { errors: ['Please choose a PDF file.'], sampleDate };
  }

  // A new form with only what the API expects. fetch sets the content type
  // itself, because it must contain the boundary between the parts.
  const body = new FormData();
  body.set('file', file);
  body.set('sampleDate', sampleDate);

  let upload: Upload;
  try {
    upload = await api<Upload>('/api/uploads/lab-report', {
      method: 'POST',
      body,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return { errors: error.messages, sampleDate };
    }
    throw error;
  }
  redirect(`/uploads/${upload.id}`);
}

/** Returns the errors, or nothing if it worked. */
export async function confirmResults(
  uploadId: string,
  observationIds: string[],
): Promise<string[] | undefined> {
  // Anyone can call a Server Action with any arguments. The API checks them;
  // here we only keep the id from changing the path.
  const id = encodeURIComponent(uploadId);
  try {
    await api<Upload>(`/api/uploads/${id}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ observationIds }),
    });
  } catch (error) {
    if (error instanceof ApiError) {
      return error.messages;
    }
    throw error;
  }
  revalidatePath(`/uploads/${id}`);
}
