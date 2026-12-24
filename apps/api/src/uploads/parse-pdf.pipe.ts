import {
  BadRequestException,
  Injectable,
  type PipeTransform,
  UnsupportedMediaTypeException,
} from '@nestjs/common';

/** The part of Multer's file object that we use. */
interface UploadedFile {
  buffer: Buffer;
}

/**
 * Uploaded file → its content, if it is a PDF. 400 no file, 415 another type.
 * Looks at the first bytes: the file name and the content type are chosen by
 * the sender and prove nothing.
 */
@Injectable()
export class ParsePdfPipe implements PipeTransform<
  UploadedFile | undefined,
  Buffer
> {
  transform(file: UploadedFile | undefined): Buffer {
    if (!file) {
      throw new BadRequestException('file: is required');
    }
    if (!file.buffer.subarray(0, 5).equals(Buffer.from('%PDF-'))) {
      throw new UnsupportedMediaTypeException('file: must be a PDF');
    }
    return file.buffer;
  }
}
