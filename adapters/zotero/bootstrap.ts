import { AcademicLookupController } from "./controller.ts";
import { createSelectionPopupHandler } from "./popup-card.ts";
import "./zotero-globals.d.ts";

interface ZoteroBootstrapData {
  id: string;
  version: string;
  rootURI: string;
}

let controller: AcademicLookupController | null = null;
let popupListener: ((event: ZoteroReaderEvent) => void) | null = null;
let registeredPaneId: string | null = null;

export function install(): void {
  // no-op
}

export async function startup({ id, rootURI }: ZoteroBootstrapData): Promise<void> {
  controller = new AcademicLookupController();
  Zotero.AcademicLookup = controller;

  const paneResult = await Zotero.PreferencePanes.register({
    pluginID: id,
    src: `${rootURI}content/preferences.xhtml`,
    label: "学术查词",
    image: `${rootURI}content/icons/icon.svg`,
    scripts: [`${rootURI}content/preferences.js`],
    stylesheets: [`${rootURI}content/preferences.css`],
  });
  if (typeof paneResult === "string") {
    registeredPaneId = paneResult;
    controller.setPaneId(paneResult);
  }

  popupListener = createSelectionPopupHandler(controller);
  Zotero.Reader.registerEventListener("renderTextSelectionPopup", popupListener, id);

  void controller.init();
}

export function shutdown(): void {
  if (popupListener) {
    try {
      Zotero.Reader.unregisterEventListener("renderTextSelectionPopup", popupListener);
    } catch {
      // ignore
    }
    popupListener = null;
  }

  if (registeredPaneId) {
    try {
      Zotero.PreferencePanes.unregister(registeredPaneId);
    } catch {
      // ignore
    }
    registeredPaneId = null;
  }

  if (controller) {
    controller.destroy();
    controller = null;
  }

  if (Zotero.AcademicLookup) {
    delete Zotero.AcademicLookup;
  }
}

export function uninstall(): void {
  // no-op
}

(globalThis as Record<string, unknown>).__AcademicLookupBootstrap = {
  install,
  startup,
  shutdown,
  uninstall,
};
