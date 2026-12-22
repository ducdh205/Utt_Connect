import {
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import type { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { notFound } from '../utils/errors';
import { ENV, type Env } from './env';

const SIGNED_URL_TTL_SECONDS = 300;

@Injectable()
export class StorageService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private bucketReady: Promise<void> | null = null;

  constructor(@Inject(ENV) env: Env) {
    this.bucket = env.S3_BUCKET;
    this.s3 = new S3Client({
      endpoint: env.S3_ENDPOINT,
      region: env.S3_REGION,
      forcePathStyle: true,
      credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    });
  }

  private ensureBucket(): Promise<void> {
    this.bucketReady ??= this.s3
      .send(new HeadBucketCommand({ Bucket: this.bucket }))
      .then(() => undefined)
      .catch(async () => {
        await this.s3.send(new CreateBucketCommand({ Bucket: this.bucket }));
      })
      .catch((e) => {
        this.bucketReady = null;
        throw e;
      });
    return this.bucketReady;
  }

  async put(key: string, buf: Buffer, mime: string): Promise<void> {
    await this.ensureBucket();
    await this.s3.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: buf, ContentType: mime }));
  }

  async signedUrl(key: string): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: SIGNED_URL_TTL_SECONDS,
    });
  }

  /** Luồng nội dung đối tượng, để API tự phát lại cho trình duyệt (không đưa URL MinIO nội bộ ra ngoài). */
  async getStream(key: string): Promise<Readable> {
    try {
      const res = await this.s3.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      return res.Body as Readable;
    } catch (e) {
      const name = (e as { name?: string } | null)?.name;
      if (name === 'NoSuchKey' || name === 'NotFound') throw notFound('Không tìm thấy tệp');
      throw e;
    }
  }

  /** Đọc cả tệp vào bộ nhớ. */
  async read(key: string): Promise<Buffer> {
    return buffer(await this.getStream(key));
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
