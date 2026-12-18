import { afterEach, describe, expect, test } from "bun:test";
import { AcademicLookupController } from "../adapters/zotero/controller.ts";

const originalZotero = (globalThis as Record<string, unknown>).Zotero;

afterEach(() => {
  if (originalZotero === undefined) {
    delete (globalThis as Record<string, unknown>).Zotero;
  } else {
    (globalThis as Record<string, unknown>).Zotero = originalZotero;
  }
});

describe("Zotero audio playback", () => {
  test("playAudio plays Youdao dictvoice URL directly via Zotero.getMainWindow().Audio", async () => {
    const instances: Array<{ src: string; paused: boolean; played: boolean }> = [];

    class FakeAudio {
      src: string;
      paused = false;
      played = false;
      constructor(src: string) {
        this.src = src;
        instances.push(this);
      }
      async play(): Promise<void> {
        this.played = true;
      }
      pause(): void {
        this.paused = true;
      }
    }

    (globalThis as Record<string, unknown>).Zotero = {
      debug: () => {},
      getMainWindow: () => ({ Audio: FakeAudio }),
      Prefs: {
        get: () => undefined,
        set: () => {},
        clear: () => {},
      },
    };

    const controller = new AcademicLookupController();
    await controller.playAudio("monitor", "uk");
    await controller.playAudio("monitor", "us");

    expect(instances).toHaveLength(2);
    expect(instances[0]?.src).toBe("https://dict.youdao.com/dictvoice?audio=monitor&type=1");
    expect(instances[0]?.played).toBe(true);
    expect(instances[0]?.paused).toBe(true);
    expect(instances[1]?.src).toBe("https://dict.youdao.com/dictvoice?audio=monitor&type=2");
    expect(instances[1]?.played).toBe(true);
    expect(instances[1]?.paused).toBe(false);
  });

  test("playAudio throws error instead of swallowing playback failure", async () => {
    class FailingAudio {
      constructor(_src: string) {}
      async play(): Promise<void> {
        throw new Error("NotSupportedError");
      }
      pause(): void {}
    }

    (globalThis as Record<string, unknown>).Zotero = {
      debug: () => {},
      getMainWindow: () => ({ Audio: FailingAudio }),
      Prefs: {
        get: () => undefined,
        set: () => {},
        clear: () => {},
      },
    };

    const controller = new AcademicLookupController();
    await expect(controller.playAudio("monitor", "us")).rejects.toThrow("NotSupportedError");
  });
});
