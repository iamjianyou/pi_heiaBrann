/// <reference types="vite/client" />

// Electron <webview> — Zoom Earth refuses to be framed, so both the column map
// (TyphoonWatch) and the full-screen backdrop load it this way.
declare namespace React {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & { src?: string },
        HTMLElement
      >;
    }
  }
}

// The "with-locales" build has no bundled types; it's the same moment API.
declare module "moment/min/moment-with-locales" {
  import moment from "moment";
  export default moment;
}
