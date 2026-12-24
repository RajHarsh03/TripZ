import { request as httpsRequest } from "node:https";
import { test, expect } from "vitest";
import request from "supertest";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { application } from "../src/api/app";
import { privateBucket } from "../src/api/bucket";
import { db } from "../src/api/core";

function transfer(url: string, bytes?: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    const req = httpsRequest(
      url,
      {
        method: bytes ? "PUT" : "GET",
        headers: bytes
          ? { "Content-Type": "image/png", "Content-Length": bytes.length }
          : {},
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () =>
          res.statusCode === 200
            ? resolve(Buffer.concat(chunks))
            : reject(Error("Storage HTTP " + res.statusCode)),
        );
      },
    );
    req.on("error", reject);
    req.end(bytes);
  });
}
test.runIf(
  process.env.TRIPZ_EPHEMERAL === "1" &&
    process.env.TRIPZ_STORAGE_CHECK === "1" &&
    new URL(process.env.NEON_DATABASE_URL || "http://invalid").hostname ===
      "127.0.0.1",
)(
  "private attachment lifecycle",
  async () => {
    const { client, name: Bucket } = privateBucket();
    const user = await db.user.create({
      data: {
        email: "storage@example.com",
        name: "Storage",
        clerkId: crypto.randomUUID(),
      },
    });
    const http = request(
      application(
        [
          (_, s, next) => {
            s.locals.user = user;
            next();
          },
        ],
        "http://127.0.0.1:3010",
      ),
    );
    const post = (path: string, body: object, v: number) =>
      http
        .post("/api" + path)
        .set("Authorization", "Bearer fixture")
        .set("If-Match", String(v))
        .send(body)
        .expect(200);
    const date = "2034-05-01";
    const trip = (
      await post(
        "/trips",
        {
          title: "Storage",
          place: "Test",
          start: date,
          end: date,
          zone: "UTC",
          pic: 16,
          budget: 0,
        },
        0,
      )
    ).body.id;
    const path = "/trips/" + trip;
    const parent = (
      await post(
        path + "/reservations",
        {
          type: "Hotel",
          status: "Pending",
          ref: "TEST",
          title: "Room",
          start: date + "T10:00",
          end: date + "T12:00",
          notes: "",
        },
        1,
      )
    ).body.id;
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aL8sAAAAASUVORK5CYII=",
      "base64",
    );
    const init = (
      await post(
        path + "/attachments/init",
        {
          kind: "booking",
          parent,
          mime: "image/png",
          size: bytes.length,
          name: "pixel.png",
        },
        2,
      )
    ).body;
    const file = await db.attachment.findUniqueOrThrow({
      where: { id: init.id, tripId: trip },
    });
    const url = "/attachments/" + file.id;
    const read = () =>
      http
        .get("/api" + url + "/download")
        .set("Authorization", "Bearer fixture");
    try {
      await read().expect(404);
      const tripFiles = async () =>
        (
          await http
            .get("/api" + path)
            .set("Authorization", "Bearer fixture")
            .expect(200)
        ).body.files;
      expect(await tripFiles()).toMatchObject([{ parent, pending: true }]);
      await transfer(init.url, bytes);
      await post(url + "/finalize", {}, 3);
      await post(url + "/finalize", {}, 3);
      expect(await tripFiles()).toMatchObject([{ parent, pending: false }]);
      const download = (await read().expect(200)).body.url;
      expect((await transfer(download)).equals(bytes)).toBe(true);
      await http
        .delete("/api" + url)
        .set("Authorization", "Bearer fixture")
        .set("If-Match", "4")
        .expect(200);
      await read().expect(404);
    } finally {
      const saved = await db.attachment.findUniqueOrThrow({
        where: { id: file.id },
      });
      await Promise.all(
        ["pending/", "private/"].map((prefix) =>
          client.send(
            new DeleteObjectCommand({
              Bucket,
              Key: prefix + (prefix === "private/" ? saved.key : file.key),
            }),
          ),
        ),
      );
    }
  },
  60000,
);
