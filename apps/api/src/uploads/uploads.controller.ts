import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { ParsePdfPipe } from './parse-pdf.pipe.js';
import {
  type ConfirmInput,
  type UploadInput,
  confirmSchema,
  uploadSchema,
} from './upload.schema.js';
import {
  type UploadResponse,
  type UploadSummary,
  UploadsService,
} from './uploads.service.js';

/** The FastAPI service has the same limit. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Lab reports of the logged-in patient. Not FHIR, so under /api. */
@ApiTags('Uploads')
@ApiBearerAuth()
@Roles('patient')
@Controller('api/uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  /**
   * POST /api/uploads/lab-report → 202: accepted, but not finished.
   *
   * FileInterceptor (Multer) reads the multipart body before the pipes run.
   * Without a `storage` option the file stays in memory, so a refused file
   * never touches the disk.
   */
  @ApiOperation({
    summary: 'Upload a lab report',
    description:
      'A PDF with text (not a scan), at most 5 MB. It is read in the ' +
      'background: ask GET /api/uploads/{id} for the results.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'sampleDate'],
      properties: {
        file: { type: 'string', format: 'binary' },
        sampleDate: {
          type: 'string',
          format: 'date',
          example: '2026-12-18',
          description:
            'Day the sample was taken. Used if the report has no clear date.',
        },
      },
    },
  })
  @ApiResponse({ status: 202, description: 'Accepted, status is `pending`' })
  @ApiResponse({ status: 400, description: 'No file, or a bad sampleDate' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  @ApiResponse({ status: 403, description: 'Not a patient' })
  @ApiResponse({ status: 413, description: 'Larger than 5 MB' })
  @ApiResponse({ status: 415, description: 'Not a PDF' })
  @HttpCode(202)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }),
  )
  @Post('lab-report')
  uploadLabReport(
    @UploadedFile(ParsePdfPipe) pdf: Buffer,
    @Body({ schema: uploadSchema }) { sampleDate }: UploadInput,
    @CurrentUser() user: AuthUser,
  ): Promise<UploadResponse> {
    return this.uploadsService.create(pdf, sampleDate, user);
  }

  /** GET /api/uploads → 200 with a list, maybe an empty one. */
  @ApiOperation({ summary: 'Your last 50 uploads, newest first' })
  @ApiResponse({ status: 200, description: 'Without the results' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  @ApiResponse({ status: 403, description: 'Not a patient' })
  @Get()
  findAll(@CurrentUser() user: AuthUser): Promise<UploadSummary[]> {
    return this.uploadsService.findAllOwn(user);
  }

  /** GET /api/uploads/:id → 200, or 404 (also for someone else's). */
  @ApiOperation({ summary: 'Status and results of your own upload' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({
    status: 200,
    description:
      'status: pending, processing, needs_review, confirmed or failed',
  })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  @ApiResponse({ status: 403, description: 'Not a patient' })
  @ApiResponse({ status: 404, description: 'No such upload of yours' })
  @Get(':id')
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<UploadResponse> {
    return this.uploadsService.findOwn(id, user);
  }

  /** POST /api/uploads/:id/confirm → 200 with the updated upload. */
  @ApiOperation({
    summary: 'Confirm the results of your upload',
    description:
      'Send the ids of the results that are correct. They become `final`, ' +
      'the others `cancelled`. This can be done once.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['observationIds'],
      properties: {
        observationIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
        },
      },
    },
  })
  @ApiResponse({ status: 200, description: 'Status is now `confirmed`' })
  @ApiResponse({ status: 400, description: 'An id is not of this upload' })
  @ApiResponse({ status: 401, description: 'Missing or invalid token' })
  @ApiResponse({ status: 403, description: 'Not a patient' })
  @ApiResponse({ status: 404, description: 'No such upload of yours' })
  @ApiResponse({ status: 409, description: 'Nothing to confirm (any more)' })
  @HttpCode(200)
  @Post(':id/confirm')
  confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: confirmSchema }) { observationIds }: ConfirmInput,
    @CurrentUser() user: AuthUser,
  ): Promise<UploadResponse> {
    return this.uploadsService.confirm(id, observationIds, user);
  }
}
