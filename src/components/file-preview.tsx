"use client";
import * as Dialog from "@radix-ui/react-dialog";
import {
  FileText,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useState, useEffect, useRef } from "react";
import type { PDFDocumentProxy, PDFDocumentLoadingTask } from "pdfjs-dist";
import { useQueryClient } from "@tanstack/react-query";
import { useApp } from "@/client/context";
import type { Trip } from "@/shared/model";
import styles from "./file-preview.module.css";

type Attachment = Trip["files"][number];
export default function FilePreview({ file }: { file: Attachment }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger className={styles.trigger}>
        <FileText />
        <span>{file.name}</span>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={"dialog " + styles.modal}
          aria-describedby={undefined}
        >
          <div className={styles.bar}>
            <Dialog.Title>{file.name}</Dialog.Title>
            <Dialog.Close aria-label="Close preview">
              <X />
            </Dialog.Close>
          </div>
          <Viewer file={file} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Viewer({ file }: { file: Attachment }) {
  const cache = useQueryClient();
  const { fileUrl } = useApp();
  const [getUrl] = useState(() => fileUrl);
  const [attempt, retry] = useState(0);
  const [url, setUrl] = useState("");
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [error, fail] = useState(false);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [image, setImage] = useState(false);
  const [ready, show] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "",
      task: PDFDocumentLoadingTask | undefined;
    const { signal } = controller;
    async function load() {
      // Never reuse an authorization result. Only cache immutable bytes per signed-in session.
      const library = file.name.toLowerCase().endsWith(".pdf")
        ? import("pdfjs-dist").catch(() => null)
        : null;
      const signed = await getUrl(file.url);
      if (signal.aborted) return;
      const blob = await cache.fetchQuery({
        queryKey: ["attachment", file.id],
        staleTime: attempt ? 0 : 60000,
        gcTime: 60000,
        retry: 1,
        queryFn: async ({ signal }) => {
          const response = await fetch(signed, {
            signal,
            cache: "no-store",
            credentials: "omit",
            referrerPolicy: "no-referrer",
            redirect: "error",
          });
          if (!response.ok) throw Error();
          return response.blob();
        },
      });
      if (signal.aborted) return;
      if (!["application/pdf", "image/jpeg", "image/png"].includes(blob.type))
        throw Error();
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
      if (blob.type !== "application/pdf") {
        setImage(true);
        return;
      }
      const lib = (await library) ?? (await import("pdfjs-dist"));
      lib.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      const data = await blob.arrayBuffer();
      if (signal.aborted) return;
      task = lib.getDocument({ data });
      const doc = await task.promise;
      if (!signal.aborted) setPdf(doc);
    }
    load().catch(() => {
      if (!signal.aborted) fail(true);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      void task?.destroy();
    };
  }, [file.id, file.name, file.url, getUrl, attempt, cache]);
  useEffect(() => {
    if (!pdf) return;
    let stopped = false,
      render:
        | ReturnType<Awaited<ReturnType<PDFDocumentProxy["getPage"]>>["render"]>
        | undefined;
    pdf
      .getPage(page)
      .then((p) => {
        if (stopped || !canvas.current || !area.current) return;
        const { width, height } = p.getViewport({ scale: 1 });
        const box = area.current;
        const fit =
          (Math.min(
            (box.clientWidth - 32) / width,
            (box.clientHeight - 32) / height,
          ) *
            zoom) /
          100;
        const scale = Math.min(
          fit * Math.min(devicePixelRatio, 2),
          4096 / Math.max(width, height),
        );
        const target = canvas.current;
        target.width = Math.ceil(width * scale);
        target.height = Math.ceil(height * scale);
        target.style.width = width * fit + "px";
        target.style.height = height * fit + "px";
        box.scrollTo(0, 0);
        render = p.render({
          canvas: target,
          viewport: p.getViewport({ scale }),
        });
        return render.promise;
      })
      .then(() => {
        if (!stopped) show(true);
      })
      .catch(() => {
        if (!stopped) fail(true);
      });
    return () => {
      stopped = true;
      render?.cancel();
    };
  }, [pdf, page, zoom]);
  return (
    <>
      <div className={styles.area} ref={area}>
        {error ? (
          <div role="alert">
            Preview unavailable.{" "}
            <button
              className="btn light"
              onClick={() => {
                fail(false);
                setPdf(undefined);
                setImage(false);
                setUrl("");
                show(false);
                setPage(1);
                retry((n) => n + 1);
              }}
            >
              Try again
            </button>
          </div>
        ) : (
          <>
            {!ready && <span role="status">Loading preview…</span>}
            {image && (
              // eslint-disable-next-line @next/next/no-img-element -- Local private blob, never send to an optimizer.
              <img
                src={url}
                alt={file.name}
                style={{ maxWidth: zoom + "%", maxHeight: zoom + "%" }}
                onLoad={() => show(true)}
                onError={() => fail(true)}
              />
            )}
            {pdf && (
              <canvas
                aria-label={"Page " + page}
                ref={canvas}
                style={{ visibility: ready ? "visible" : "hidden" }}
              />
            )}
          </>
        )}
      </div>
      <div className={styles.controls}>
        {pdf && pdf.numPages > 1 && (
          <div className="row">
            <button
              aria-label="Previous page"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </button>
            <span aria-live="polite">
              {page} / {pdf.numPages}
            </span>
            <button
              aria-label="Next page"
              disabled={page === pdf.numPages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </button>
          </div>
        )}
        {ready && !error && (
          <div className="row">
            <button
              aria-label="Zoom out"
              disabled={zoom <= 75}
              onClick={() => setZoom(zoom - 25)}
            >
              <ZoomOut />
            </button>
            {zoom}%
            <button
              aria-label="Zoom in"
              disabled={zoom >= 250}
              onClick={() => setZoom(zoom + 25)}
            >
              <ZoomIn />
            </button>
          </div>
        )}
        {url && (
          <a className="btn primary row" href={url} download={file.name}>
            <Download />
            Download
          </a>
        )}
      </div>
    </>
  );
}
