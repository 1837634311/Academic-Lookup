export {};

declare global {
  interface ZoteroReaderEvent {
    reader?: unknown;
    doc: Document;
    params?: {
      annotation?: {
        text?: string;
      };
    };
    append: (...nodes: Node[]) => void;
  }

  interface ZoteroPreferencePaneOptions {
    pluginID: string;
    src: string;
    label?: string;
    image?: string;
    scripts?: string[];
    stylesheets?: string[];
  }

  interface ZoteroHttpRequestOptions {
    headers?: Record<string, string>;
    body?: string;
    timeout?: number;
    responseType?: string;
    successCodes?: number[] | false;
  }

  interface ZoteroHttpResponse {
    status: number;
    statusText?: string;
    responseText?: string;
    response?: unknown;
  }

  var Zotero: {
    debug(message: string): void;
    launchURL?(url: string): void;
    getMainWindow?(): Window | null;
    HTTP?: {
      request(
        method: string,
        url: string,
        options?: ZoteroHttpRequestOptions,
      ): Promise<ZoteroHttpResponse>;
    };
    Utilities?: {
      Internal?: {
        openPreferences?(paneID?: string): void;
      };
    };
    Prefs: {
      get(pref: string, global?: boolean): unknown;
      set(pref: string, value: string | number | boolean, global?: boolean): void;
      clear(pref: string, global?: boolean): void;
      registerObserver?(
        pref: string,
        handler: (value?: unknown) => void,
        global?: boolean,
      ): unknown;
      unregisterObserver?(observerID: unknown): void;
    };
    Reader: {
      registerEventListener(
        type: "renderTextSelectionPopup",
        listener: (event: ZoteroReaderEvent) => void,
        pluginID: string,
      ): void;
      unregisterEventListener(
        type: "renderTextSelectionPopup",
        listener: (event: ZoteroReaderEvent) => void,
      ): void;
    };
    PreferencePanes: {
      register(options: ZoteroPreferencePaneOptions): Promise<string> | string;
      unregister(paneID: string): void;
    };
    AcademicLookup?: unknown;
  };
}
