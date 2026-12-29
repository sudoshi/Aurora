import "@testing-library/jest-dom/vitest";
import { expect } from "vitest";
import { toHaveNoViolations } from "./a11y";
import { server } from "./mocks/server";

expect.extend({ toHaveNoViolations });

function blobToStream(blob: Blob): ReadableStream<Uint8Array<ArrayBuffer>> {
  return new ReadableStream<Uint8Array<ArrayBuffer>>({
    async start(controller) {
      try {
        let buffer: ArrayBuffer;
        if (typeof blob.arrayBuffer === "function") {
          buffer = await blob.arrayBuffer();
        } else {
          buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as ArrayBuffer);
            reader.onerror = () =>
              reject(reader.error ?? new Error("Failed to read Blob"));
            reader.readAsArrayBuffer(blob);
          });
        }
        if (buffer.byteLength > 0) {
          controller.enqueue(new Uint8Array(buffer));
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });
}

// jsdom's Blob lacks the standard W3C Blob.prototype.stream(), which Node 22.24+
// undici's Response/extractBody invokes for Blob bodies and MSW XHR responseType="blob".
if (typeof Blob !== "undefined" && typeof Blob.prototype.stream !== "function") {
  Blob.prototype.stream = function blobStream(): ReadableStream<Uint8Array<ArrayBuffer>> {
    return blobToStream(this);
  };
}

// jsdom does not implement HTMLCanvasElement.prototype.getContext() without @napi-rs/canvas.
// Returning null matches the W3C Canvas spec for unsupported contexts and avoids
// jsdom "Not implemented" stderr noise during axe-core checks.
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = (() =>
    null) as typeof HTMLCanvasElement.prototype.getContext;
}

beforeAll(() => server.listen({ onUnhandledRequest: "warn" }));

afterEach(() => {
  server.resetHandlers();
  localStorage.clear();
  sessionStorage.clear();
});

afterAll(() => server.close());
