import { S3Client } from "@aws-sdk/client-s3";
import { z } from "zod";
import { requireThat } from "./core";

const storage = z.object({
  S3_ENDPOINT: z.url().startsWith("https://"),
  S3_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
});
let bucket: { client: S3Client; name: string } | undefined;
export function privateBucket() {
  if (bucket) return bucket;
  const parsed = storage.safeParse(process.env);
  requireThat(parsed.success, 503, "Private storage is not configured");
  const s = parsed.data;
  bucket = {
    name: s.S3_BUCKET,
    client: new S3Client({
      endpoint: s.S3_ENDPOINT,
      forcePathStyle: true,
      region: s.S3_REGION,
      requestChecksumCalculation: "WHEN_REQUIRED",
      credentials: {
        accessKeyId: s.S3_ACCESS_KEY_ID,
        secretAccessKey: s.S3_SECRET_ACCESS_KEY,
      },
    }),
  };
  return bucket;
}
